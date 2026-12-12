import { Readable } from "node:stream";
import type { NextFunction, Request, Response } from "express";
import { database, mockAttachmentBucket, mockAttachmentRpc, mockAttachmentStorage } from "./test-utils";
import { createApplication, getApplicationResume } from "../src/controllers/applicationsController";
import { getAllResumes, getResumeById, updateResume } from "../src/controllers/resumesController";
import { MAX_RESUME_BYTES, RESUME_BUCKET } from "../src/lib/resume-attachment";
import { parseApplicationUpload } from "../src/middleware/application-upload";
import { requireAuth } from "../src/middleware/auth";

const requestId = "5ef314a0-2322-4404-a985-69fbc643b73a";
const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n");
const application = { company: "Acme", role: "Engineer" };

async function invoke(
  handler: (req: Request, res: Response) => Promise<unknown>,
  options: { token?: string | null; file?: Buffer; body?: object; id?: string; mode?: string } = {},
) {
  const { token = "token-user-a", file, body = application, id, mode } = options;
  let request: Request;
  if (file) {
    const form = new FormData();
    form.set("application", JSON.stringify(body));
    form.set("requestId", requestId);
    form.set("resume", new Blob([new Uint8Array(file)], { type: "application/pdf" }), "resume.pdf");
    const outgoing = new globalThis.Request("http://localhost", { method: "POST", body: form });
    const bytes = Buffer.from(await outgoing.arrayBuffer());
    const contentType = outgoing.headers.get("content-type")!;
    request = Object.assign(Readable.from([bytes]), {
      headers: { "content-type": contentType, "content-length": bytes.length.toString() },
      get: (header: string) => header === "Content-Type" ? contentType : undefined,
    }) as unknown as Request;
  } else {
    request = { body, get: () => undefined } as unknown as Request;
  }
  request.cookies = token ? { "adaptyn-session": token } : {};
  request.params = { id: id ?? "" };
  request.query = { mode };

  return new Promise<{ status: number; body: Record<string, unknown>; redirect?: string }>((resolve, reject) => {
    let status = 200;
    const response = {
      locals: {},
      status(code: number) { status = code; return this; },
      json(body: Record<string, unknown>) { resolve({ status, body }); return this; },
      redirect(code: number, url: string) { resolve({ status: code, body: {}, redirect: url }); },
    } as unknown as Response;
    const handle: NextFunction = (error?: unknown) => {
      if (error) return reject(error);
      void handler(request, response).catch(reject);
    };
    const parse: NextFunction = (error?: unknown) => {
      if (error) return reject(error);
      parseApplicationUpload(request, response, handle);
    };
    void requireAuth(request, response, parse);
  });
}

beforeEach(() => {
  mockAttachmentStorage.upload.mockResolvedValue({ error: null });
  mockAttachmentStorage.remove.mockResolvedValue({ error: null });
  mockAttachmentRpc.mockImplementation(async (_name, { p_id, p_application, p_attachment }) => {
    const data = { ...p_application, id: p_id, user_id: "user-a", resume_version_id: p_id };
    database.applications.push(data);
    database.resumes.push({ id: p_id, user_id: "user-a", content: p_attachment });
    return { status: 200, data, error: null };
  });
});

it("uploads to the signed-in user's private folder, links both records, and replays without uploading twice", async () => {
  const created = await invoke(createApplication, { file: pdf, body: { ...application, user_id: "user-b", resume_version_id: "other-id" } });
  expect(created.status).toBe(201);
  const id = String(created.body.id);
  expect(created.body).toMatchObject({
    user_id: "user-a", resume_version_id: id,
    resume_attachment: { id, filename: "resume.pdf", size: pdf.length },
  });
  expect(mockAttachmentBucket).toHaveBeenCalledWith(RESUME_BUCKET);
  expect(mockAttachmentStorage.upload).toHaveBeenCalledWith(`user-a/${id}.pdf`, pdf,
    expect.objectContaining({ contentType: "application/pdf", upsert: false }));
  expect(database.resumes).toEqual([expect.objectContaining({ id, user_id: "user-a" })]);
  expect(await invoke(createApplication, { file: pdf })).toEqual({ ...created, status: 200 });
  expect(mockAttachmentStorage.upload).toHaveBeenCalledTimes(1);
  expect(mockAttachmentRpc).toHaveBeenCalledTimes(1);
  expect(mockAttachmentRpc).toHaveBeenCalledWith("create_application_with_resume_attachment", expect.objectContaining({
    p_application: expect.objectContaining({ resume_version_id: null }),
  }));
});

it("continues to create an application without a resume", async () => {
  expect(await invoke(createApplication)).toMatchObject({ status: 201, body: { resume_version_id: null } });
  expect(mockAttachmentStorage.upload).not.toHaveBeenCalled();
  expect(mockAttachmentRpc).not.toHaveBeenCalled();
});

it("rejects unauthenticated uploads before storage", async () => {
  expect(await invoke(createApplication, { file: pdf, token: null })).toMatchObject({
    status: 401, body: { error: "Missing token" },
  });
  expect(mockAttachmentStorage.upload).not.toHaveBeenCalled();
});

it("rejects a spoofed PDF regardless of the filename and MIME type", async () => {
  expect(await invoke(createApplication, { file: Buffer.from("not a PDF") })).toMatchObject({ status: 415 });
  expect(mockAttachmentStorage.upload).not.toHaveBeenCalled();
});

it.each([1, 128 * 1024])("rejects PDFs over the size limit by %i bytes", async (over) => {
  const oversized = Buffer.alloc(MAX_RESUME_BYTES + over);
  pdf.copy(oversized);
  expect(await invoke(createApplication, { file: oversized })).toMatchObject({ status: 413 });
  expect(mockAttachmentStorage.upload).not.toHaveBeenCalled();
});

it("validates required application fields before writing the file", async () => {
  expect(await invoke(createApplication, { file: pdf, body: { company: "Acme" } })).toMatchObject({ status: 400 });
  expect(mockAttachmentStorage.upload).not.toHaveBeenCalled();
});

it("does not write database rows when storage rejects the upload", async () => {
  mockAttachmentStorage.upload.mockResolvedValueOnce({ error: { statusCode: "403" } });
  expect(await invoke(createApplication, { file: pdf })).toMatchObject({ status: 502 });
  expect(mockAttachmentRpc).not.toHaveBeenCalled();
  expect(database.applications).toEqual([]);
  expect(database.resumes).toEqual([]);
});

it("removes the uploaded object when the database transaction is rejected", async () => {
  mockAttachmentRpc.mockResolvedValueOnce({ status: 400, error: { code: "23514" } });
  expect(await invoke(createApplication, { file: pdf })).toMatchObject({ status: 502 });
  const [key] = mockAttachmentStorage.upload.mock.lastCall!;
  expect(mockAttachmentStorage.remove).toHaveBeenCalledWith([key]);
  expect(database.applications).toEqual([]);
  expect(database.resumes).toEqual([]);
});

it("preserves the file if the transaction committed but its response was lost", async () => {
  const persist = mockAttachmentRpc.getMockImplementation()!;
  mockAttachmentRpc.mockImplementationOnce(async (...args) => {
    await persist(...args);
    return { status: 0, data: null, error: { code: "" } };
  });
  expect(await invoke(createApplication, { file: pdf })).toMatchObject({ status: 200 });
  expect(mockAttachmentStorage.remove).not.toHaveBeenCalled();
});

it("issues a short-lived download only for the owner and keeps attachments out of the editor", async () => {
  const created = await invoke(createApplication, { file: pdf });
  const id = String(created.body.id);
  mockAttachmentStorage.createSignedUrl.mockResolvedValue({ data: { signedUrl: "https://example.test/signed" }, error: null });

  expect(await invoke(getApplicationResume, { id, token: "token-user-b" })).toMatchObject({ status: 404 });
  expect(mockAttachmentStorage.createSignedUrl).not.toHaveBeenCalled();
  expect(await invoke(getApplicationResume, { id })).toMatchObject({ status: 302, redirect: "https://example.test/signed" });
  expect(mockAttachmentStorage.createSignedUrl).toHaveBeenCalledWith(`user-a/${id}.pdf`, 60, { download: "resume.pdf" });
  expect(await invoke(getAllResumes)).toMatchObject({ status: 200, body: [] });
  expect(await invoke(getResumeById, { id })).toMatchObject({ status: 404 });
  expect(await invoke(updateResume, { id, body: { name: "Changed" } })).toMatchObject({ status: 404 });
});

it("reads linked attachment metadata and signs the original PDF for viewing and named downloading", async () => {
  const id = requestId;
  const resumeId = "4db2e848-4c4a-4f66-9468-bd93981a5abe";
  const filename = "Résumé for Acme (final).pdf";
  database.applications.push({ id, user_id: "user-a", resume_version_id: resumeId });
  database.resumes.push({
    id: resumeId, user_id: "user-a",
    content: { kind: "application-pdf-attachment", filename, size: 123, storage_key: "ignored-private-key" },
  });
  mockAttachmentStorage.createSignedUrl.mockResolvedValue({ data: { signedUrl: "https://example.test/signed" }, error: null });

  expect(await invoke(getApplicationResume, { id, mode: "metadata" })).toEqual({
    status: 200, body: { attachment: { id: resumeId, filename, size: 123 }, resume_version_id: resumeId },
  });
  expect(mockAttachmentStorage.createSignedUrl).not.toHaveBeenCalled();
  expect(await invoke(getApplicationResume, { id, mode: "view" }))
    .toMatchObject({ status: 302, redirect: "https://example.test/signed" });
  expect(mockAttachmentStorage.createSignedUrl).toHaveBeenLastCalledWith(`user-a/${resumeId}.pdf`, 60, undefined);
  expect(await invoke(getApplicationResume, { id, mode: "download" }))
    .toEqual({ status: 200, body: { url: "https://example.test/signed" } });
  expect(mockAttachmentStorage.createSignedUrl).toHaveBeenLastCalledWith(`user-a/${resumeId}.pdf`, 60, { download: filename });
  expect(database.resumes).toHaveLength(1);
  expect(mockAttachmentRpc).not.toHaveBeenCalled();
});

it("reports an empty attachment for applications without a linked PDF", async () => {
  database.applications.push({ id: requestId, user_id: "user-a", resume_version_id: null });
  expect(await invoke(getApplicationResume, { id: requestId, mode: "metadata" }))
    .toEqual({ status: 200, body: { attachment: null, resume_version_id: null } });
  expect(await invoke(getApplicationResume, { id: requestId, mode: "download" })).toMatchObject({ status: 404 });
  expect(await invoke(getApplicationResume, { id: "invalid", mode: "view" }))
    .toMatchObject({ status: 400, body: { error: "Invalid application ID" } });
  expect(mockAttachmentStorage.createSignedUrl).not.toHaveBeenCalled();
});

it.each(["view", "download"])("reports a missing storage object in %s mode", async (mode) => {
  const created = await invoke(createApplication, { file: pdf });
  mockAttachmentStorage.createSignedUrl.mockResolvedValue({ data: null, error: { status: 400, statusCode: "NoSuchKey" } });
  expect(await invoke(getApplicationResume, { id: String(created.body.id), mode })).toEqual({
    status: 404, body: { error: "The attached PDF is no longer available." },
  });
});

it("checks both ownership boundaries on every access mode", async () => {
  const created = await invoke(createApplication, { file: pdf });
  const id = String(created.body.id);
  const foreignApplication = { ...database.applications[0], id: requestId, user_id: "user-b" };
  database.applications.push(foreignApplication);

  for (const mode of ["metadata", "view", "download"]) {
    expect(await invoke(getApplicationResume, { id, mode, token: null })).toMatchObject({ status: 401 });
    expect(await invoke(getApplicationResume, { id, mode, token: "token-user-b" })).toMatchObject({ status: 404 });
    expect(await invoke(getApplicationResume, { id: requestId, mode, token: "token-user-b" })).toMatchObject({
      status: mode === "metadata" ? 200 : 404,
      body: mode === "metadata" ? { attachment: null } : { error: "Resume attachment not found" },
    });
  }
  expect(mockAttachmentStorage.createSignedUrl).not.toHaveBeenCalled();
});

it("rejects a client-supplied resume ID belonging to another user", async () => {
  database.resumes.push({ id: "foreign", user_id: "user-b" });
  expect(await invoke(createApplication, { body: { ...application, resume_version_id: "foreign" } }))
    .toMatchObject({ status: 400, body: { error: "Resume not found" } });
  expect(database.applications).toEqual([]);
});
