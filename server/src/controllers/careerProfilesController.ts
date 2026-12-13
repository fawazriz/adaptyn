import type { RequestHandler } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";
import {
  CareerProfileError, careerId, careerSection, validatePersonal, validateRecord, validateReference,
} from "../lib/career-profile-validation";
import { checkCareerResult, findReferenceResume, getCareerProfile } from "../services/career-profile";
import type { Response } from "express";

function careerHandler(handler: (req: AuthenticatedRequest, res: Response) => Promise<unknown>): RequestHandler {
  return async (req, res) => {
    try {
      await handler(req as AuthenticatedRequest, res);
    } catch (error) {
      if (error instanceof CareerProfileError) {
        res.status(error.status).json({ error: error.message });
      } else {
        res.status(500).json({ error: "Could not access career profile data" });
      }
    }
  };
}

export const getMyCareerProfile = careerHandler(async ({ supabase, user }, res) => {
  res.json(await getCareerProfile(supabase, user.id));
});

export const saveCareerPersonal = careerHandler(async ({ supabase, body }, res) => {
  const { full_name, fields } = validatePersonal(body);
  const result = await supabase.rpc("save_career_personal", { p_full_name: full_name, p_fields: fields });
  checkCareerResult(result.error);
  res.json(result.data);
});

export const saveCareerReference = careerHandler(async ({ supabase, user, body }, res) => {
  const resumeId = validateReference(body);
  const resume = resumeId ? await findReferenceResume(supabase, user.id, resumeId) : null;
  if (resumeId && !resume) throw new CareerProfileError(404, "Resume not found");

  const result = await supabase.from("career_profiles")
    .upsert({ user_id: user.id, reference_resume_id: resumeId }, { onConflict: "user_id" });
  checkCareerResult(result.error, resumeId ? "Resume not found" : "Profile not found");
  res.json({ reference_resume: resume });
});

export const createCareerRecord = careerHandler(async ({ supabase, user, params, body }, res) => {
  const section = careerSection(String(params.section));
  const values = validateRecord(body, section);
  const result = await supabase.from(section.table).insert({ ...values, user_id: user.id }).select("*").single();
  checkCareerResult(result.error);
  res.status(201).json(result.data);
});

export const updateCareerRecord = careerHandler(async ({ supabase, user, params, body }, res) => {
  const section = careerSection(String(params.section));
  const recordId = careerId(params.id, "record ID");
  const values = validateRecord(body, section);
  const result = await supabase.from(section.table).update(values)
    .eq("id", recordId).eq("user_id", user.id).select("*").maybeSingle();
  checkCareerResult(result.error);
  if (!result.data) throw new CareerProfileError(404, "Career profile record not found");
  res.json(result.data);
});

export const deleteCareerRecord = careerHandler(async ({ supabase, user, params }, res) => {
  const { table } = careerSection(String(params.section));
  const recordId = careerId(params.id, "record ID");
  const result = await supabase.from(table).delete()
    .eq("id", recordId).eq("user_id", user.id).select("id").maybeSingle();
  checkCareerResult(result.error);
  if (!result.data) throw new CareerProfileError(404, "Career profile record not found");
  res.status(204).end();
});
