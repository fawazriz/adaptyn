import "@testing-library/jest-dom"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import SettingsPage from "@/app/settings/page"
import { Sidebar } from "@/components/layout/Sidebar"

let mockPathname = "/settings"
jest.mock("next/navigation", () => ({ usePathname: () => mockPathname }))

const account = { full_name: "Example User", email: "account@example.test" }
const blankProfile = {
  personal: account, education: [], experiences: [], projects: [], skills: [], certifications: [], reference_resume: null,
}
const originalFetch = globalThis.fetch
const fetchMock = jest.fn()
const json = (data: unknown, status = 200) => ({ ok: status < 400, status, json: async () => data })

beforeEach(() => {
  mockPathname = "/settings"
  globalThis.fetch = fetchMock
  fetchMock.mockReset().mockImplementation(async (path: string) =>
    path === "/api/profiles" ? json(account) : json(blankProfile))
})
afterAll(() => { globalThis.fetch = originalFetch })

it("uses the profile row as the Settings link and keeps logout and collapse accessible", async () => {
  render(<SettingsPage />)
  const settings = screen.getByRole("link", { name: "Settings" })
  expect(settings).toHaveAttribute("href", "/settings")
  expect(settings).toHaveAttribute("aria-current", "page")
  expect(await within(settings).findByText("Example User")).toBeInTheDocument()
  expect(within(settings).getByText(account.email)).toBeInTheDocument()
  const logout = screen.getByRole("button", { name: "Log out" })
  expect(logout.closest("form")).toHaveAttribute("action", "/api/auth/logout")
  expect(logout.closest("form")).toHaveAttribute("method", "post")

  fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }))
  expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings")
  expect(within(settings).queryByText(account.email)).not.toBeInTheDocument()
  expect(screen.getByRole("button", { name: "Log out" })).toBeVisible()
  fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }))
  expect(within(settings).getByText(account.email)).toBeInTheDocument()
})

it("highlights Settings only on its own route or descendants", () => {
  mockPathname = "/dashboard"
  const { rerender } = render(<Sidebar collapsed onToggle={jest.fn()} accountProfile={account} />)
  expect(screen.getByRole("link", { name: "Settings" })).not.toHaveAttribute("aria-current")
  mockPathname = "/settings/profile"
  rerender(<Sidebar collapsed onToggle={jest.fn()} accountProfile={account} />)
  expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page")
  expect(within(screen.getByRole("navigation", { name: "Workspace" })).queryByRole("link", { name: "Settings" })).not.toBeInTheDocument()
})

it("shows account details and saves the career display name to the sidebar", async () => {
  fetchMock.mockImplementation(async (path: string, options?: RequestInit) => {
    if (path === "/api/profiles") return json(account)
    if (options?.method === "PUT") return json({ ...account, full_name: "Updated Name" })
    return json(blankProfile)
  })
  render(<SettingsPage />)
  fireEvent.click(await screen.findByRole("button", { name: "Edit personal information" }))
  const dialog = screen.getByRole("dialog")
  expect(within(dialog).getByLabelText("Full name")).toHaveValue("Example User")
  expect(within(dialog).getByLabelText("Email")).toHaveAttribute("placeholder", account.email)
  fireEvent.change(within(dialog).getByLabelText("Full name"), { target: { value: "Updated Name" } })
  expect(within(dialog).getByText("Unsaved changes")).toBeInTheDocument()
  fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }))
  await waitFor(() => expect(within(screen.getByRole("link", { name: "Settings" })).getByText("Updated Name")).toBeInTheDocument())
  expect(fetchMock).toHaveBeenCalledWith("/api/career-profile/personal", expect.objectContaining({
    method: "PUT", body: expect.stringContaining('"full_name":"Updated Name"'),
  }))
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Account" }), { button: 0, ctrlKey: false })
  expect(within(screen.getByRole("tabpanel", { name: "Account" })).getByText(account.email)).toBeVisible()
})

it("adds and edits a record, then deletes it only after confirmation", async () => {
  fetchMock.mockImplementation(async (path: string, options?: RequestInit) => {
    if (path === "/api/profiles") return json(account)
    if (options?.method === "POST" || options?.method === "PUT") {
      return json({ id: "skill-1", ...JSON.parse(String(options.body)) })
    }
    if (options?.method === "DELETE") return json(null, 204)
    return json(blankProfile)
  })

  render(<SettingsPage />)
  fireEvent.click(await screen.findByRole("button", { name: "Skills" }))
  fireEvent.click(screen.getByRole("button", { name: "Add skill" }))
  let dialog = screen.getByRole("dialog")
  fireEvent.change(within(dialog).getByLabelText(/skill name/i), { target: { value: "TypeScript" } })
  fireEvent.change(within(dialog).getByLabelText(/skill category/i), { target: { value: "Languages" } })
  fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }))
  fireEvent.click(await screen.findByRole("button", { name: "Edit TypeScript" }))
  dialog = screen.getByRole("dialog")
  expect(within(dialog).getByLabelText(/skill category/i)).toHaveValue("Languages")
  fireEvent.change(within(dialog).getByLabelText(/skill name/i), { target: { value: "JavaScript" } })
  fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }))

  fireEvent.click(await screen.findByRole("button", { name: "Delete JavaScript" }))
  expect(fetchMock.mock.calls.some(([, options]) => options?.method === "DELETE")).toBe(false)
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete record" }))
  expect(await screen.findByText("No skills added.")).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith("/api/career-profile/skills/skill-1", expect.objectContaining({ method: "DELETE" }))
})

it("shows consecutive skill additions together without reloading the profile", async () => {
  let nextId = 0
  fetchMock.mockImplementation(async (path: string, options?: RequestInit) => {
    if (path === "/api/profiles") return json(account)
    if (path === "/api/career-profile/skills" && options?.method === "POST") {
      return json({ id: `skill-${++nextId}`, ...JSON.parse(String(options.body)) }, 201)
    }
    return json(blankProfile)
  })

  render(<SettingsPage />)
  const skills = await screen.findByRole("button", { name: "Skills" })
  fireEvent.click(skills)

  for (const name of ["TypeScript", "Python"]) {
    fireEvent.click(screen.getByRole("button", { name: "Add skill" }))
    const dialog = screen.getByRole("dialog")
    fireEvent.change(within(dialog).getByLabelText(/skill name/i), { target: { value: name } })
    fireEvent.change(within(dialog).getByLabelText(/skill category/i), { target: { value: "Languages" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }))
    expect(await screen.findByRole("heading", { name })).toBeVisible()
  }

  expect(skills).toHaveAttribute("aria-expanded", "true")
  expect(screen.getByRole("heading", { name: "TypeScript" })).toBeVisible()
  expect(fetchMock.mock.calls.filter(([path]) => path === "/api/career-profile")).toHaveLength(1)
})

it("keeps failed edits open and asks before discarding them", async () => {
  fetchMock.mockImplementation(async (path: string, options?: RequestInit) => {
    if (path === "/api/profiles") return json(account)
    return options?.method === "POST" ? json({ error: "Invalid graduation date" }, 400) : json(blankProfile)
  })
  render(<SettingsPage />)
  fireEvent.click(await screen.findByRole("button", { name: "Education" }))
  fireEvent.click(screen.getByRole("button", { name: "Add education record" }))
  const dialog = screen.getByRole("dialog")
  fireEvent.change(within(dialog).getByLabelText(/institution/i), { target: { value: "University" } })
  fireEvent.click(within(dialog).getByRole("button", { name: "Save changes" }))
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("Invalid graduation date")
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
  expect(within(dialog).getByRole("heading", { name: "Discard unsaved changes?" })).toBeInTheDocument()
  fireEvent.click(within(dialog).getByRole("button", { name: "Keep editing" }))
  expect(within(dialog).getByLabelText(/institution/i)).toHaveValue("University")
})

it("selects, shows, and clears an editable reference resume", async () => {
  const resume = { id: "resume-1", name: "Engineering resume" }
  fetchMock.mockImplementation(async (path: string, options?: RequestInit) => {
    if (path === "/api/profiles") return json(account)
    if (path === "/api/resumes") return json([resume])
    if (options?.method === "PUT") return json({ reference_resume: JSON.parse(String(options.body)).resume_id ? resume : null })
    return json(blankProfile)
  })
  render(<SettingsPage />)
  fireEvent.click(await screen.findByRole("button", { name: "Current Resume" }))
  fireEvent.click(screen.getByRole("button", { name: "Select reference resume" }))
  fireEvent.change(await screen.findByRole("combobox", { name: "Editable resume" }), { target: { value: resume.id } })
  fireEvent.click(screen.getByRole("button", { name: "Save selection" }))
  expect(await screen.findByRole("link", { name: resume.name })).toHaveAttribute("href", "/dashboard/resumes/resume-1")
  fireEvent.click(screen.getByRole("button", { name: "Remove selection" }))
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove reference" }))
  await waitFor(() => expect(screen.getByText("No reference resume selected.")).toBeVisible())
})
