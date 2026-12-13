import type { Profile } from "@/components/dashboard/types"

export type CareerSection = "education" | "experiences" | "projects" | "skills" | "certifications"
export type CareerValues = Record<string, string | boolean | null>
export type CareerRecord = CareerValues & { id: string }
export type CareerPersonal = CareerValues & Pick<Profile, "full_name" | "email">
export type ReferenceResume = { id: string; name: string }
export type CareerProfile = Record<CareerSection, CareerRecord[]> & {
  personal: CareerPersonal
  reference_resume: ReferenceResume | null
}

async function request<T>(path = "", method = "GET", body?: CareerValues, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/career-profile${path}`, {
    method,
    credentials: "include",
    cache: "no-store",
    signal,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) {
    const result = await response.json().catch(() => null)
    throw new Error(typeof result?.error === "string" ? result.error : "Couldn’t save or load career profile data. Try again.")
  }
  return response.status === 204 ? undefined as T : response.json()
}

export const fetchCareerProfile = (signal?: AbortSignal) => request<CareerProfile>("", "GET", undefined, signal)
export const saveCareerPersonal = (fields: CareerValues) => request<CareerPersonal>("/personal", "PUT", fields)
export const saveCareerRecord = (section: CareerSection, fields: CareerValues, id?: string) =>
  request<CareerRecord>(id ? `/${section}/${id}` : `/${section}`, id ? "PUT" : "POST", fields)
export const deleteCareerRecord = (section: CareerSection, id: string) => request<void>(`/${section}/${id}`, "DELETE")
export const saveCareerReference = (resumeId: string | null) =>
  request<{ reference_resume: ReferenceResume | null }>("/reference-resume", "PUT", { resume_id: resumeId })
