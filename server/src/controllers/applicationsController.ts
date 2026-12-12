import { Request, Response } from "express";
import { validate as isUuid } from "uuid";
import type { AuthenticatedRequest } from "../middleware/auth";
import {
    attachmentMetadata, attachmentObjectKey, RESUME_BUCKET, saveApplicationWithResume, type ResumeUpload,
} from "../lib/resume-attachment";

function isOptionalString(value: unknown): value is string | null | undefined {
    return value === undefined || value === null || typeof value === "string";
}

const MAX_JOB_DESCRIPTION_LENGTH = 10_000;

function jobDescriptionError(value: unknown) {
    if (!isOptionalString(value)) return "Job description must be a string or null";
    if (value != null && value.length > MAX_JOB_DESCRIPTION_LENGTH) {
        return "Job description must be 10,000 characters or fewer";
    }
}

type WorkType = "remote" | "hybrid" | "in_person";

function isValidWorkType(value: unknown): value is WorkType | null | undefined {
    return value === undefined || value === null || value === "remote" || value === "hybrid" || value === "in_person";
}

const invalidWorkType = { error: "Work type must be remote, hybrid, in_person, or null" };

const invalidSalary = { error: "Salaries must be non-negative integers or null" };
const invalidSalaryRange = { error: "Minimum salary must be less than or equal to maximum salary" };

function isValidAppliedDate(value: unknown): value is string {
    if (typeof value !== "string" || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isOptionalSalary(value: unknown): value is number | null | undefined {
    return value == null || (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 2_147_483_647);
}

function salaryUpdateFilter(min?: number | null, max?: number | null) {
    if (min != null && max === undefined) return `salary_max.is.null,salary_max.gte.${min}`;
    if (max != null && min === undefined) return `salary_min.is.null,salary_min.lte.${max}`;
}

// List the signed-in user's applications.
export async function getAllApplications(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const { data, error } = await supabase
        .from("applications")
        .select("*")
        .eq("user_id", user.id);

    if (error) {
        return res.status(500).json({ error: error.message });
    }

    res.status(200).json(data);
}

// Find one of the user's applications by ID.
export async function getApplicationById(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const { id } = req.params;

    const { data, error } = await supabase
        .from("applications")
        .select("*")
        .eq("id", id)
        .eq("user_id", user.id)
        .single();

    if (error) {
        return res.status(404).json({ error: "Application not found" });
    }

    res.status(200).json(data);
}

// List the user's applications in the requested category.
export async function getApplicationByCategory(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const { category } = req.params;

    const { data, error } = await supabase
        .from("applications")
        .select("*")
        .eq("category", category)
        .eq("user_id", user.id);

    if (error) {
        return res.status(500).json({ error: error.message });
    }

    res.status(200).json(data);
}

// Create an application for the signed-in user.
export async function createApplication(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const {
        company,
        role,
        job_url,
        job_description,
        reference_number,
        status,
        applied_date,
        salary_min,
        salary_max,
        location,
        work_type,
        source,
        resume_version_id,
        notes,
    } = req.body;

    if (typeof company !== "string" || !company.trim() || typeof role !== "string" || !role.trim()) {
        return res.status(400).json({
            error: "Company and role are required",
        });
    }
    if (!isOptionalString(reference_number)) {
        return res.status(400).json({ error: "Reference number must be a string or null" });
    }
    if (!isValidWorkType(work_type)) {
        return res.status(400).json(invalidWorkType);
    }
    if (!isOptionalString(location)) {
        return res.status(400).json({ error: "Location must be a string or null" });
    }
    if (!isOptionalString(notes)) {
        return res.status(400).json({ error: "Notes must be a string or null" });
    }
    const descriptionError = jobDescriptionError(job_description);
    if (descriptionError) return res.status(400).json({ error: descriptionError });
    if (!isOptionalSalary(salary_min) || !isOptionalSalary(salary_max)) {
        return res.status(400).json(invalidSalary);
    }
    if (salary_min != null && salary_max != null && salary_min > salary_max) {
        return res.status(400).json(invalidSalaryRange);
    }
    const applicationStatus = status || "saved";
    if (applicationStatus === "applied" && !isValidAppliedDate(applied_date)) {
        return res.status(400).json({ error: "Enter a valid application date." });
    }

    const upload = res.locals?.resumeUpload as ResumeUpload | undefined;
    // Fill in defaults for missing application fields.
    const application = {
        user_id: user.id,
        company,
        role,
        job_url: job_url || null,
        job_description: job_description?.trim() ? job_description : null,
        reference_number: reference_number?.trim() || null,
        status: applicationStatus,
        applied_date: applicationStatus === "saved" ? null : applied_date || null,
        salary_min: salary_min ?? null,
        salary_max: salary_max ?? null,
        location: location?.trim() || null,
        work_type: work_type ?? null,
        source: source || "other",
        resume_version_id: upload ? null : resume_version_id || null,
        notes: notes?.trim() ? notes : null,
    };

    if (upload) {
        try {
            const result = await saveApplicationWithResume(supabase, user.id, application, upload);
            return res.status(result.status).json(result.body);
        } catch {
            return res.status(503).json({ error: "Couldn’t confirm the application was saved. Try this submission again." });
        }
    }

    if (resume_version_id != null) {
        if (typeof resume_version_id !== "string") {
            return res.status(400).json({ error: "Invalid resume identifier" });
        }
        const { data: resume, error: resumeError } = await supabase.from("resumes").select("id")
            .eq("id", resume_version_id).eq("user_id", user.id).maybeSingle();
        if (resumeError || !resume) return res.status(400).json({ error: "Resume not found" });
    }

    const { data, error } = await supabase
        .from("applications")
        .insert(application)
        .select("*")
        .single();

    if (error) {
        return res.status(400).json({ error: error.message });
    }

    return res.status(201).json(data);
}

export async function getApplicationResume(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const { id } = req.params;
    const mode = req.query.mode;
    if (typeof id !== "string" || !isUuid(id)) {
        return res.status(400).json({ error: "Invalid application ID" });
    }
    if (mode !== undefined && mode !== "metadata" && mode !== "view" && mode !== "download") {
        return res.status(400).json({ error: "Invalid resume request" });
    }

    const { data: application, error: applicationError } = await supabase.from("applications")
        .select("resume_version_id").eq("id", id).eq("user_id", user.id).maybeSingle();
    if (applicationError) return res.status(502).json({ error: "Couldn’t load the resume. Try again." });
    if (!application) return res.status(404).json({ error: "Application not found" });

    let attachment: ReturnType<typeof attachmentMetadata>;
    if (application.resume_version_id) {
        const { data: resume, error: resumeError } = await supabase.from("resumes").select("content")
            .eq("id", application.resume_version_id).eq("user_id", user.id).maybeSingle();
        if (resumeError) return res.status(502).json({ error: "Couldn’t load the resume. Try again." });
        attachment = attachmentMetadata(application.resume_version_id, resume?.content);
    }
    if (mode === "metadata") {
        return res.json({ attachment: attachment ?? null, resume_version_id: application.resume_version_id ?? null });
    }
    if (!attachment) {
        return res.status(404).json({ error: "Resume attachment not found" });
    }

    const { data, error } = await supabase.storage.from(RESUME_BUCKET)
        .createSignedUrl(
            attachmentObjectKey(user.id, attachment.id), 60,
            mode === "view" ? undefined : { download: attachment.filename },
        );
    if (error) {
        const missing = error.status === 404 || ["404", "NoSuchKey", "NotFound"].includes(error.statusCode ?? "");
        if (missing) return res.status(404).json({ error: "The attached PDF is no longer available." });
        return res.status(502).json({ error: "Couldn’t access the attached PDF. Try again." });
    }
    if (mode === "download") return res.json({ url: data.signedUrl });
    return res.redirect(302, data.signedUrl);
}

// Update an application owned by the signed-in user.
export async function updateApplication(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const { id } = req.params;
    const {
        company,
        role,
        job_url,
        job_description,
        reference_number,
        status,
        applied_date,
        salary_min,
        salary_max,
        location,
        work_type,
        notes,
    } = req.body;

    if (!isOptionalString(reference_number)) {
        return res.status(400).json({ error: "Reference number must be a string or null" });
    }
    if (!isValidWorkType(work_type)) {
        return res.status(400).json(invalidWorkType);
    }
    if (!isOptionalString(location)) {
        return res.status(400).json({ error: "Location must be a string or null" });
    }
    if (!isOptionalString(notes)) {
        return res.status(400).json({ error: "Notes must be a string or null" });
    }
    const descriptionError = jobDescriptionError(job_description);
    if (descriptionError) return res.status(400).json({ error: descriptionError });
    if (!isOptionalSalary(salary_min) || !isOptionalSalary(salary_max)) {
        return res.status(400).json(invalidSalary);
    }
    if (salary_min != null && salary_max != null && salary_min > salary_max) {
        return res.status(400).json(invalidSalaryRange);
    }

    // Build the update from supplied fields.
    const updates: Record<string, unknown> = {};
    if (company) updates.company = company;
    if (role) updates.role = role;
    if (job_url) updates.job_url = job_url;
    if (job_description !== undefined) updates.job_description = job_description?.trim() ? job_description : null;
    if (status) updates.status = status;
    if (applied_date) updates.applied_date = applied_date;
    if (reference_number !== undefined) updates.reference_number = reference_number?.trim() || null;
    if (location !== undefined) updates.location = location?.trim() || null;
    if (work_type !== undefined) updates.work_type = work_type;
    if (notes !== undefined) updates.notes = notes?.trim() ? notes : null;
    if (salary_min !== undefined) updates.salary_min = salary_min;
    if (salary_max !== undefined) updates.salary_max = salary_max;

    const update = supabase
        .from("applications")
        .update(updates)
        .eq("id", id)
        .eq("user_id", user.id);
    // Compare a partial salary change with the saved bound as part of the update.
    const salaryFilter = salaryUpdateFilter(salary_min, salary_max);
    if (salaryFilter) update.or(salaryFilter);
    const { data, error } = await update.select("*").maybeSingle();

    if (error) {
        return res.status(400).json({ error: error.message });
    }

    if (!data) {
        if (salaryFilter) {
            const { data: ownedApplication, error: lookupError } = await supabase
                .from("applications")
                .select("id")
                .eq("id", id)
                .eq("user_id", user.id)
                .maybeSingle();
            if (lookupError) return res.status(400).json({ error: lookupError.message });
            if (ownedApplication) return res.status(400).json(invalidSalaryRange);
        }
        return res.status(404).json({ error: "Application not found" });
    }
    return res.status(200).json(data);

}

// Delete an application owned by the signed-in user.
export async function deleteApplication(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const { id } = req.params;

    const { error } = await supabase.from("applications").delete().eq("id", id).eq("user_id", user.id);

    if (error) {
        return res.status(400).json({ error: error.message });
    }

    return res.status(204).send();
}
