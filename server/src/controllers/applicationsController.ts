import { Request, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";

function isOptionalString(value: unknown): value is string | null | undefined {
    return value === undefined || value === null || typeof value === "string";
}

type WorkType = "remote" | "hybrid" | "in_person";

function isValidWorkType(value: unknown): value is WorkType | null | undefined {
    return value === undefined || value === null || value === "remote" || value === "hybrid" || value === "in_person";
}

const invalidWorkType = { error: "Work type must be remote, hybrid, in_person, or null" };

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

    if (!company || !role) {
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

    // Fill in defaults for missing application fields.
    const application = {
        user_id: user.id,
        company,
        role,
        job_url: job_url || null,
        reference_number: reference_number?.trim() || null,
        status: status || "saved",
        applied_date: applied_date || null,
        salary_min: salary_min || null,
        salary_max: salary_max || null,
        location: location?.trim() || null,
        work_type: work_type ?? null,
        source: source || "other",
        resume_version_id: resume_version_id || null,
        notes: notes?.trim() ? notes : null,
    };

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

// Update an application owned by the signed-in user.
export async function updateApplication(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const { id } = req.params;
    const {
        company,
        role,
        job_url,
        reference_number,
        status,
        applied_date,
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

    // Build the update from supplied fields.
    const updates: Record<string, unknown> = {};
    if (company) updates.company = company;
    if (role) updates.role = role;
    if (job_url) updates.job_url = job_url;
    if (status) updates.status = status;
    if (applied_date) updates.applied_date = applied_date;
    if (reference_number !== undefined) updates.reference_number = reference_number?.trim() || null;
    if (location !== undefined) updates.location = location?.trim() || null;
    if (work_type !== undefined) updates.work_type = work_type;
    if (notes !== undefined) updates.notes = notes?.trim() ? notes : null;


    const { data, error } = await supabase
        .from("applications")
        .update(updates)
        .eq("id", id)
        .eq("user_id", user.id)
        .select("*")
        .maybeSingle();


    if (error) {
        return res.status(400).json({ error: error.message });
    }

    if (!data) {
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
