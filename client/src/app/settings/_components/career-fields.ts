import type { CareerSection } from "@/lib/career-profile"

export type CareerField = {
  name: string
  label: string
  type?: "date" | "checkbox" | "textarea" | "url" | "email" | "tel" | "credential-type"
  required?: boolean
  ongoingField?: string
}

export const credentialTypes = { certification: "Certification", award: "Award" } as const

export const personalFields: CareerField[] = [
  { name: "full_name", label: "Full name" },
  { name: "professional_headline", label: "Professional headline" },
  { name: "contact_email", label: "Email", type: "email" },
  { name: "phone_number", label: "Phone number", type: "tel" },
  { name: "location", label: "Location" },
  { name: "linkedin_url", label: "LinkedIn URL", type: "url" },
  { name: "github_url", label: "GitHub URL", type: "url" },
  { name: "portfolio_url", label: "Portfolio URL", type: "url" },
  { name: "professional_summary", label: "Professional summary", type: "textarea" },
]

const startDate: CareerField = { name: "start_date", label: "Start date", type: "date" }
const endDate: CareerField = { name: "end_date", label: "End date", type: "date", ongoingField: "currently_working" }
const technologies: CareerField = { name: "technologies_used", label: "Technologies used", type: "textarea" }
const achievements: CareerField = { name: "achievements", label: "Achievements", type: "textarea" }

export type RecordSection = {
  key: CareerSection
  label: string
  singular: string
  empty: string
  title: string
  subtitle: string[]
  fields: CareerField[]
}

export const recordSections: RecordSection[] = [
  {
    key: "education", label: "Education", singular: "education record", empty: "No education added.",
    title: "institution", subtitle: ["degree", "field_of_study"],
    fields: [
      { name: "institution", label: "Institution", required: true },
      { name: "degree", label: "Degree" },
      { name: "field_of_study", label: "Field of study" },
      startDate,
      { name: "graduation_date", label: "Graduation date", type: "date", ongoingField: "currently_enrolled" },
      { name: "currently_enrolled", label: "Currently enrolled", type: "checkbox" },
      { name: "gpa", label: "GPA (optional)" },
      { name: "relevant_coursework", label: "Relevant coursework", type: "textarea" },
      { name: "additional_details", label: "Additional details", type: "textarea" },
    ],
  },
  {
    key: "experiences", label: "Work Experience", singular: "work experience", empty: "No work experience added.",
    title: "job_title", subtitle: ["company", "employment_type"],
    fields: [
      { name: "company", label: "Company or organization", required: true },
      { name: "job_title", label: "Job title", required: true },
      { name: "employment_type", label: "Employment type" },
      { name: "location", label: "Location" },
      startDate,
      endDate,
      { name: "currently_working", label: "Currently working", type: "checkbox" },
      { name: "description", label: "Description", type: "textarea" },
      { name: "responsibilities", label: "Responsibilities", type: "textarea" },
      achievements,
      technologies,
    ],
  },
  {
    key: "projects", label: "Projects", singular: "project", empty: "No projects added.",
    title: "name", subtitle: ["role"],
    fields: [
      { name: "name", label: "Project name", required: true },
      { name: "role", label: "Role" },
      startDate,
      endDate,
      { name: "currently_working", label: "Currently working on project", type: "checkbox" },
      { name: "description", label: "Project description", type: "textarea" },
      technologies,
      { name: "contributions", label: "Contributions", type: "textarea" },
      achievements,
      { name: "repository_url", label: "Repository URL", type: "url" },
      { name: "live_url", label: "Live project URL", type: "url" },
    ],
  },
  {
    key: "skills", label: "Skills", singular: "skill", empty: "No skills added.",
    title: "name", subtitle: ["category", "proficiency"],
    fields: [
      { name: "name", label: "Skill name", required: true },
      { name: "category", label: "Skill category", required: true },
      { name: "proficiency", label: "Proficiency (optional)" },
    ],
  },
  {
    key: "certifications", label: "Certifications and Awards", singular: "certification or award",
    empty: "No certifications or awards added.", title: "name", subtitle: ["issuing_organization"],
    fields: [
      { name: "name", label: "Name", required: true },
      { name: "issuing_organization", label: "Issuing organization" },
      { name: "type", label: "Type", type: "credential-type", required: true },
      { name: "issue_date", label: "Issue date", type: "date" },
      { name: "expiration_date", label: "Expiration date (optional)", type: "date" },
      { name: "credential_url", label: "Credential URL", type: "url" },
      { name: "description", label: "Description", type: "textarea" },
    ],
  },
]
