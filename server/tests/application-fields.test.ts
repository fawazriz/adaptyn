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
