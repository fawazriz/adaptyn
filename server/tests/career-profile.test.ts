import request from "supertest";
import { app, asUser, database, databaseErrors, mockAttachmentRpc } from "./test-utils";

const api = "/api/career-profile";
const ownResume = "00000000-0000-4000-8000-000000000001";
const otherResume = "00000000-0000-4000-8000-000000000002";
const pdf = "00000000-0000-4000-8000-000000000003";

beforeEach(() => {
  database.profiles.push(
    { id: "user-a", full_name: "User A", email: "a@example.com" },
    { id: "user-b", full_name: "User B", email: "b@example.com" },
  );
});

it("requires a verified session on every career profile endpoint", async () => {
  const anonymous = request(app);
  for (const result of await Promise.all([
    anonymous.get(api),
    anonymous.put(`${api}/personal`).set(asUser("invalid")),
    anonymous.put(`${api}/reference-resume`),
    anonymous.post(`${api}/skills`),
    anonymous.put(`${api}/skills/${ownResume}`),
    anonymous.delete(`${api}/skills/${ownResume}`),
  ])) {
    expect(result.status).toBe(401);
  }
});

it("returns account defaults and empty sections for a new career profile", async () => {
  const result = await request(app).get(api).set(asUser());
  expect(result.status).toBe(200);
  expect(result.body).toMatchObject({
    personal: { full_name: "User A", email: "a@example.com", professional_headline: null },
    reference_resume: null, education: [], experiences: [], projects: [], skills: [], certifications: [],
  });
  expect(database.career_profiles).toEqual([]);
});

it("validates and sends a single personal update to the database with trimmed fields", async () => {
  mockAttachmentRpc.mockResolvedValue({ error: null, data: {
    full_name: "New Name", email: "a@example.com", contact_email: "work@example.com",
  } });
  const result = await request(app).put(`${api}/personal`).set(asUser()).send({
    full_name: " New Name ", contact_email: " work@example.com ", professional_summary: " First line\nSecond line ",
  });
  expect(result.status).toBe(200);
  expect(result.body).toMatchObject({ full_name: "New Name", email: "a@example.com", contact_email: "work@example.com" });
  expect(mockAttachmentRpc).toHaveBeenCalledWith("save_career_personal", {
    p_full_name: "New Name",
    p_fields: {
      professional_headline: null, contact_email: "work@example.com", phone_number: null, location: null,
      linkedin_url: null, github_url: null, portfolio_url: null, professional_summary: "First line\nSecond line",
    },
  });
});

it.each([
  ["education", "institution", { institution: "University", currently_enrolled: true, start_date: "2024-09-01" }],
  ["experiences", "job_title", { company: "Studio", job_title: "Developer", currently_working: true }],
  ["projects", "name", { name: "Portfolio", repository_url: "https://example.test/project" }],
  ["skills", "name", { name: "TypeScript", category: "Languages" }],
  ["certifications", "name", { name: "Service award", type: "award", issue_date: "2026-02-01" }],
] as const)("creates, retrieves, updates and deletes %s records", async (section, field, body) => {
  const create = await request(app).post(`${api}/${section}`).set(asUser()).send(body);
  expect(create.status).toBe(201);
  expect(create.body).toMatchObject({ ...body, user_id: "user-a" });
  const id = create.body.id;
  const get = await request(app).get(api).set(asUser());
  expect(get.body[section]).toEqual([create.body]);
  const update = await request(app).put(`${api}/${section}/${id}`).set(asUser()).send({ ...body, [field]: "Updated" });
  expect(update.status).toBe(200);
  expect(update.body[field]).toBe("Updated");
  expect((await request(app).delete(`${api}/${section}/${id}`).set(asUser())).status).toBe(204);
  expect((await request(app).get(api).set(asUser())).body[section]).toEqual([]);
});

it("retrieves all pages of an owner's repeatable records", async () => {
  database.profile_skills.push(...Array.from({ length: 102 }, (_, index) => ({
    id: String(index).padStart(3, "0"), user_id: "user-a", name: `Skill ${index}`,
  })));
  const response = await request(app).get(api).set(asUser());
  expect(response.body.skills).toHaveLength(102);
  expect(response.body.skills[101].name).toBe("Skill 101");
});

it("keeps account, career, and individual records scoped to the authenticated owner", async () => {
  const other = asUser("token-user-b");
  const created = await request(app).post(`${api}/skills`).set(other).send({ name: "Private", category: "Test" });
  database.career_profiles.push({ user_id: "user-b", professional_summary: "Private summary" });
  const read = await request(app).get(`${api}?user_id=user-b`).set(asUser());
  expect(read.body).toMatchObject({ personal: { full_name: "User A", professional_summary: null }, skills: [] });
  const path = `${api}/skills/${created.body.id}`;
  expect((await request(app).put(path).set(asUser()).send({ name: "Changed", category: "Test" })).status).toBe(404);
  expect((await request(app).delete(path).set(asUser())).status).toBe(404);
  expect((await request(app).get(api).set(other)).body.skills).toEqual([created.body]);
});

it("selects and clears only an owned editable resume without touching its data", async () => {
  database.resumes.push(
    { id: ownResume, user_id: "user-a", name: "Editable", content: { skills: [] } },
    { id: otherResume, user_id: "user-b", name: "Private", content: {} },
    { id: pdf, user_id: "user-a", name: "Submitted", content: { kind: "application-pdf-attachment" } },
  );
  async function setReference(resume_id: string | null) {
    return request(app).put(`${api}/reference-resume`).set(asUser()).send({ resume_id });
  }
  expect((await setReference(otherResume)).status).toBe(404);
  expect((await setReference(pdf)).status).toBe(404);
  expect(database.career_profiles).toEqual([]);
  const selected = await setReference(ownResume);
  expect(selected.body).toEqual({ reference_resume: { id: ownResume, name: "Editable" } });
  expect((await request(app).get(api).set(asUser())).body.reference_resume).toEqual(selected.body.reference_resume);
  expect((await setReference(null)).body).toEqual({ reference_resume: null });
  expect((await request(app).get(api).set(asUser())).body.reference_resume).toBeNull();
  expect(database.resumes).toHaveLength(3);
});

it.each([
  ["personal", { contact_email: "bad" }],
  ["personal", { email: "other@example.com" }],
  ["personal", { github_url: "javascript:alert(1)" }],
  ["personal", { portfolio_url: "https://user:secret@example.com" }],
  ["skills", { name: "   ", category: "Test" }],
  ["skills", { name: "A", category: "B", user_id: "user-b" }],
  ["education", { institution: "A", start_date: "2025-02-29" }],
  ["education", { institution: "A", graduation_date: "2025-01-01", start_date: "2025-02-01" }],
  ["experiences", { company: "A", job_title: "B", currently_working: true, end_date: "2025-10-01" }],
  ["projects", { name: "A", currently_working: "true" }],
  ["certifications", { name: "A", type: "license" }],
  ["certifications", { name: "A", type: "certification", issue_date: "2026-01-01", expiration_date: "2025-01-01" }],
])("rejects invalid %s values %#", async (section, body) => {
  const method = section === "personal" ? "put" : "post";
  const result = await request(app)[method](`${api}/${section}`).set(asUser()).send(body);
  expect(result.status).toBe(400);
  expect(result.body.error).toEqual(expect.any(String));
  expect(mockAttachmentRpc).not.toHaveBeenCalled();
});

it("returns consistent errors for invalid IDs, unknown sections and database failures", async () => {
  expect((await request(app).delete(`${api}/skills/not-a-uuid`).set(asUser())).status).toBe(400);
  expect((await request(app).post(`${api}/resumes`).set(asUser()).send({})).status).toBe(404);
  databaseErrors["profile_skills:select"] = "Private database details";
  const response = await request(app).get(api).set(asUser());
  expect(response.status).toBe(500);
  expect(response.body).toEqual({ error: "Could not access career profile data" });
});
