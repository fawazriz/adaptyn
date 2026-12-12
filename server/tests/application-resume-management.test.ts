import request from "supertest";
import { app, asUser, database, mockAttachmentRpc, mockAttachmentStorage } from "./test-utils";

const applicationId = "5ef314a0-2322-4404-a985-69fbc643b73a";
const previousId = "4db2e848-4c4a-4f66-9468-bd93981a5abe";
const submitId = "6b658a53-23fa-4cdb-95dd-448f3f7c8714";
const url = `/api/applications/${applicationId}/resume`;
const pdf = Buffer.from("%PDF-1.7\n%%EOF\n");
const kind = "application-pdf-attachment";

function seed({ linked = true, owner = "user-a" } = {}) {
  const application = { id: applicationId, user_id: owner, resume_version_id: linked ? previousId : null };
  database.applications.push(application);
  if (linked) database.resumes.push({ id: previousId, user_id: owner, content: { kind, filename: "Previous.pdf", size: 100 } });
  return application;
}

function upload(expected: string | null, file = pdf, token: string | null = "token-user-a") {
  const pending = request(app).patch(url)
    .field("requestId", submitId)
    .field("attachment", JSON.stringify({ expected_resume_version_id: expected }))
    .attach("resume", file, { filename: "New Resume.pdf", contentType: "application/pdf" });
  return token ? pending.set(asUser(token)) : pending;
}

function detach(expected: string | null) {
  return request(app).delete(url).set(asUser()).send({ expected_resume_version_id: expected });
}

beforeEach(() => {
  mockAttachmentStorage.upload.mockResolvedValue({ error: null });
  mockAttachmentStorage.remove.mockResolvedValue({ data: [{ name: "file" }], error: null });
  mockAttachmentRpc.mockImplementation(async (name, params) => {
    if (name === "claim_unused_application_resume") {
      const resume = database.resumes.find(({ id, user_id }) => id === params.p_resume_id && user_id === "user-a");
      const content = resume?.content as { kind?: string; cleanup_pending?: boolean } | undefined;
      if (content?.kind !== kind || database.applications.some(({ resume_version_id }) => resume_version_id === params.p_resume_id)) {
        return { data: false, error: null };
      }
      content.cleanup_pending = true;
      return { data: true, error: null };
    }

    expect(name).toBe("change_application_resume_attachment");
    const owned = database.applications.find(({ id, user_id }) => id === params.p_application_id && user_id === "user-a");
    if (!owned) return { status: 404, error: { code: "PT404" } };
    if (owned.resume_version_id !== params.p_expected_resume_id) return { status: 409, error: { code: "PT409" } };
    if (params.p_resume_id) {
      database.resumes.push({ id: params.p_resume_id, user_id: "user-a", content: params.p_attachment });
    } else if (owned.resume_version_id && !database.resumes.some(({ id, user_id, content }) =>
      id === owned.resume_version_id && user_id === "user-a" && (content as { kind?: string })?.kind === kind)) {
      return { status: 404, error: { code: "PT404" } };
    }
    owned.resume_version_id = params.p_resume_id;
    return { data: structuredClone(owned), error: null };
  });
});

it("attaches a PDF to an application without a resume and reuses a successful retry", async () => {
  seed({ linked: false });
  const created = await upload(null).expect(200);
  const id = created.body.attachment.id;
  expect(created.body).toMatchObject({
    application: { id: applicationId, user_id: "user-a", resume_version_id: id },
    attachment: { id, filename: "New Resume.pdf", size: pdf.length },
  });
  expect(mockAttachmentStorage.upload).toHaveBeenCalledWith(`user-a/${id}.pdf`, pdf, expect.objectContaining({ upsert: false }));
  await upload(null).expect(200, created.body);
  expect(mockAttachmentStorage.upload).toHaveBeenCalledTimes(1);
  expect(database.resumes).toHaveLength(1);
});

it("links the replacement before deleting an unreferenced PDF and metadata", async () => {
  const application = seed();
  mockAttachmentStorage.remove.mockImplementationOnce(async () => {
    expect(application.resume_version_id).not.toBe(previousId);
    expect(database.resumes).toHaveLength(2);
    return { data: [{ name: "file" }], error: null };
  });
  const replaced = await upload(previousId).expect(200);
  expect(replaced.body.attachment.id).toBe(application.resume_version_id);
  expect(mockAttachmentStorage.remove).toHaveBeenCalledWith([`user-a/${previousId}.pdf`]);
  expect(database.resumes.map(({ id }) => id)).toEqual([replaced.body.attachment.id]);
});

it("detaches and deletes an unreferenced uploaded resume", async () => {
  const application = seed();
  await detach(previousId).expect(200, { application: { ...application, resume_version_id: null }, attachment: null });
  expect(mockAttachmentStorage.remove).toHaveBeenCalledWith([`user-a/${previousId}.pdf`]);
  expect(database.resumes).toEqual([]);
});

it.each(["replace", "remove"])("preserves a shared PDF and metadata on %s", async (action) => {
  seed();
  database.applications.push({ id: "other-application", user_id: "user-a", resume_version_id: previousId });
  await (action === "replace" ? upload(previousId) : detach(previousId)).expect(200);
  expect(database.applications[1].resume_version_id).toBe(previousId);
  expect(database.resumes.some(({ id }) => id === previousId)).toBe(true);
  expect(mockAttachmentStorage.remove).not.toHaveBeenCalled();
});

it("preserves editable resume records while allowing the application to attach a PDF", async () => {
  seed();
  database.resumes[0].content = { header: { fullName: "Editor resume" } };
  await detach(previousId).expect(404);
  await upload(previousId).expect(200);
  expect(mockAttachmentStorage.remove).not.toHaveBeenCalled();
  expect(database.resumes.some(({ id }) => id === previousId)).toBe(true);
});

it("rejects unauthenticated and other users’ mutations before writing to storage", async () => {
  seed({ owner: "user-b" });
  await upload(previousId, pdf, null).expect(401);
  await request(app).delete(url).send({ expected_resume_version_id: previousId }).expect(401);
  await upload(previousId).expect(404);
  await detach(previousId).expect(404);
  expect(mockAttachmentStorage.upload).not.toHaveBeenCalled();
  expect(mockAttachmentRpc).not.toHaveBeenCalled();
});

it("rejects non-PDF and oversized replacements on the server", async () => {
  seed();
  await upload(previousId, Buffer.from("not a PDF")).expect(415);
  const oversized = Buffer.alloc(5 * 1024 * 1024 + 1);
  pdf.copy(oversized);
  await upload(previousId, oversized).expect(413);
  expect(mockAttachmentStorage.upload).not.toHaveBeenCalled();
});

it("keeps the previous attachment when storage rejects the replacement", async () => {
  const application = seed();
  mockAttachmentStorage.upload.mockResolvedValueOnce({ error: { status: 500 } });
  await upload(previousId).expect(502);
  expect(application.resume_version_id).toBe(previousId);
  expect(mockAttachmentRpc).not.toHaveBeenCalled();
  expect(mockAttachmentStorage.remove).not.toHaveBeenCalled();
});

it("keeps the previous attachment and cleans up only the new upload when the database rejects the link", async () => {
  const application = seed();
  mockAttachmentRpc.mockResolvedValueOnce({ status: 400, error: { code: "23514" } });
  await upload(previousId).expect(502);
  expect(application.resume_version_id).toBe(previousId);
  expect(mockAttachmentStorage.remove).toHaveBeenCalledWith([mockAttachmentStorage.upload.mock.lastCall?.[0]]);
  expect(database.resumes.map(({ id }) => id)).toEqual([previousId]);
});

it("reports missing attachment setup and cleans up the unlinked upload", async () => {
  const application = seed();
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  mockAttachmentRpc.mockResolvedValueOnce({ status: 404, error: { code: "PGRST202", details: "Internal database details" } });
  try {
    const response = await upload(previousId).expect(503);
    expect(response.body.error).toContain("Apply migration 007 or reload the Supabase schema cache");
    expect(warn).toHaveBeenCalledWith("Application resume link failed", { status: 404, code: "PGRST202" });
    expect(application.resume_version_id).toBe(previousId);
    expect(mockAttachmentStorage.remove).toHaveBeenCalledWith([mockAttachmentStorage.upload.mock.lastCall?.[0]]);
  } finally {
    warn.mockRestore();
  }
});

it.each(["replace", "remove"])("reports cleanup failure after a successful %s and keeps metadata for cleanup", async (action) => {
  const application = seed();
  mockAttachmentStorage.remove.mockResolvedValueOnce({ error: { status: 500 } });
  const response = await (action === "replace" ? upload(previousId) : detach(previousId)).expect(200);
  expect(application.resume_version_id).not.toBe(previousId);
  expect(response.body.cleanup_warning).toMatch(/could not be cleaned up/);
  expect(database.resumes[0].content).toMatchObject({ cleanup_pending: true });
});

it("rejects a stale expected attachment and leaves the current attachment in place", async () => {
  const application = seed();
  await upload(null).expect(409);
  await detach(null).expect(409);
  expect(application.resume_version_id).toBe(previousId);
  expect(mockAttachmentStorage.upload).not.toHaveBeenCalled();
});
