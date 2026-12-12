
import { Request, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import { isAttachmentContent, RESUME_ATTACHMENT_FILTER } from "../lib/resume-attachment";

// List the signed-in user's resumes.
export async function getAllResumes(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const { data, error } = await supabase
        .from("resumes")
        .select("*")
        .eq("user_id", user.id)
        .not("content", "cs", RESUME_ATTACHMENT_FILTER);

    if (error) {
        return res.status(500).json({ error: error.message });
    }

    res.status(200).json(data);
}

// Find one of the user's resumes by ID.
export async function getResumeById(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const { id } = req.params;

    const { data, error } = await supabase
        .from("resumes")
        .select("*")
        .eq("id", id)
        .eq("user_id", user.id)
        .not("content", "cs", RESUME_ATTACHMENT_FILTER)
        .single();

    if (error) {
        return res.status(404).json({ error: "Application not found" });
    }

    res.status(200).json(data);
}

// Save a new resume for the signed-in user.
export async function createResume(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const {
        name,
        target_role,
        content,
        latex_source,
        pdf_url,
        status,
    } = req.body;

    if (!name) {
        return res.status(400).json({
            error: "Name is required",
        });
    }
    if (isAttachmentContent(content)) {
        return res.status(400).json({ error: "Create PDF attachments through the application form" });
    }

    const resume = {
        user_id: user.id,
        name,
        target_role,
        content,
        latex_source,
        pdf_url,
        status,
    };

    const { data, error } = await supabase
        .from("resumes")
        .insert(resume)
        .select("*")
        .single();

    if (error) {
        return res.status(400).json({ error: error.message });
    }

    return res.status(201).json(data);
}

// Update a resume owned by the signed-in user.
export async function updateResume(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const { id } = req.params;
    const {
        name,
        target_role,
        content,
        latex_source,
        pdf_url,
        status,
    } = req.body;

    if (isAttachmentContent(content)) {
        return res.status(400).json({ error: "PDF attachments cannot be edited" });
    }

    // Build the update from fields that have a value.
    const updates: Record<string, unknown> = {};
    if (name) updates.name = name;
    if (target_role) updates.target_role = target_role;
    if (content) updates.content = content;
    if (latex_source) updates.latex_source = latex_source;
    if (pdf_url) updates.pdf_url = pdf_url;
    if (status) updates.status = status;


    const { data, error } = await supabase
        .from("resumes")
        .update(updates)
        .eq("id", id)
        .eq("user_id", user.id)
        .not("content", "cs", RESUME_ATTACHMENT_FILTER)
        .select("*")
        .maybeSingle();


    if (error) {
        return res.status(400).json({ error: error.message });
    }

    if (!data) {
        return res.status(404).json({ error: "Resume not found" });
    }
    return res.status(200).json(data);

}

// Delete a resume owned by the signed-in user.
export async function deleteResume(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const { id } = req.params;

    const { error } = await supabase.from("resumes").delete().eq("id", id).eq("user_id", user.id)
        .not("content", "cs", RESUME_ATTACHMENT_FILTER);

    if (error) {
        return res.status(400).json({ error: error.message });
    }

    return res.status(204).send();
}

import { compileLatexToPdf } from "../lib/latex/compileLatex";
import { generateResumeLatex } from "../lib/latex/generateResumeLatex";
import fs from "fs/promises"
import path from "path"

// Temporary: compilation is excluded along with src/lib/latex until its separate test work.
// Look up an owned resume and send it back as a PDF.
/* istanbul ignore next */
export async function compileResume(req: Request, res: Response) {
    try {
        const { supabase, user } = req as AuthenticatedRequest;
        const { id } = req.params;
        const userId = user.id;

        const { data: resume, error } = await supabase
            .from("resumes")
            .select("*")
            .eq("id", id)
            .eq("user_id", userId)
            .not("content", "cs", RESUME_ATTACHMENT_FILTER)
            .single();

        if (error || !resume) {
            return res.status(404).json({ error: "Resume not found" });
        }

        // Use the submitted draft when provided, or fall back to saved content.
        const contentToCompile = req.body.content ?? resume.content
        const latexSource = generateResumeLatex(contentToCompile);

        console.log("Generated LaTeX length:", latexSource.length);

        const pdfPath = await compileLatexToPdf(latexSource);

        console.log("Generated PDF path:", pdfPath);

        return res.sendFile(pdfPath, async (err) => {
            // Clean up the temporary files after sending the PDF.
            const buildDir = path.dirname(pdfPath);

            try {
                await fs.rm(buildDir, { recursive: true, force: true });
            } catch (cleanupError) {
                console.error("Failed to clean up PDF build folder:", cleanupError);
            }

            if (err) {
                console.error("Failed to send PDF:", err);
            }
        });
    } catch (err) {
        console.error("Compile resume error:", err);

        return res.status(500).json({
            error: err instanceof Error ? err.message : "Failed to compile resume",
        });
    }
}
