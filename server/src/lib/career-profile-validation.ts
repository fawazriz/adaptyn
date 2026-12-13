type FieldKind = "text" | "long" | "phone" | "gpa" | "email" | "url" | "date" | "boolean" | "credential-type";
type Fields = Record<string, FieldKind>;

export class CareerProfileError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const personalFields = {
  full_name: "text",
  professional_headline: "text",
  contact_email: "email",
  phone_number: "phone",
  location: "text",
  linkedin_url: "url",
  github_url: "url",
  portfolio_url: "url",
  professional_summary: "long",
} satisfies Fields;

type Section = {
  table: string;
  fields: Fields;
  required: string[];
  dates?: { start: string; end: string; ongoing?: string };
};

const sections = new Map<string, Section>([
  ["education", {
    table: "profile_education",
    fields: {
      institution: "text", degree: "text", field_of_study: "text", start_date: "date",
      graduation_date: "date", currently_enrolled: "boolean", gpa: "gpa",
      relevant_coursework: "long", additional_details: "long",
    },
    required: ["institution"],
    dates: { start: "start_date", end: "graduation_date", ongoing: "currently_enrolled" },
  }],
  ["experiences", {
    table: "profile_experiences",
    fields: {
      company: "text", job_title: "text", employment_type: "text", location: "text",
      start_date: "date", end_date: "date", currently_working: "boolean", description: "long",
      responsibilities: "long", achievements: "long", technologies_used: "long",
    },
    required: ["company", "job_title"],
    dates: { start: "start_date", end: "end_date", ongoing: "currently_working" },
  }],
  ["projects", {
    table: "profile_projects",
    fields: {
      name: "text", description: "long", role: "text", start_date: "date", end_date: "date",
      currently_working: "boolean", technologies_used: "long", contributions: "long",
      achievements: "long", repository_url: "url", live_url: "url",
    },
    required: ["name"],
    dates: { start: "start_date", end: "end_date", ongoing: "currently_working" },
  }],
  ["skills", {
    table: "profile_skills",
    fields: { name: "text", category: "text", proficiency: "text" },
    required: ["name", "category"],
  }],
  ["certifications", {
    table: "profile_certifications",
    fields: {
      name: "text", issuing_organization: "text", type: "credential-type", issue_date: "date",
      expiration_date: "date", credential_url: "url", description: "long",
    },
    required: ["name", "type"],
    dates: { start: "issue_date", end: "expiration_date" },
  }],
]);

export function careerSection(name: string) {
  const section = sections.get(name);
  if (!section) throw new CareerProfileError(404, "Career profile section not found");
  return section;
}

export function careerId(value: unknown, label: string) {
  if (typeof value !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) {
    throw new CareerProfileError(400, `Invalid ${label}`);
  }
  return value.toLowerCase();
}

function bodyFields(body: unknown, fields: Fields): Record<string, unknown> {
  if (typeof body !== "object" || !body || Array.isArray(body)) {
    throw new CareerProfileError(400, "Expected a JSON object");
  }
  if (Object.keys(body).some((key) => !Object.prototype.hasOwnProperty.call(fields, key))) {
    throw new CareerProfileError(400, "Unexpected career profile field");
  }
  return body as Record<string, unknown>;
}

const limits = { text: 200, long: 12000, phone: 60, gpa: 40, email: 254, url: 2048, date: 10, "credential-type": 20 };

function validDate(value: string) {
  const epoch = Date.parse(value);
  return /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) && !value.startsWith("0000")
    && Number.isFinite(epoch) && new Date(epoch).toISOString().slice(0, 10) === value;
}

function validUrl(value: string) {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

function fieldValue(key: string, kind: FieldKind, raw: unknown) {
  const label = key.replace(/_/g, " ");
  if (kind === "boolean") {
    if (raw === undefined) return false;
    if (typeof raw === "boolean") return raw;
    throw new CareerProfileError(400, `${label} must be true or false`);
  }
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") throw new CareerProfileError(400, `${label} must be text`);
  const value = raw.trim();
  if (!value) return null;
  if (value.includes("\0") || [...value].length > limits[kind]) {
    throw new CareerProfileError(400, `${label} must be valid text up to ${limits[kind]} characters`);
  }
  if (kind === "date" && !validDate(value)) throw new CareerProfileError(400, `Invalid ${label}`);
  if (kind === "url" && !validUrl(value)) throw new CareerProfileError(400, `${label} must be an HTTP or HTTPS URL`);
  if (kind === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) {
    throw new CareerProfileError(400, "Enter a valid contact email");
  }
  if (kind === "credential-type" && value !== "certification" && value !== "award") {
    throw new CareerProfileError(400, "Type must be certification or award");
  }
  return value;
}

function validateFields(body: unknown, fields: Fields) {
  const values = bodyFields(body, fields);
  return Object.fromEntries(Object.entries(fields).map(([key, kind]) => [key, fieldValue(key, kind, values[key])]));
}

export function validatePersonal(body: unknown) {
  const { full_name, ...fields } = validateFields(body, personalFields);
  return { full_name, fields };
}

export function validateRecord(body: unknown, section: Section) {
  const values = validateFields(body, section.fields);
  for (const key of section.required) {
    if (!values[key]) throw new CareerProfileError(400, `${key.replace(/_/g, " ")} is required`);
  }
  if (section.dates) {
    const { start, end, ongoing } = section.dates;
    const startDate = values[start];
    const endDate = values[end];
    if (ongoing && values[ongoing] && endDate) {
      throw new CareerProfileError(400, `Clear the ${end.replace(/_/g, " ")} for an ongoing record`);
    }
    if (typeof startDate === "string" && typeof endDate === "string" && endDate < startDate) {
      throw new CareerProfileError(400, `${end.replace(/_/g, " ")} cannot be before ${start.replace(/_/g, " ")}`);
    }
  }
  return values;
}

export function validateReference(body: unknown) {
  const { resume_id } = bodyFields(body, { resume_id: "text" });
  return resume_id === null ? null : careerId(resume_id, "resume ID");
}
