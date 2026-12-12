import type { Request, Response } from "express";
import { v5 as uuidv5, validate as isUuid } from "uuid";
import type { AuthenticatedRequest } from "../middleware/auth";
import {
    attachmentMetadata, attachmentObjectKey, databaseRejectedResumeWrite, duplicateResumeUpload,
    RESUME_ATTACHMENT_KIND, RESUME_BUCKET, resumeUploadMetadata, resumeUploadOptions, type ResumeUpload,
} from "../lib/resume-attachment";

type Supabase = AuthenticatedRequest["supabase"];
const cleanupWarning = "The attachment changed, but the previous PDF could not be cleaned up.";
const conflict = "The resume attachment changed. Reopen the application and try again.";
const uncertain = "Couldn’t confirm the attachment change. Try this submission again.";

async function removeStoredPdf(supabase: Supabase, key: string) {
    const bucket = supabase.storage.from(RESUME_BUCKET);
    const removed = await bucket.remove([key]);
    if (removed.error) return false;
    if (removed.data?.length) return true;
    const { data: exists, error } = await bucket.exists(key);
    return exists === false && (!error || error.status === 404 ||
        ["404", "NoSuchKey", "NotFound"].includes(error.statusCode ?? ""));
}

async function cleanupUnusedResume(supabase: Supabase, userId: string, resumeId: string) {
    const claim = await supabase.rpc("claim_unused_application_resume", { p_resume_id: resumeId });
    if (claim.error) return false;
    if (claim.data === false) return true;
    if (claim.data !== true || !await removeStoredPdf(supabase, attachmentObjectKey(userId, resumeId))) return false;
    const { error } = await supabase.from("resumes").delete()
        .eq("id", resumeId).eq("user_id", userId)
        .contains("content", { kind: RESUME_ATTACHMENT_KIND, cleanup_pending: true });
    return !error;
}

export async function changeApplicationResume(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const id = req.params.id;
    if (typeof id !== "string" || !isUuid(id)) return res.status(400).json({ error: "Invalid application ID" });

    const submittedId: unknown = req.body?.expected_resume_version_id;
    if (submittedId !== null && (typeof submittedId !== "string" || !isUuid(submittedId))) {
        return res.status(400).json({ error: "Invalid attachment identifier" });
    }
    const expectedId = submittedId?.toLowerCase() ?? null;
    const upload = req.method === "PATCH" ? res.locals.resumeUpload as ResumeUpload | undefined : undefined;
    if (req.method === "PATCH" && !upload) return res.status(400).json({ error: "Choose a PDF resume." });
    const newId = upload ? uuidv5(`${user.id}:${id.toLowerCase()}:${upload.requestId}`, uuidv5.URL) : null;
    const metadata = upload ? resumeUploadMetadata(upload) : null;
    const attachment = newId && metadata ? attachmentMetadata(newId, metadata) : null;
    const objectKey = newId ? attachmentObjectKey(user.id, newId) : null;
    const loadApplication = () => supabase.from("applications").select("*")
        .eq("id", id).eq("user_id", user.id).maybeSingle();

    async function reply(application: Record<string, unknown>) {
        let warning: string | undefined;
        if (expectedId && expectedId !== newId) {
            const cleaned = await cleanupUnusedResume(supabase, user.id, expectedId).catch(() => false);
            if (!cleaned) warning = cleanupWarning;
        }
        return res.json({ application, attachment, cleanup_warning: warning });
    }

    async function replayMatches(resumeId: string) {
        const { data, error } = await supabase.from("resumes").select("content")
            .eq("id", resumeId).eq("user_id", user.id).maybeSingle();
        return !error && !!attachmentMetadata(resumeId, data?.content) && data?.content.sha256 === metadata?.sha256;
    }

    try {
        const current = await loadApplication();
        if (current.error) return res.status(502).json({ error: "Couldn’t load the application. Try again." });
        if (!current.data) return res.status(404).json({ error: "Application not found" });
        if (newId && current.data.resume_version_id === newId) {
            if (await replayMatches(newId)) return reply(current.data);
            return res.status(409).json({ error: conflict });
        }
        if ((current.data.resume_version_id ?? null) !== expectedId) return res.status(409).json({ error: conflict });
        if (!upload && !expectedId) return res.json({ application: current.data, attachment: null });

        if (upload && objectKey) {
            const stored = await supabase.storage.from(RESUME_BUCKET).upload(objectKey, upload.bytes, resumeUploadOptions);
            if (stored.error) {
                if (duplicateResumeUpload(stored.error)) {
                    const saved = await loadApplication();
                    if (newId && saved.data?.resume_version_id === newId && await replayMatches(newId)) return reply(saved.data);
                    return res.status(409).json({ error: "This upload is already in progress. Try again shortly." });
                }
                return res.status(502).json({ error: "Couldn’t upload the PDF. The current attachment was kept." });
            }
        }

        const result = await supabase.rpc("change_application_resume_attachment", {
            p_application_id: id,
            p_expected_resume_id: expectedId,
            p_resume_id: newId,
            p_attachment: metadata,
        });
        if (!result.error && result.data) return reply(result.data);

        // A lost response can still mean the transaction committed.
        const saved = await loadApplication();
        if (saved.data && (saved.data.resume_version_id ?? null) === newId && (!newId || await replayMatches(newId))) {
            return reply(saved.data);
        }
        const code = result.error?.code;
        if (code !== "PT404" && code !== "PT409") {
            console.warn("Application resume link failed", { status: result.status, code });
        }
        if (saved.error || !databaseRejectedResumeWrite(result)) return res.status(503).json({ error: uncertain });
        if (objectKey && !await removeStoredPdf(supabase, objectKey).catch(() => false)) {
            return res.status(502).json({ error: "The attachment was not changed, and the unused upload could not be cleaned up." });
        }
        if (code === "PT404") return res.status(404).json({ error: "Application or PDF attachment not found." });
        if (code === "PT409") return res.status(409).json({ error: conflict });
        if (code === "PGRST202") {
            return res.status(503).json({ error: "Resume attachment setup is missing. Apply migration 007 or reload the Supabase schema cache, then try again." });
        }
        return res.status(502).json({ error: "Couldn’t change the attachment. The current attachment was kept." });
    } catch {
        return res.status(503).json({ error: uncertain });
    }
}
