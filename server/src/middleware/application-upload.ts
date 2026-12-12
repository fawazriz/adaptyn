import { raw, type RequestHandler } from "express";
import { MAX_RESUME_BYTES, type ResumeUpload } from "../lib/resume-attachment";

const multipart = raw({
    type: "multipart/form-data",
    limit: MAX_RESUME_BYTES + 64 * 1024,
    inflate: false,
});

function parseResumeUpload(dataField: "application" | "attachment"): RequestHandler {
    return (req, res, next) => {
        const contentType = req.get("Content-Type");
        if (!contentType || !/^multipart\/form-data(?:\s*;|$)/i.test(contentType)) return next();

        multipart(req, res, (error?: { status?: number }) => {
            if (error?.status === 413) return res.status(413).json({ error: "Choose a PDF no larger than 5 MB." });
            if (error) return res.status(400).json({ error: "Couldn’t read the application upload." });

            void (async () => {
                let form: FormData;
                let payload: unknown;
                try {
                    if (!Buffer.isBuffer(req.body)) throw new Error("Missing body");
                    form = await new Response(new Uint8Array(req.body), {
                        headers: { "Content-Type": contentType },
                    }).formData();
                    const fields = form.getAll(dataField);
                    if (fields.length !== 1 || typeof fields[0] !== "string") throw new Error("Missing upload data");
                    payload = JSON.parse(fields[0]);
                    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Invalid upload data");
                } catch {
                    return res.status(400).json({ error: "Couldn’t read the application upload." });
                }

                const files = form.getAll("resume");
                const requestIds = form.getAll("requestId");
                const file = files[0];
                const requestId = requestIds[0];
                if (requestIds.length !== 1 || typeof requestId !== "string" ||
                    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
                    return res.status(400).json({ error: "Invalid resume upload identifier." });
                }
                if (files.length !== 1 || !file || typeof file === "string") {
                    return res.status(400).json({ error: "Choose one PDF resume." });
                }
                if (file.size > MAX_RESUME_BYTES) return res.status(413).json({ error: "Choose a PDF no larger than 5 MB." });
                const bytes = Buffer.from(await file.arrayBuffer());
                if (!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(bytes.subarray(0, 10).toString("latin1"))) {
                    return res.status(415).json({ error: "Choose a valid PDF resume." });
                }
                const basename = file.name.split(/[/\\]/).pop()?.trim() ?? "";
                const filename = !basename || /\p{C}/u.test(basename) || basename.length > 180
                    ? "resume.pdf" : basename;
                res.locals.resumeUpload = { requestId: requestId.toLowerCase(), filename, bytes } satisfies ResumeUpload;
                req.body = payload;
                next();
            })().catch(next);
        });
    };
}

export const parseApplicationUpload = parseResumeUpload("application");
export const parseAttachmentUpload = parseResumeUpload("attachment");
