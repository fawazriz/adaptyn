import "@testing-library/jest-dom"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import DashboardPage from "../src/app/dashboard/page"
import ApplicationsPage from "../src/app/dashboard/applications/page"

jest.mock("next/navigation", () => ({ usePathname: () => window.location.pathname }))

const fetchMock = jest.fn()
const originalFetch = globalThis.fetch

beforeEach(() => {
  globalThis.fetch = fetchMock
  window.history.replaceState(null, "", "/dashboard")
})

afterAll(() => {
  globalThis.fetch = originalFetch
})

const createRecord = (id: string, company: string, status: string, created_at: string) => ({
  id,
  company,
  status,
  role: "Software Engineer",
  created_at,
  applied_date: null,
})

function respond(applications: object[]) {
  fetchMock.mockImplementation((url) => Promise.resolve({
    ok: true,
    json: async () => String(url).endsWith("/profiles")
      ? { full_name: "Test User", email: "test@example.com" }
      : applications,
  }))
}

it("summarizes API records, opens the existing application form, and links to the Applications page", async () => {
  respond([
    createRecord("older", "Acme", "phone_screen", "2026-10-01T00:00:00Z"),
    createRecord("newer", "Example Corp", "interview", "2026-10-04T00:00:00Z"),
    createRecord("closed", "Northstar", "rejected", "2026-10-02T00:00:00Z"),
  ])
  render(<DashboardPage />)

  const recent = screen.getByRole("region", { name: "Recent applications" })
  const table = await within(recent).findByRole("table")
  expect(within(table).getAllByRole("rowheader").map((cell) => cell.textContent))
    .toEqual(["Example CorpSoftware Engineer", "NorthstarSoftware Engineer", "AcmeSoftware Engineer"])
  expect(screen.getByText("In progress").nextElementSibling).toHaveTextContent("2")
  expect(screen.getByText("Total applications").nextElementSibling).toHaveTextContent("3")
  expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/api\/applications$/), expect.objectContaining({ credentials: "include" }))
  expect(screen.getByText("Scheduling is unavailable.")).toBeVisible()

  const attention = screen.getByRole("region", { name: "Needs attention" })
  fireEvent.click(within(attention).getByRole("button", { name: /Prepare for interview at Example Corp/ }))
  const dialog = screen.getByRole("dialog", { name: "Edit application" })
  expect(within(dialog).getByLabelText(/Company/)).toHaveValue("Example Corp")
  expect(within(dialog).getByLabelText(/Date applied/)).toHaveValue("")
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))

  expect(within(recent).getByRole("link", { name: /View all applications/ })).toHaveAttribute("href", "/dashboard/applications")
  const navigation = within(screen.getByRole("navigation", { name: "Workspace" }))
  expect(navigation.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page")
  expect(navigation.getByRole("link", { name: "Applications" })).toHaveAttribute("href", "/dashboard/applications")
  const logoutForm = screen.getByRole("button", { name: "Log out" }).closest("form")
  expect(logoutForm).toHaveAttribute("action", "/api/auth/logout")
  expect(logoutForm).toHaveAttribute("method", "post")
})

it("keeps unavailable counts separate from zero and retries a failed request", async () => {
  fetchMock.mockImplementation((url) => Promise.resolve({
    ok: !String(url).endsWith("/applications"),
    json: async () => ({ full_name: "Test User" }),
  }))
  render(<DashboardPage />)

  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t load your applications")
  expect(screen.getByText("Total applications").nextElementSibling).toHaveTextContent("—")
  expect(screen.queryByText("No applications yet.")).toBeNull()

  respond([])
  fireEvent.click(screen.getByRole("button", { name: "Retry" }))
  expect(await screen.findByText("No applications yet.")).toBeVisible()
  expect(screen.getByText("Total applications").nextElementSibling).toHaveTextContent("0")
})

it("updates totals only after the authenticated creation request succeeds", async () => {
  respond([])
  render(<DashboardPage />)
  fireEvent.click(await screen.findByRole("button", { name: "Add your first application" }))
  const dialog = screen.getByRole("dialog", { name: "Add application" })
  expect(within(dialog).getByRole("button", { name: "Planning to Apply" })).toHaveAttribute("aria-pressed", "true")
  expect(within(dialog).queryByLabelText(/Date applied/i)).toBeNull()
  expect(within(dialog).queryByLabelText("Attach Resume (Optional)")).toBeNull()
  fireEvent.change(within(dialog).getByLabelText(/Company/), { target: { value: "Example Corp" } })
  fireEvent.change(within(dialog).getByLabelText(/Job title/), { target: { value: "Software Engineer" } })
  fireEvent.change(within(dialog).getByRole("textbox", { name: "Location" }), { target: { value: "  Toronto, ON  " } })
  const notes = "Contact recruiter\nPrepare portfolio"
  fireEvent.change(within(dialog).getByRole("textbox", { name: "Notes" }), { target: { value: notes } })
  const referenceInput = within(dialog).getByRole("textbox", { name: "Reference Number" })
  expect(referenceInput).toHaveAttribute("type", "text")
  fireEvent.change(referenceInput, { target: { value: "  00012345  " } })
  const workType = within(dialog).getByRole("combobox", { name: "Work type" })
  expect(workType).toHaveValue("")
  expect(within(workType).getByRole("option", { name: "In-person" })).toHaveValue("in_person")
  fireEvent.change(workType, { target: { value: "in_person" } })
  fireEvent.change(within(dialog).getByLabelText("Application source"), { target: { value: "referral" } })
  const minimumSalary = within(dialog).getByRole("spinbutton", { name: "Minimum Salary (k)" })
  const maximumSalary = within(dialog).getByRole("spinbutton", { name: "Maximum Salary (k)" })
  const addApplication = within(dialog).getByRole("button", { name: "Save Application" })
  expect(minimumSalary).toHaveValue(null)
  expect(maximumSalary).toHaveValue(null)
  fireEvent.change(minimumSalary, { target: { value: "80" } })
  fireEvent.change(maximumSalary, { target: { value: "70" } })
  expect(within(dialog).getByRole("alert")).toHaveTextContent("Minimum salary must be less than or equal to maximum salary")
  expect(addApplication).toBeDisabled()
  fireEvent.change(maximumSalary, { target: { value: "120" } })
  expect(addApplication).toBeEnabled()
  const description = within(dialog).getByLabelText("Job Description")
  fireEvent.change(description, { target: { value: "x".repeat(10_001) } })
  expect(within(dialog).getByRole("alert")).toHaveTextContent("Job description must be 10,000 characters or fewer.")
  expect(addApplication).toBeDisabled()
  const jobDescription = "Responsibilities\n\n  Build APIs."
  fireEvent.change(description, { target: { value: jobDescription } })
  expect(addApplication).toBeEnabled()

  fetchMock.mockResolvedValueOnce({ ok: false })
  fireEvent.click(addApplication)
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("Couldn’t add this application")
  expect(screen.getByText("Total applications").nextElementSibling).toHaveTextContent("0")

  fetchMock.mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      ...createRecord("created", "Example Corp", "saved", "2026-10-05T00:00:00Z"),
      reference_number: "00012345",
      work_type: "in_person",
      location: "Toronto, ON",
      notes,
      salary_min: 80,
      salary_max: 120,
      job_description: jobDescription,
    }),
  })
  fireEvent.click(addApplication)
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(screen.getByText("Total applications").nextElementSibling).toHaveTextContent("1")
  expect(screen.getByRole("rowheader", { name: /Example Corp/ })).toBeInTheDocument()
  expect(fetchMock).toHaveBeenLastCalledWith(expect.stringMatching(/\/api\/applications$/), expect.objectContaining({
    credentials: "include",
    method: "POST",
    body: expect.stringContaining('"reference_number":"00012345"'),
  }))
  expect(JSON.parse(fetchMock.mock.lastCall?.[1].body)).toMatchObject({
    work_type: "in_person", location: "Toronto, ON", notes, salary_min: 80, salary_max: 120,
    status: "saved", applied_date: null, source: "referral", job_description: jobDescription,
  })
  expect(screen.getByText("Application saved.")).toBeVisible()
})

it("shows job descriptions as plain text and supports editing and clearing them", async () => {
  const original = "Responsibilities\n\n  <em>Literal description</em>\n" + "x".repeat(650)
  const record = {
    ...createRecord("first", "Acme", "saved", "2026-11-04T00:00:00Z"),
    notes: "Keep these notes",
    job_description: original,
  }
  respond([record])
  render(<ApplicationsPage />)
  const card = await screen.findByRole("button", { name: "Software Engineer Acme" })
  fireEvent.click(card)
  const details = within(screen.getByRole("dialog", { name: "Acme" }))
  const summary = details.getByText("Read job description")
  expect(summary.parentElement).not.toHaveAttribute("open")
  fireEvent.click(summary)
  expect(summary.parentElement).toHaveAttribute("open")
  const paragraph = details.getByText(/Responsibilities/)
  expect(paragraph.textContent).toBe(original)
  expect(paragraph).toHaveClass("whitespace-pre-wrap")
  expect(paragraph.querySelector("em")).toBeNull()
  fireEvent.click(details.getByRole("button", { name: "Close" }))

  fireEvent.click(screen.getByRole("button", { name: "List" }))
  const editButton = screen.getByRole("button", { name: "Edit Software Engineer at Acme" })
  fireEvent.click(editButton)
  let edit = within(screen.getByRole("dialog", { name: "Edit application" }))
  const revised = "New requirements\n\n  TypeScript"
  expect(edit.getByLabelText("Job Description")).toHaveValue(original)
  fireEvent.change(edit.getByLabelText("Job Description"), { target: { value: revised } })
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ...record, job_description: revised }) })
  fireEvent.click(edit.getByRole("button", { name: "Save changes" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(JSON.parse(fetchMock.mock.lastCall?.[1].body)).toMatchObject({ job_description: revised, notes: record.notes })

  fireEvent.click(editButton)
  edit = within(screen.getByRole("dialog", { name: "Edit application" }))
  expect(edit.getByLabelText("Job Description")).toHaveValue(revised)
  fireEvent.change(edit.getByLabelText("Job Description"), { target: { value: "" } })
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ...record, job_description: null }) })
  fireEvent.click(edit.getByRole("button", { name: "Save changes" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(JSON.parse(fetchMock.mock.lastCall?.[1].body)).toMatchObject({ job_description: null })

  fireEvent.click(screen.getByRole("button", { name: "Kanban" }))
  fireEvent.click(screen.getByRole("button", { name: "Software Engineer Acme" }))
  expect(within(screen.getByRole("dialog", { name: "Acme" })).getByText("No job description saved.")).toBeVisible()
})

it.each([
  { before: [80, 120], after: [90, 130], patch: { salary_min: 90, salary_max: 130 }, label: "$90k–$130k" },
  { before: [80, 120], after: [0, null], patch: { salary_min: 0, salary_max: null }, label: "From $0k" },
  { before: [80, 120], after: [null, 120], patch: { salary_min: null }, label: "Up to $120k" },
  { before: [80, 120], after: [null, null], patch: { salary_min: null, salary_max: null }, label: null },
  { before: [null, null], after: [80, null], patch: { salary_min: 80 }, label: "From $80k" },
  { before: [95, null], after: [95, null], patch: {}, label: "From $95k" },
])("prepopulates the salary and sends only changed bounds: $patch", async ({ before, after, patch, label }) => {
  const application = {
    ...createRecord("first", "Acme", "saved", "2026-11-04T00:00:00Z"),
    salary_min: before[0],
    salary_max: before[1],
  }
  respond([application])
  render(<ApplicationsPage />)

  await screen.findByRole("region", { name: "Application board" })
  fireEvent.click(screen.getByRole("button", { name: "List" }))
  fireEvent.click(screen.getByRole("button", { name: /Edit Software Engineer at Acme/ }))
  const dialog = screen.getByRole("dialog", { name: "Edit application" })
  const minimumSalary = within(dialog).getByRole("spinbutton", { name: "Minimum Salary (k)" })
  const maximumSalary = within(dialog).getByRole("spinbutton", { name: "Maximum Salary (k)" })
  expect(minimumSalary).toHaveValue(before[0])
  expect(maximumSalary).toHaveValue(before[1])
  fireEvent.change(minimumSalary, { target: { value: after[0]?.toString() ?? "" } })
  fireEvent.change(maximumSalary, { target: { value: after[1]?.toString() ?? "" } })

  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({
    ...application, salary_min: after[0], salary_max: after[1],
  }) })
  fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  const payload = JSON.parse(fetchMock.mock.lastCall?.[1].body)
  expect(payload.salary_min).toBe(patch.salary_min)
  expect(payload.salary_max).toBe(patch.salary_max)

  fireEvent.click(screen.getByRole("button", { name: "Kanban" }))
  fireEvent.click(screen.getByRole("button", { name: "Software Engineer Acme" }))
  const details = within(screen.getByRole("dialog", { name: "Acme" }))
  if (label) {
    expect(details.getByText("Salary")).toBeVisible()
    expect(details.getByText(label)).toBeVisible()
  } else {
    expect(details.queryByText("Salary")).toBeNull()
  }
})

it.each([
  { input: "Follow up\nSend portfolio", expected: "Follow up\nSend portfolio" },
  { input: "", expected: null },
])("prepopulates notes and saves $expected", async ({ input, expected }) => {
  const application = {
    ...createRecord("first", "Acme", "saved", "2026-11-04T00:00:00Z"),
    notes: "Recruiter call\nPrepare examples",
  }
  respond([application])
  render(<ApplicationsPage />)

  await screen.findByRole("region", { name: "Application board" })
  fireEvent.click(screen.getByRole("button", { name: "List" }))
  fireEvent.click(screen.getByRole("button", { name: /Edit Software Engineer at Acme/ }))
  const dialog = screen.getByRole("dialog", { name: "Edit application" })
  const notesInput = within(dialog).getByRole("textbox", { name: "Notes" })
  expect(notesInput.tagName).toBe("TEXTAREA")
  expect(notesInput).toHaveValue(application.notes)
  fireEvent.change(notesInput, { target: { value: input } })

  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ...application, notes: expected }) })
  fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(JSON.parse(fetchMock.mock.lastCall?.[1].body)).toMatchObject({ notes: expected })

  fireEvent.click(screen.getByRole("button", { name: "Kanban" }))
  fireEvent.click(screen.getByRole("button", { name: "Software Engineer Acme" }))
  const details = within(screen.getByRole("dialog", { name: "Acme" }))
  if (expected) {
    const savedNotes = details.getByText(/Follow up/)
    expect(savedNotes.textContent).toBe(expected)
    expect(savedNotes).toHaveClass("whitespace-pre-wrap")
  } else {
    expect(details.queryByText("Notes")).toBeNull()
  }
})

it.each([
  { savedType: "in_person", selection: "hybrid", workType: "hybrid", label: "Hybrid" },
  { savedType: "remote", selection: "", workType: null, label: null },
  { savedType: null, selection: "in_person", workType: "in_person", label: "In-person" },
])("loads work type $savedType and saves $workType", async ({ savedType, selection, workType, label }) => {
  const application = {
    ...createRecord("first", "Acme", "saved", "2026-11-04T00:00:00Z"),
    work_type: savedType,
  }
  respond([application])
  window.history.replaceState(null, "", "/dashboard/applications")
  render(<ApplicationsPage />)

  await screen.findByRole("region", { name: "Application board" })
  fireEvent.click(screen.getByRole("button", { name: "List" }))
  fireEvent.click(screen.getByRole("button", { name: /Edit Software Engineer at Acme/ }))
  const dialog = screen.getByRole("dialog", { name: "Edit application" })
  const workTypeInput = within(dialog).getByRole("combobox", { name: "Work type" })
  expect(workTypeInput).toHaveValue(savedType ?? "")
  fireEvent.change(workTypeInput, { target: { value: selection } })

  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ...application, work_type: workType }) })
  fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(fetchMock).toHaveBeenLastCalledWith("/api/applications/first", expect.objectContaining({ method: "PUT" }))
  expect(JSON.parse(fetchMock.mock.lastCall?.[1].body)).toMatchObject({ work_type: workType })

  fireEvent.click(screen.getByRole("button", { name: "Kanban" }))
  fireEvent.click(screen.getByRole("button", { name: "Software Engineer Acme" }))
  const details = within(screen.getByRole("dialog", { name: "Acme" }))
  if (label) {
    expect(details.getByText("Work type")).toBeVisible()
    expect(details.getByText(label)).toBeVisible()
  } else {
    expect(details.queryByText("Work type")).toBeNull()
  }
})

it("filters the applications list and reflects an edit in the Kanban view", async () => {
  const application = {
    ...createRecord("first", "Acme", "saved", "2026-11-04T00:00:00Z"),
    location: "Toronto",
    applied_date: "2026-11-04",
    reference_number: "REQ-2027-001",
  }
  respond([application, createRecord("second", "Northstar", "interview", "2026-11-05T00:00:00Z")])
  window.history.replaceState(null, "", "/dashboard/applications")
  render(<ApplicationsPage />)

  const navigation = within(screen.getByRole("navigation", { name: "Workspace" }))
  expect(navigation.getByRole("link", { name: "Applications" })).toHaveAttribute("aria-current", "page")
  expect(navigation.getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/dashboard")

  const board = await screen.findByRole("region", { name: "Application board" })
  expect(within(board).getByRole("region", { name: "Saved" })).toHaveTextContent("Acme")
  fireEvent.click(within(board).getByRole("button", { name: "Software Engineer Acme" }))
  const details = screen.getByRole("dialog", { name: "Acme" })
  expect(within(details).getByText("Reference Number")).toBeVisible()
  expect(within(details).getByText("REQ-2027-001")).toBeVisible()
  expect(within(details).getByText("Toronto")).toBeVisible()
  fireEvent.click(within(details).getByRole("button", { name: "Close" }))

  fireEvent.click(screen.getByRole("button", { name: "List" }))
  const list = screen.getByRole("region", { name: "Applications list" })
  const search = screen.getByRole("searchbox", { name: "Search applications" })
  fireEvent.change(search, { target: { value: "toronto" } })
  expect(within(list).getByText("Toronto")).toBeVisible()
  expect(within(list).getByText("Nov 4, 2026")).toBeVisible()
  expect(within(list).queryByText("Northstar")).toBeNull()

  fireEvent.change(screen.getByRole("combobox", { name: "Stage" }), { target: { value: "interview" } })
  expect(within(list).getByText("No applications match your filters.")).toBeVisible()
  fireEvent.change(screen.getByRole("combobox", { name: "Stage" }), { target: { value: "saved" } })
  fireEvent.click(within(list).getByRole("button", { name: /Edit Software Engineer at Acme/ }))

  const dialog = screen.getByRole("dialog", { name: "Edit application" })
  const referenceInput = within(dialog).getByRole("textbox", { name: "Reference Number" })
  expect(referenceInput).toHaveValue("REQ-2027-001")
  fireEvent.change(referenceInput, { target: { value: "  JR123456  " } })
  const locationInput = within(dialog).getByRole("textbox", { name: "Location" })
  expect(locationInput).toHaveValue("Toronto")
  fireEvent.change(locationInput, { target: { value: "Ottawa, ON" } })
  fireEvent.change(within(dialog).getByLabelText(/Status/), { target: { value: "applied" } })
  const updatedApplication = { ...application, status: "applied", reference_number: "JR123456", location: "Ottawa, ON" }
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => updatedApplication })
  fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(fetchMock).toHaveBeenLastCalledWith("/api/applications/first", expect.objectContaining({
    method: "PUT",
    body: expect.stringContaining('"reference_number":"JR123456"'),
  }))
  expect(JSON.parse(fetchMock.mock.lastCall?.[1].body)).toMatchObject({ location: "Ottawa, ON" })

  fireEvent.click(screen.getByRole("button", { name: "Kanban" }))
  const updatedBoard = screen.getByRole("region", { name: "Application board" })
  expect(within(updatedBoard).getByRole("region", { name: "Applied" })).toHaveTextContent("Acme")

  fireEvent.click(within(updatedBoard).getByRole("button", { name: "Software Engineer Acme" }))
  const updatedDetails = screen.getByRole("dialog", { name: "Acme" })
  expect(within(updatedDetails).getByText("JR123456")).toBeVisible()
  expect(within(updatedDetails).getByText("Ottawa, ON")).toBeVisible()
  fireEvent.click(within(updatedDetails).getByRole("button", { name: "Close" }))

  fireEvent.click(screen.getByRole("button", { name: "List" }))
  fireEvent.change(screen.getByRole("combobox", { name: "Stage" }), { target: { value: "applied" } })
  fireEvent.click(screen.getByRole("button", { name: /Edit Software Engineer at Acme/ }))
  const clearDialog = screen.getByRole("dialog", { name: "Edit application" })
  const clearInput = within(clearDialog).getByRole("textbox", { name: "Reference Number" })
  expect(clearInput).toHaveValue("JR123456")
  fireEvent.change(clearInput, { target: { value: "" } })
  fireEvent.change(within(clearDialog).getByRole("textbox", { name: "Location" }), { target: { value: "" } })
  fetchMock.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ ...updatedApplication, reference_number: null, location: null }),
  })
  fireEvent.click(within(clearDialog).getByRole("button", { name: "Save changes" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(fetchMock).toHaveBeenLastCalledWith("/api/applications/first", expect.objectContaining({
    method: "PUT",
    body: expect.stringContaining('"reference_number":null'),
  }))
  expect(JSON.parse(fetchMock.mock.lastCall?.[1].body)).toMatchObject({ location: null })

  fireEvent.click(screen.getByRole("button", { name: "Kanban" }))
  fireEvent.click(screen.getByRole("button", { name: "Software Engineer Acme" }))
  expect(within(screen.getByRole("dialog", { name: "Acme" })).queryByText("Reference Number")).toBeNull()
  expect(within(screen.getByRole("dialog", { name: "Acme" })).queryByText("Location")).toBeNull()
  expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/applications"))).toHaveLength(1)
})
