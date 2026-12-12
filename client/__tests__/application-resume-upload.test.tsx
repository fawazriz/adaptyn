import "@testing-library/jest-dom"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import ApplicationsPage from "../src/app/dashboard/applications/page"

jest.mock("next/navigation", () => ({ usePathname: () => "/dashboard/applications" }))

const fetchMock = jest.fn()
const originalFetch = globalThis.fetch
const file = new File(["%PDF-1.7\n"], "Submitted resume.pdf", { type: "application/pdf" })
const created = {
  id: "created", company: "Acme", role: "Engineer", status: "applied",
  resume_version_id: "created", resume_attachment: { id: "created", filename: file.name, size: file.size },
}

beforeEach(() => {
  globalThis.fetch = fetchMock
  fetchMock.mockReset()
  fetchMock.mockImplementation(async (url: string) => ({
    ok: true,
    json: async () => {
      if (url.endsWith("/profiles")) return { full_name: "Test User" }
      if (url.endsWith("/resume?mode=metadata")) {
        return { attachment: created.resume_attachment, resume_version_id: created.resume_version_id }
      }
      return []
    },
  }))
})

afterAll(() => {
  globalThis.fetch = originalFetch
})

async function openAddForm() {
  render(<ApplicationsPage />)
  await screen.findByRole("region", { name: "Application board" })
  fireEvent.click(screen.getByRole("button", { name: "Add application" }))
  const form = within(screen.getByRole("dialog", { name: "Add application" }))
  fireEvent.click(form.getByRole("button", { name: "Already Applied" }))
  fireEvent.change(form.getByLabelText(/Company/), { target: { value: "Acme" } })
  fireEvent.change(form.getByLabelText(/Job title/), { target: { value: "Engineer" } })
  fireEvent.change(form.getByLabelText(/Date applied/i), { target: { value: "2026-12-05" } })
  return { form, picker: form.getByLabelText("Attach Resume (Optional)"), submit: form.getByRole("button", { name: "Add Application" }) }
}

it("replaces the selected file, uploads only on submit, and shows success with a private download entry", async () => {
  const { form, picker } = await openAddForm()
  fireEvent.change(picker, { target: { files: [new File(["%PDF-1.7\n"], "Older.pdf", { type: "application/pdf" })] } })
  expect(form.getByText("Older.pdf · 1 KB")).toBeVisible()
  fireEvent.change(picker, { target: { files: [file] } })
  expect(form.queryByText(/Older.pdf/)).toBeNull()
  expect(form.getByText(`${file.name} · 1 KB`)).toBeVisible()
  fireEvent.change(form.getByLabelText("Notes"), { target: { value: "Hiring fair" } })
  fireEvent.change(form.getByLabelText("Application source"), { target: { value: "linkedin" } })
  fireEvent.click(form.getByRole("button", { name: "Planning to Apply" }))
  expect(form.queryByLabelText(/Date applied/i)).toBeNull()
  expect(form.queryByLabelText("Attach Resume (Optional)")).toBeNull()
  const description = "Build the platform.\n\n  Maintain its APIs."
  fireEvent.change(form.getByLabelText("Job Description"), { target: { value: description } })
  fireEvent.click(form.getByRole("button", { name: "Already Applied" }))
  expect(form.getByLabelText("Job Description")).not.toBeVisible()
  fireEvent.click(form.getByText("Job Description", { selector: "summary" }))
  expect(form.getByLabelText("Job Description")).toBeVisible()
  expect(form.getByLabelText("Job Description")).toHaveValue(description)
  expect(form.getByLabelText(/Company/)).toHaveValue("Acme")
  expect(form.getByLabelText("Notes")).toHaveValue("Hiring fair")
  expect(form.getByLabelText("Application source")).toHaveValue("linkedin")
  expect(form.getByLabelText(/Date applied/i)).toHaveValue("2026-12-05")
  expect(form.getByText(`${file.name} · 1 KB`)).toBeVisible()
  const submit = form.getByRole("button", { name: "Add Application" })
  const isPost = ([, init]: unknown[]) => (init as RequestInit | undefined)?.method === "POST"
  expect(fetchMock.mock.calls.filter(isPost)).toHaveLength(0)

  let complete!: (response: { ok: boolean; json: () => Promise<typeof created> }) => void
  fetchMock.mockReturnValueOnce(new Promise((resolve) => { complete = resolve }))
  fireEvent.click(submit)
  expect(form.getByRole("status")).toHaveTextContent("Uploading resume")
  expect(submit).toBeDisabled()
  fireEvent.click(submit)
  expect(fetchMock.mock.calls.filter(isPost)).toHaveLength(1)
  const request = fetchMock.mock.lastCall?.[1]
  expect(request.credentials).toBe("include")
  expect(request.body.get("resume")).toBe(file)
  expect(JSON.parse(request.body.get("application"))).toMatchObject({
    company: "Acme", role: "Engineer", status: "applied", applied_date: "2026-12-05", source: "linkedin",
    job_description: description,
  })
  expect(request.body.get("requestId")).toEqual(expect.any(String))

  complete({ ok: true, json: async () => created })
  expect(await screen.findByText(`Application added with ${file.name}.`)).toBeVisible()
  fireEvent.click(screen.getByRole("button", { name: "Engineer Acme" }))
  expect(await screen.findByRole("link", { name: "View Resume" }))
    .toHaveAttribute("href", "/api/applications/created/resume?mode=view")
})

it("shows validation errors and creates without a resume after the user removes the selection", async () => {
  const { form, picker, submit } = await openAddForm()
  fireEvent.change(picker, { target: { files: [new File(["text"], "resume.txt", { type: "text/plain" })] } })
  expect(form.getByRole("alert")).toHaveTextContent("Choose a PDF resume")
  expect(submit).toBeDisabled()

  fireEvent.change(picker, { target: { files: [new File([new Uint8Array(5 * 1024 * 1024 + 1)], "resume.pdf")] } })
  expect(form.getByRole("alert")).toHaveTextContent("no larger than 5 MB")
  fireEvent.change(picker, { target: { files: [file] } })
  fireEvent.click(form.getByRole("button", { name: "Remove selection" }))
  fetchMock.mockResolvedValueOnce({
    ok: true, json: async () => ({ ...created, resume_version_id: null, resume_attachment: undefined }),
  })
  fireEvent.click(submit)
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(fetchMock.mock.lastCall?.[1]).toMatchObject({ headers: { "Content-Type": "application/json" } })
  expect(JSON.parse(fetchMock.mock.lastCall?.[1].body)).toMatchObject({ status: "applied", applied_date: "2026-12-05" })
  expect(screen.queryByText(/Application added with/)).toBeNull()
})

it("requires a valid date in Already Applied and omits the hidden date and PDF when saving a plan", async () => {
  const { form, picker, submit } = await openAddForm()
  fireEvent.change(picker, { target: { files: [file] } })
  const date = form.getByLabelText(/Date applied/i)
  fireEvent.change(date, { target: { value: "" } })
  expect(form.getByRole("alert")).toHaveTextContent("Enter a valid application date.")
  expect(submit).toBeDisabled()
  fireEvent.change(date, { target: { value: "2026-02-30" } })
  expect(submit).toBeDisabled()
  expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false)

  fireEvent.click(form.getByRole("button", { name: "Planning to Apply" }))
  fetchMock.mockResolvedValueOnce({
    ok: true, json: async () => ({ ...created, status: "saved", resume_version_id: null, resume_attachment: undefined }),
  })
  fireEvent.click(form.getByRole("button", { name: "Save Application" }))
  expect(await screen.findByText("Application saved.")).toBeVisible()
  expect(fetchMock.mock.lastCall?.[1].headers).toEqual({ "Content-Type": "application/json" })
  expect(JSON.parse(fetchMock.mock.lastCall?.[1].body)).toMatchObject({ status: "saved", applied_date: null })
  const saved = screen.getByRole("region", { name: "Saved" })
  expect(within(saved).getByRole("button", { name: "Engineer Acme" })).toBeVisible()
})

it("prefills the applied date from the local calendar near a UTC day boundary", async () => {
  jest.useFakeTimers({ now: new Date("2027-01-02T01:00:00Z") })
  try {
    render(<ApplicationsPage />)
    await screen.findByRole("region", { name: "Application board" })
    const applied = within(screen.getByRole("region", { name: "Applied" }))
    fireEvent.click(applied.getByRole("button", { name: "Add application from Applied" }))
    const form = within(screen.getByRole("dialog", { name: "Add application" }))
    expect(form.getByRole("button", { name: "Planning to Apply" })).toHaveAttribute("aria-pressed", "true")
    fireEvent.click(form.getByRole("button", { name: "Already Applied" }))
    const now = new Date()
    const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
    expect(form.getByLabelText(/Date applied/i)).toHaveValue(localDate)
  } finally {
    jest.useRealTimers()
  }
})

it("retains the selection and submission ID after a failed upload", async () => {
  const { form, picker, submit } = await openAddForm()
  fireEvent.change(picker, { target: { files: [file] } })
  fetchMock.mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({ error: "Couldn’t upload the PDF. Try again." }) })
  fireEvent.click(submit)
  expect(await form.findByRole("alert")).toHaveTextContent("Couldn’t upload the PDF")
  expect(form.getByText(`${file.name} · 1 KB`)).toBeVisible()
  expect(screen.queryByText(/Application added with/)).toBeNull()
  const requestId = fetchMock.mock.lastCall?.[1].body.get("requestId")

  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => created })
  fireEvent.click(submit)
  expect(await screen.findByText(`Application added with ${file.name}.`)).toBeVisible()
  expect(fetchMock.mock.lastCall?.[1].body.get("requestId")).toBe(requestId)
})
