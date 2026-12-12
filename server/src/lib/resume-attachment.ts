import { createHash } from "node:crypto";
import { v5 as uuidv5 } from "uuid";
import type { AuthenticatedRequest } from "../middleware/auth";

export const RESUME_BUCKET = "application-resumes";
export const RESUME_ATTACHMENT_KIND = "application-pdf-attachment";
export const RESUME_ATTACHMENT_FILTER = JSON.stringify({ kind: RESUME_ATTACHMENT_KIND });
export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
export const resumeUploadOptions = { contentType: "application/pdf", upsert: false, cacheControl: "0" };

export interface ResumeUpload {
    requestId: string;
    filename: string;
    bytes: Buffer;
}

type Supabase = AuthenticatedRequest["supabase"];
type Attachment = { id: string; filename: string; size: number };

export function attachmentObjectKey(userId: string, resumeId: string) {
    return `${userId}/${resumeId}.pdf`;
}

export function isAttachmentContent(content: unknown) {
    return !!content && typeof content === "object" && "kind" in content && content.kind === RESUME_ATTACHMENT_KIND;
}

export function attachmentMetadata(id: string, content: unknown): Attachment | undefined {
    if (!content || typeof content !== "object" || !isAttachmentContent(content)) return;
    if (!("filename" in content) || typeof content.filename !== "string" ||
        !("size" in content) || typeof content.size !== "number") return;
    return { id, filename: content.filename, size: content.size };
}

export function resumeUploadMetadata(upload: ResumeUpload) {
    return {
        kind: RESUME_ATTACHMENT_KIND,
        filename: upload.filename,
        size: upload.bytes.length,
        sha256: createHash("sha256").update(upload.bytes).digest("hex"),
    };
}

export function duplicateResumeUpload(error: { status?: number; statusCode?: string }) {
    return error.status === 409 || ["409", "Duplicate", "ResourceAlreadyExists"].includes(error.statusCode ?? "");
}

export function databaseRejectedResumeWrite(result: { status: number; error: { code: string } | null }) {
    return (result.status >= 400 && result.status < 500) || /^[0-9A-Z]{5}$/.test(result.error?.code ?? "");
}

export async function saveApplicationWithResume(
    supabase: Supabase,
    userId: string,
    application: Record<string, unknown>,
    upload: ResumeUpload,
) {
    const id = uuidv5(`${userId}:${upload.requestId}`, uuidv5.URL);
    const objectKey = attachmentObjectKey(userId, id);
    const metadata = resumeUploadMetadata(upload);
    const bucket = supabase.storage.from(RESUME_BUCKET);

    async function lookup() {
        const { data, error } = await supabase.from("applications").select("*")
            .eq("id", id).eq("user_id", userId).maybeSingle();
        if (error) return { status: "unavailable" } as const;
        if (!data) return { status: "missing" } as const;
        if (data.resume_version_id !== id) return { status: "conflict" } as const;
        const { data: resume, error: resumeError } = await supabase.from("resumes").select("content")
            .eq("id", id).eq("user_id", userId).maybeSingle();
        if (resumeError) return { status: "unavailable" } as const;
        const attachment = attachmentMetadata(id, resume?.content);
        if (!attachment || resume?.content.sha256 !== metadata.sha256) return { status: "conflict" } as const;
        return { status: "saved", body: { ...data, resume_attachment: attachment } } as const;
    }

    const existing = await lookup();
    if (existing.status === "saved") return { status: 200, body: existing.body };
    if (existing.status === "unavailable") return { status: 503, body: { error: "Couldn’t check this submission. Try again." } };
    if (existing.status === "conflict") return { status: 409, body: { error: "This submission already has a different attachment." } };

    // A single request owns the upload and any compensating deletion for this key.
    const stored = await bucket.upload(objectKey, upload.bytes, resumeUploadOptions);
    if (stored.error) {
        const saved = await lookup();
        if (saved.status === "saved") return { status: 200, body: saved.body };
        if (duplicateResumeUpload(stored.error)) return { status: 409, body: { error: "This upload is already in progress. Try again shortly." } };
        return { status: 502, body: { error: "Couldn’t upload the PDF. Try again." } };
    }

    const result = await supabase.rpc("create_application_with_resume_attachment", {
        p_id: id, p_application: application, p_attachment: metadata,
    });
    if (!result.error && result.data) {
        return { status: 201, body: { ...result.data, resume_attachment: attachmentMetadata(id, metadata) } };
    }

    // Reconcile a lost response before deleting an object that may already be linked.
    const saved = await lookup();
    if (saved.status === "saved") return { status: 200, body: saved.body };
    if (saved.status === "missing" && databaseRejectedResumeWrite(result)) {
        const removed = await bucket.remove([objectKey]);
        if (!removed.error) return { status: 502, body: { error: "Couldn’t save the application. The uploaded PDF was removed. Try again." } };
    }
    return { status: 503, body: { error: "Couldn’t confirm the application was saved. Try this submission again." } };
}
