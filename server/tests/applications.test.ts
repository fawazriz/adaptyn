import request, { type Test } from "supertest";
import { app, asUser, database, databaseErrors, mockAttachmentRpc, mockAttachmentStorage, mockSupabase } from "./test-utils";

const ownApplication = {
  id: "a-1", user_id: "user-a", company: "Acme", role: "Engineer", status: "saved", reference_number: "REQ-2027-001",
  work_type: "in_person",
};
const otherApplication = { id: "b-1", user_id: "user-b", company: "Other", role: "Engineer", status: "saved" };

// Check application routes with data owned by two users.
describe("job applications", () => {
  it("creates an application with defaults and uses the authenticated owner", async () => {
    const response = await request(app).post("/api/applications").set(asUser())
      .send({ company: "Acme", role: "Engineer", user_id: "user-b", id: "spoofed" });
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: "applications-1", user_id: "user-a", company: "Acme", role: "Engineer",
      job_url: null, job_description: null, reference_number: null, status: "saved", applied_date: null, salary_min: null,
      salary_max: null, location: null, work_type: null, source: "other", resume_version_id: null, notes: null,
    });
    expect(database.applications).toEqual([response.body]);
  });

  it("persists all supported optional creation fields", async () => {
    database.resumes.push({ id: "resume-1", user_id: "user-a" });
    const body = {
      company: "Acme", role: "Engineer", job_url: "https://example.com/job", reference_number: "JR123456",
      job_description: "Build APIs.\n\n  Document releases.\n",
      status: "applied", applied_date: "2026-10-01", salary_min: 80000, salary_max: 100000,
      location: "Toronto", work_type: "hybrid", source: "referral", resume_version_id: "resume-1", notes: "Contact recruiter",
    };
    const response = await request(app).post("/api/applications").set(asUser()).send(body);
    expect(response.status).toBe(201);
    expect(response.body).toEqual({ id: "applications-1", user_id: "user-a", ...body });
    expect(database.applications).toEqual([response.body]);
  });

  it("creates a saved application with a null application date", async () => {
    const jobDescription = "Responsibilities\n  Build APIs\n\nRequirements\n  TypeScript";
    const response = await request(app).post("/api/applications").set(asUser())
      .send({ company: "Acme", role: "Engineer", status: "saved", applied_date: "2026-12-05", source: "company", job_description: jobDescription })
      .expect(201);
    expect(response.body).toMatchObject({ status: "saved", applied_date: null, source: "company", resume_version_id: null, job_description: jobDescription });
    expect(database.applications).toEqual([response.body]);
    const retrieved = await request(app).get(`/api/applications/${response.body.id}`).set(asUser()).expect(200);
    expect(retrieved.body.job_description).toBe(jobDescription);
  });

  it("creates an applied application without a resume and stores the exact calendar date", async () => {
    const response = await request(app).post("/api/applications").set(asUser())
      .send({ company: "Acme", role: "Engineer", status: "applied", applied_date: "2028-02-29", job_description: " \n  " })
      .expect(201);
    expect(response.body).toMatchObject({ status: "applied", applied_date: "2028-02-29", resume_version_id: null, job_description: null });
    expect(database.applications).toEqual([response.body]);
  });

  it.each([undefined, null, "", "2026-02-29", "2026-13-01", "2026-12-05T00:00:00Z", 123])(
    "rejects applied applications with a missing or invalid date (%j)",
    async (applied_date) => {
      await request(app).post("/api/applications").set(asUser())
        .send({ company: "Acme", role: "Engineer", status: "applied", applied_date })
        .expect(400, { error: "Enter a valid application date." });
      expect(mockSupabase.from).not.toHaveBeenCalled();
      expect(database.applications).toEqual([]);
    },
  );

  it("authenticates and handles multipart PDF submissions on the same creation route", async () => {
    const pdf = Buffer.from("%PDF-1.7\n%%EOF\n");
    const description = "Build the platform.\n\n  Maintain its APIs.";
    const multipart = (pending: Test, appliedDate = "2026-12-05") => pending
      .field("requestId", "5ef314a0-2322-4404-a985-69fbc643b73a")
      .field("application", JSON.stringify({
        company: "Acme", role: "Engineer", status: "applied", applied_date: appliedDate, job_description: description,
      }))
      .attach("resume", pdf, { filename: "resume.pdf", contentType: "application/pdf" });
    expect((await multipart(request(app).post("/api/applications"))).status).toBe(401);
    await multipart(request(app).post("/api/applications").set(asUser()), "2026-02-30")
      .expect(400, { error: "Enter a valid application date." });
    expect(mockAttachmentStorage.upload).not.toHaveBeenCalled();

    mockAttachmentStorage.upload.mockResolvedValue({ error: null });
    mockAttachmentRpc.mockImplementation(async (_name, { p_application, p_id }) => ({
      data: { ...p_application, id: p_id, resume_version_id: p_id }, error: null,
    }));
    const response = await multipart(request(app).post("/api/applications").set(asUser()));
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      user_id: "user-a", company: "Acme", resume_version_id: response.body.id,
      status: "applied", applied_date: "2026-12-05",
      job_description: description,
      resume_attachment: { id: response.body.id, filename: "resume.pdf", size: pdf.length },
    });
  });

  it("updates the description without changing other fields and preserves it on later omitted updates", async () => {
    database.applications.push({ ...ownApplication, notes: "Keep these notes", job_description: null });
    const description = "  New requirements\n\n" + "x".repeat(9_000) + "\n";
    const saved = await request(app).put("/api/applications/a-1").set(asUser())
      .send({ job_description: description }).expect(200);
    expect(saved.body).toEqual({ ...ownApplication, notes: "Keep these notes", job_description: description });
    const moved = await request(app).put("/api/applications/a-1").set(asUser())
      .send({ status: "applied" }).expect(200);
    expect(moved.body.job_description).toBe(description);
  });

  it.each([null, "", " \n\t "])("clears a description with %j", async (job_description) => {
    database.applications.push({ ...ownApplication, job_description: "Old description" });
    const response = await request(app).put("/api/applications/a-1").set(asUser())
      .send({ job_description }).expect(200);
    expect(response.body.job_description).toBeNull();
    expect(database.applications[0].job_description).toBeNull();
  });

  it.each([
    [12, "Job description must be a string or null"],
    [{ description: "wrong type" }, "Job description must be a string or null"],
    ["x".repeat(10_001), "Job description must be 10,000 characters or fewer"],
  ])("rejects invalid descriptions in create and update: %#", async (job_description, error) => {
    database.applications.push({ ...ownApplication });
    await request(app).post("/api/applications").set(asUser())
      .send({ company: "Acme", role: "Engineer", job_description }).expect(400, { error });
    await request(app).put("/api/applications/a-1").set(asUser()).send({ job_description }).expect(400, { error });
    expect(mockSupabase.from).not.toHaveBeenCalled();
    expect(database.applications).toEqual([ownApplication]);
  });

  it("rejects job description updates to another user's application", async () => {
    const other = { ...otherApplication, job_description: "Private description" };
    database.applications.push({ ...other });
    await request(app).put("/api/applications/b-1").set(asUser())
      .send({ job_description: "Changed" }).expect(404);
    expect(database.applications).toEqual([other]);
  });

  it("serves attachment metadata and signed access through the authenticated resume route", async () => {
    const id = "5ef314a0-2322-4404-a985-69fbc643b73a";
    const filename = "Original resume.pdf";
    database.applications.push({ ...ownApplication, id, resume_version_id: id });
    database.resumes.push({ id, user_id: "user-a", content: { kind: "application-pdf-attachment", filename, size: 123 } });
    mockAttachmentStorage.createSignedUrl.mockResolvedValue({ data: { signedUrl: "https://example.test/signed" }, error: null });

    const url = `/api/applications/${id}/resume`;
    await request(app).get(url).query({ mode: "view" }).expect(401);
    await request(app).get(url).set(asUser("token-user-b")).query({ mode: "metadata" }).expect(404);
    await request(app).get(url).set(asUser()).query({ mode: "metadata" })
      .expect(200, { attachment: { id, filename, size: 123 }, resume_version_id: id });
    await request(app).get(url).set(asUser()).query({ mode: "view" })
      .expect(302).expect("Location", "https://example.test/signed");
    await request(app).get(url).set(asUser()).query({ mode: "download" })
      .expect("Cache-Control", "private, no-store").expect(200, { url: "https://example.test/signed" });
  });

  it.each([
    ["  00012345  ", "00012345"], ["", null], ["  ", null], [null, null],
  ])("creates and retrieves a normalized reference number from %j", async (input, expected) => {
    const created = await request(app).post("/api/applications").set(asUser())
      .send({ company: "Acme", role: "Engineer", reference_number: input });
    expect(created.status).toBe(201);
    expect(created.body.reference_number).toBe(expected);
    expect(database.applications[0]?.reference_number).toBe(expected);

    const retrieved = await request(app).get(`/api/applications/${created.body.id}`).set(asUser());
    expect(retrieved.status).toBe(200);
    expect(retrieved.body.reference_number).toBe(expected);
  });

  it.each([[12345], [false], [{}], [[]]])("rejects a non-string reference number: %j", async (value) => {
    database.applications.push({ ...ownApplication });
    const created = await request(app).post("/api/applications").set(asUser())
      .send({ company: "Acme", role: "Engineer", reference_number: value });
    const updated = await request(app).put("/api/applications/a-1").set(asUser())
      .send({ reference_number: value });
    for (const response of [created, updated]) {
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: "Reference number must be a string or null" });
    }
    expect(mockSupabase.from).not.toHaveBeenCalled();
    expect(database.applications).toEqual([ownApplication]);
  });

  it.each(["remote", "hybrid", "in_person", null])("creates and retrieves work type %j", async (workType) => {
    const created = await request(app).post("/api/applications").set(asUser())
      .send({ company: "Acme", role: "Engineer", work_type: workType });
    expect(created.status).toBe(201);
    expect(created.body.work_type).toBe(workType);
    expect(database.applications).toEqual([created.body]);

    const retrieved = await request(app).get(`/api/applications/${created.body.id}`).set(asUser());
    expect(retrieved.status).toBe(200);
    expect(retrieved.body.work_type).toBe(workType);
  });

  it.each(["in-person", "onsite", "REMOTE", "", 1, false])("rejects invalid work type %j", async (workType) => {
    database.applications.push({ ...ownApplication });
    const created = await request(app).post("/api/applications").set(asUser())
      .send({ company: "Acme", role: "Engineer", work_type: workType });
    const updated = await request(app).put("/api/applications/a-1").set(asUser())
      .send({ work_type: workType });
    for (const response of [created, updated]) {
      expect(response.status).toBe(400);
      expect(response.body.error).toContain("Work type must be");
    }
    expect(mockSupabase.from).not.toHaveBeenCalled();
    expect(database.applications).toEqual([ownApplication]);
  });

  it.each([
    {}, { role: "Engineer" }, { company: "Acme" },
    { company: "", role: "Engineer" }, { company: "Acme", role: "" },
    { company: null, role: "Engineer" }, { company: "Acme", role: false },
  ])("rejects missing or falsy required fields: %j", async (body) => {
    const response = await request(app).post("/api/applications").set(asUser()).send(body);
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Company and role are required" });
    expect(mockSupabase.from).not.toHaveBeenCalled();
    expect(database.applications).toEqual([]);
  });

  it("returns only the authenticated user's applications", async () => {
    database.applications.push({ ...ownApplication }, { ...otherApplication });
    const response = await request(app).get("/api/applications").set(asUser());
    expect(response.status).toBe(200);
    expect(response.body).toEqual([ownApplication]);
  });

  it("returns an empty list when the user has no applications", async () => {
    const response = await request(app).get("/api/applications").set(asUser());
    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it("retrieves an owned application by id", async () => {
    database.applications.push({ ...ownApplication }, { ...otherApplication });
    const response = await request(app).get("/api/applications/a-1").set(asUser());
    expect(response.status).toBe(200);
    expect(response.body).toEqual(ownApplication);
  });

  it.each(["missing", "b-1"])("hides missing or foreign application %s", async (id) => {
    database.applications.push({ ...otherApplication });
    const response = await request(app).get(`/api/applications/${id}`).set(asUser());
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "Application not found" });
    expect(database.applications).toEqual([otherApplication]);
  });

  // This exercises the existing category query contract. The fake is not a
  // schema emulator; see README.md for the missing category migration.
  it("filters category results by both category and authenticated owner", async () => {
    const match = { ...ownApplication, category: "engineering" };
    database.applications.push(match, { ...otherApplication, category: "engineering" },
      { ...ownApplication, id: "a-2", category: "design" });
    const response = await request(app).get("/api/applications/category/engineering").set(asUser());
    expect(response.status).toBe(200);
    expect(response.body).toEqual([match]);
  });

  it("returns an empty list for an unmatched category", async () => {
    const response = await request(app).get("/api/applications/category/unknown").set(asUser());
    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it("updates every supported field without changing ownership or unrelated data", async () => {
    database.applications.push({ ...ownApplication, notes: "Keep" }, { ...otherApplication });
    const updates = { company: "New Co", role: "Senior Engineer", job_url: "https://example.com/new",
      status: "interview", applied_date: "2026-10-02", reference_number: "JR123456" };
    const response = await request(app).put("/api/applications/a-1").set(asUser())
      .send({ ...updates, user_id: "user-b", id: "hijack" });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...ownApplication, notes: "Keep", ...updates });
    expect(database.applications).toEqual([response.body, otherApplication]);
  });

  it.each([
    ["  00012345  ", "00012345"], ["", null], ["  ", null], [null, null],
  ])("updates or clears the reference number from %j", async (input, expected) => {
    database.applications.push({ ...ownApplication });
    const response = await request(app).put("/api/applications/a-1").set(asUser())
      .send({ reference_number: input });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...ownApplication, reference_number: expected });
    expect(database.applications).toEqual([response.body]);
  });

  it("keeps the reference number and work type during a status-only update", async () => {
    database.applications.push({ ...ownApplication });
    const response = await request(app).put("/api/applications/a-1").set(asUser())
      .send({ status: "applied" });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...ownApplication, status: "applied" });
    expect(database.applications).toEqual([response.body]);
  });

  it.each(["remote", "hybrid", null])("updates or clears the work type to %j", async (workType) => {
    database.applications.push({ ...ownApplication }, { ...otherApplication });
    const response = await request(app).put("/api/applications/a-1").set(asUser())
      .send({ work_type: workType });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...ownApplication, work_type: workType });
    expect(database.applications).toEqual([response.body, otherApplication]);

    const retrieved = await request(app).get("/api/applications/a-1").set(asUser());
    expect(retrieved.status).toBe(200);
    expect(retrieved.body.work_type).toBe(workType);
  });

  it.each([{}, { company: "", role: null, job_url: false, status: "", applied_date: null }])(
    "ignores empty or falsy update fields: %j", async (updates) => {
      database.applications.push({ ...ownApplication });
      const response = await request(app).put("/api/applications/a-1").set(asUser()).send(updates);
      expect(response.status).toBe(200);
      expect(response.body).toEqual(ownApplication);
      expect(database.applications).toEqual([ownApplication]);
    },
  );

  it.each(["missing", "b-1"])("does not update missing or foreign application %s", async (id) => {
    database.applications.push({ ...ownApplication }, { ...otherApplication });
    const response = await request(app).put(`/api/applications/${id}`).set(asUser()).send({ company: "Changed" });
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "Application not found" });
    expect(database.applications).toEqual([ownApplication, otherApplication]);
  });

  it("deletes only the owned application", async () => {
    database.applications.push({ ...ownApplication }, { ...otherApplication });
    const response = await request(app).delete("/api/applications/a-1").set(asUser());
    expect(response.status).toBe(204);
    expect(response.text).toBe("");
    expect(database.applications).toEqual([otherApplication]);
  });

  it.each(["missing", "b-1"])("safely returns 204 deleting missing or foreign application %s", async (id) => {
    database.applications.push({ ...ownApplication }, { ...otherApplication });
    const response = await request(app).delete(`/api/applications/${id}`).set(asUser());
    expect(response.status).toBe(204);
    expect(response.text).toBe("");
    expect(database.applications).toEqual([ownApplication, otherApplication]);
  });

  it.each([
    // Simulate a database failure for each route.
    ["get", "/api/applications", "select", 500, "Database unavailable"],
    ["get", "/api/applications/a-1", "select", 404, "Application not found"],
    ["get", "/api/applications/category/engineering", "select", 500, "Database unavailable"],
    ["post", "/api/applications", "insert", 400, "Database unavailable"],
    ["put", "/api/applications/a-1", "update", 400, "Database unavailable"],
    ["delete", "/api/applications/a-1", "delete", 400, "Database unavailable"],
  ] as const)("handles %s %s database failures", async (method, url, operation, status, error) => {
    database.applications.push({ ...ownApplication }, { ...otherApplication });
    databaseErrors[`applications:${operation}`] = "Database unavailable";
    const response = await request(app)[method](url).set(asUser()).send({ company: "Changed", role: "Engineer" });
    expect(response.status).toBe(status);
    expect(response.body).toEqual({ error });
    expect(database.applications).toEqual([ownApplication, otherApplication]);
  });

  it.each([
    ["post", { company: "Acme", role: "Engineer", status: "invalid" }, "insert"],
    ["post", { company: "Acme", role: "Engineer", source: "invalid" }, "insert"],
    ["put", { status: "invalid" }, "update"],
  ] as const)("surfaces database validation for %s %j", async (method, body, operation) => {
    database.applications.push({ ...ownApplication });
    databaseErrors[`applications:${operation}`] = "violates check constraint";
    const response = await request(app)[method](method === "post" ? "/api/applications" : "/api/applications/a-1")
      .set(asUser()).send(body);
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "violates check constraint" });
    expect(database.applications).toEqual([ownApplication]);
  });
});
