export type ApplicationStatus =
  | "saved"
  | "applied"
  | "phone_screen"
  | "interview"
  | "offer"
  | "rejected";

export type WorkType = "in_person" | "hybrid" | "remote"

export interface Application {
  id: string
  company: string
  referenceNumber?: string
  role: string
  location?: string
  workType?: WorkType
  salaryMin?: number
  salaryMax?: number
  url: string
  jobDescription?: string
  dateApplied: string
  status: ApplicationStatus
  lastActivity: string
  createdAt?: string
  updatedAt?: string
  statusTag?: string
  note?: string
}

export interface Profile {
  id?: string
  full_name: string | null
  email: string
}
