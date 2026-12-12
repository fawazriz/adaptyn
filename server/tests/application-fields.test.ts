import type { Request, Response } from "express";
import { createApplication, getApplicationById, updateApplication } from "../src/controllers/applicationsController";
import { database, mockSupabase } from "./test-utils";

async function callApplication(
  handler: (req: Request, res: Response) => Promise<unknown>,
  body: Record<string, unknown> = {},
  id?: string,
) {
  const req = {
    body,
    params: { id },
    user: { id: "user-a" },
    supabase: { from: mockSupabase.from },
  } as unknown as Request;
  const status = jest.fn().mockReturnThis();
  const json = jest.fn();
  await handler(req, { status, json } as unknown as Response);
  return { status: status.mock.lastCall?.[0], body: json.mock.lastCall?.[0] };
}

describe("application location", () => {
  it.each([null, "  "])("creates, edits, retrieves, and clears a location with %j", async (cleared) => {
    const created = await callApplication(createApplication, {
      company: "Acme", role: "Engineer", location: "  Toronto, ON  ",
    });
    expect(created).toMatchObject({ status: 201, body: { location: "Toronto, ON" } });
    const id = created.body.id;
    expect((await callApplication(getApplicationById, {}, id)).body.location).toBe("Toronto, ON");
    expect((await callApplication(updateApplication, { status: "applied" }, id)).body.location).toBe("Toronto, ON");
    expect(await callApplication(updateApplication, { location: "Ottawa, ON" }, id))
      .toMatchObject({ status: 200, body: { location: "Ottawa, ON" } });
    expect(await callApplication(updateApplication, { location: cleared }, id))
      .toMatchObject({ status: 200, body: { location: null } });
    expect((await callApplication(getApplicationById, {}, id)).body.location).toBeNull();
  });

  it("rejects non-string locations without querying the database", async () => {
    expect(await callApplication(createApplication, { company: "Acme", role: "Engineer", location: 12 }))
      .toMatchObject({ status: 400, body: { error: "Location must be a string or null" } });
    expect(await callApplication(updateApplication, { location: { city: "Toronto" } }, "a-1"))
      .toMatchObject({ status: 400, body: { error: "Location must be a string or null" } });
    expect(mockSupabase.from).not.toHaveBeenCalled();
    expect(database.applications).toEqual([]);
  });
});

describe("application notes", () => {
  it.each([null, "", " \n "])("preserves multiline notes and clears them with %j", async (cleared) => {
    const notes = "Recruiter call\n\n  Prepare examples";
    const created = await callApplication(createApplication, { company: "Acme", role: "Engineer", notes });
    expect(created).toMatchObject({ status: 201, body: { notes } });
    const id = created.body.id;
    expect((await callApplication(getApplicationById, {}, id)).body.notes).toBe(notes);
    expect((await callApplication(updateApplication, { status: "interview" }, id)).body.notes).toBe(notes);

    const editedNotes = "Follow up\nSend portfolio";
    expect(await callApplication(updateApplication, { notes: editedNotes }, id))
      .toMatchObject({ status: 200, body: { notes: editedNotes } });
    expect((await callApplication(getApplicationById, {}, id)).body.notes).toBe(editedNotes);
    expect(await callApplication(updateApplication, { notes: cleared }, id))
      .toMatchObject({ status: 200, body: { notes: null } });
    expect((await callApplication(getApplicationById, {}, id)).body.notes).toBeNull();
  });

  it("rejects non-string notes without querying the database", async () => {
    expect(await callApplication(createApplication, { company: "Acme", role: "Engineer", notes: false }))
      .toMatchObject({ status: 400, body: { error: "Notes must be a string or null" } });
    expect(await callApplication(updateApplication, { notes: ["Follow up"] }, "a-1"))
      .toMatchObject({ status: 400, body: { error: "Notes must be a string or null" } });
    expect(mockSupabase.from).not.toHaveBeenCalled();
  });
});

describe("application salary range", () => {
  it.each([
    [{ salary_min: 80, salary_max: 120 }, { salary_min: 80, salary_max: 120 }],
    [{ salary_min: 0 }, { salary_min: 0, salary_max: null }],
    [{ salary_max: 120 }, { salary_min: null, salary_max: 120 }],
    [{}, { salary_min: null, salary_max: null }],
    [{ salary_min: 80000, salary_max: 120000 }, { salary_min: 80000, salary_max: 120000 }],
  ])("creates and retrieves salary values as supplied: %j", async (salary, expected) => {
    const created = await callApplication(createApplication, { company: "Acme", role: "Engineer", ...salary });
    expect(created).toMatchObject({ status: 201, body: expected });
    expect(await callApplication(getApplicationById, {}, created.body.id)).toMatchObject({ status: 200, body: expected });
  });

  it.each([
    [{ salary_min: 90, salary_max: 130 }, { salary_min: 90, salary_max: 130 }],
    [{ salary_min: 90 }, { salary_min: 90, salary_max: 120 }],
    [{ salary_max: 100 }, { salary_min: 80, salary_max: 100 }],
    [{ salary_min: null }, { salary_min: null, salary_max: 120 }],
    [{ salary_max: null }, { salary_min: 80, salary_max: null }],
    [{ salary_min: null, salary_max: null }, { salary_min: null, salary_max: null }],
    [{ status: "applied" }, { salary_min: 80, salary_max: 120 }],
  ])("updates only supplied salary fields: %j", async (patch, expected) => {
    database.applications.push({ id: "a-1", user_id: "user-a", salary_min: 80, salary_max: 120 });
    expect(await callApplication(updateApplication, patch, "a-1")).toMatchObject({ status: 200, body: expected });
    expect(await callApplication(getApplicationById, {}, "a-1")).toMatchObject({ status: 200, body: expected });
  });

  it.each([
    { salary_min: 121, salary_max: 120 },
    { salary_min: "80" },
    { salary_max: 1.5 },
    { salary_min: -1 },
    { salary_max: 2_147_483_648 },
  ])("rejects invalid salary input: %j", async (salary) => {
    expect((await callApplication(createApplication, { company: "Acme", role: "Engineer", ...salary })).status).toBe(400);
    expect((await callApplication(updateApplication, salary, "a-1")).status).toBe(400);
    expect(mockSupabase.from).not.toHaveBeenCalled();
  });

  it.each([{ salary_min: 121 }, { salary_max: 79 }])("rejects a partial update that inverts the saved range: %j", async (patch) => {
    const owned = { id: "a-1", user_id: "user-a", salary_min: 80, salary_max: 120 };
    const foreign = { ...owned, id: "a-2", user_id: "user-b" };
    database.applications.push(owned, foreign);
    expect(await callApplication(updateApplication, patch, owned.id)).toMatchObject({
      status: 400, body: { error: "Minimum salary must be less than or equal to maximum salary" },
    });
    expect((await callApplication(updateApplication, patch, foreign.id)).status).toBe(404);
    expect(database.applications).toEqual([
      { id: "a-1", user_id: "user-a", salary_min: 80, salary_max: 120 },
      { id: "a-2", user_id: "user-b", salary_min: 80, salary_max: 120 },
    ]);
  });

  it("allows a partial salary update when the other bound is null", async () => {
    database.applications.push({ id: "a-1", user_id: "user-a", salary_min: null, salary_max: null });
    expect(await callApplication(updateApplication, { salary_max: 120 }, "a-1"))
      .toMatchObject({ status: 200, body: { salary_min: null, salary_max: 120 } });
  });
});
