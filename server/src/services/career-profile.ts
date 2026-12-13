import type { AuthenticatedRequest } from "../middleware/auth";
import { RESUME_ATTACHMENT_FILTER } from "../lib/resume-attachment";
import { CareerProfileError, careerSection, personalFields } from "../lib/career-profile-validation";

type Client = AuthenticatedRequest["supabase"];
type DatabaseError = { code?: string; message: string } | null;

export function checkCareerResult(error: DatabaseError, notFound = "Profile not found") {
  if (!error) return;
  if (error.code === "PT404") throw new CareerProfileError(404, notFound);
  if (error.code === "23503") throw new CareerProfileError(404, notFound);
  if (error.code === "23514" || error.code === "22001") {
    throw new CareerProfileError(400, "Invalid career profile details");
  }
  throw new CareerProfileError(500, "Could not access career profile data");
}

export async function findReferenceResume(supabase: Client, userId: string, resumeId: string) {
  const result = await supabase.from("resumes").select("id,name")
    .eq("id", resumeId).eq("user_id", userId).not("content", "cs", RESUME_ATTACHMENT_FILTER).maybeSingle();
  checkCareerResult(result.error, "Resume not found");
  return result.data ? { id: result.data.id, name: result.data.name } : null;
}

async function listRecords(supabase: Client, userId: string, section: string) {
  const { table } = careerSection(section);
  const rows = [];
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from(table).select("*").eq("user_id", userId)
      .order("created_at").order("id").range(offset, offset + pageSize - 1);
    checkCareerResult(error);
    if (!data?.length) return rows;
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}

// Assemble career context without copying editable resumes or existing account identity.
export async function getCareerProfile(supabase: Client, userId: string) {
  const [account, career, education, experiences, projects, skills, certifications] = await Promise.all([
    supabase.from("profiles").select("full_name,email").eq("id", userId).maybeSingle(),
    supabase.from("career_profiles").select("*").eq("user_id", userId).maybeSingle(),
    listRecords(supabase, userId, "education"),
    listRecords(supabase, userId, "experiences"),
    listRecords(supabase, userId, "projects"),
    listRecords(supabase, userId, "skills"),
    listRecords(supabase, userId, "certifications"),
  ]);
  checkCareerResult(account.error);
  checkCareerResult(career.error);
  if (!account.data) throw new CareerProfileError(404, "Profile not found");
  const personal = {
    ...Object.fromEntries(Object.keys(personalFields).map((key) => [key, career.data?.[key] ?? null])),
    full_name: account.data.full_name,
    email: account.data.email,
  };
  const reference_resume = career.data?.reference_resume_id
    ? await findReferenceResume(supabase, userId, career.data.reference_resume_id)
    : null;
  return { personal, reference_resume, education, experiences, projects, skills, certifications };
}
