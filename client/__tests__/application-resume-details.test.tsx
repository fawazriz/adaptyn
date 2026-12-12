import "@testing-library/jest-dom"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import ApplicationsPage from "../src/app/dashboard/applications/page"

jest.mock("next/navigation", () => ({ usePathname: () => "/dashboard/applications" }))

const fetchMock = jest.fn()
const originalFetch = globalThis.fetch
const resumeUrl = "/api/applications/application-id/resume"
const signedUrl = "https://example.test/signed?token=test&download=Original+resume.pdf"

beforeEach(() => {
  fetchMock.mockReset()
  globalThis.fetch = fetchMock
})

afterEach(() => jest.restoreAllMocks())

afterAll(() => {
  globalThis.fetch = originalFetch
})

async function openDetails({ linked = true, downloadMissing = false, cleanupWarning = "", mutationError = "", edit = false } = {}) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === "/api/profiles") return { ok: true, json: async () => ({ full_name: "Test User" }) }
    if (url === "/api/applications") {
      return {
        ok: true, json: async () => [{
          id: "application-id", company: "Acme", role: "Engineer", status: "applied",
          resume_version_id: linked ? "resume-id" : null,
        }],
      }
    }
    if (url === `${resumeUrl}?mode=metadata`) {
      return {
        ok: true, json: async () => ({
          attachment: linked ? { filename: "Original resume.pdf" } : null,
          resume_version_id: linked ? "resume-id" : null,
        }),
      }
    }
    if (url === `${resumeUrl}?mode=download`) {
      return downloadMissing ? { ok: false, status: 404 } : { ok: true, json: async () => ({ url: signedUrl }) }
    }
    if (url === resumeUrl && (init?.method === "PATCH" || init?.method === "DELETE")) {
      if (mutationError) return { ok: false, status: 502, json: async () => ({ error: mutationError }) }
      const removing = init.method === "DELETE"
      return {
        ok: true, json: async () => ({
          application: { resume_version_id: removing ? null : "new-resume-id" },
          attachment: removing ? null : { filename: "Replacement.pdf" },
          cleanup_warning: cleanupWarning,
        }),
      }
    }
    throw new Error(`Unexpected request: ${url}`)
  })
  render(<ApplicationsPage />)
  const card = await screen.findByRole("button", { name: "Engineer Acme" })
  expect(fetchMock).not.toHaveBeenCalledWith(`${resumeUrl}?mode=metadata`, expect.anything())
  if (edit) {
    fireEvent.click(screen.getByRole("button", { name: "List" }))
    fireEvent.click(screen.getByRole("button", { name: "Edit Engineer at Acme" }))
    return within(screen.getByRole("dialog", { name: "Edit application" }))
  }
  fireEvent.click(card)
  return within(screen.getByRole("dialog", { name: "Acme" }))
}

it("shows the saved filename, opens View in a new tab, and starts the private download", async () => {
  const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})
  const details = await openDetails()
  expect(details.getByRole("heading", { name: "Resume" })).toBeVisible()
  expect(await details.findByText("Original resume.pdf")).toBeVisible()
  expect(fetchMock).toHaveBeenCalledWith(`${resumeUrl}?mode=metadata`, expect.objectContaining({ credentials: "include" }))
  const view = details.getByRole("link", { name: "View Resume" })
  expect(view).toHaveAttribute("href", `${resumeUrl}?mode=view`)
  expect(view).toHaveAttribute("target", "_blank")
  expect(view).toHaveAttribute("rel", "noopener noreferrer")

  fireEvent.click(details.getByRole("button", { name: "Download Resume" }))
  await waitFor(() => expect(click).toHaveBeenCalledTimes(1))
  expect(click.mock.contexts[0]).toHaveAttribute("href", signedUrl)
  expect(fetchMock).toHaveBeenCalledWith(`${resumeUrl}?mode=download`, expect.objectContaining({ credentials: "include" }))
})

it("shows and manages an attached resume from Edit Application without losing field edits", async () => {
  const edit = await openDetails({ edit: true })
  const location = edit.getByRole("textbox", { name: "Location" })
  fireEvent.change(location, { target: { value: "Toronto, ON" } })
  expect(await edit.findByText("Original resume.pdf")).toBeVisible()
  expect(edit.getByRole("link", { name: "View Resume" })).toHaveAttribute("href", `${resumeUrl}?mode=view`)
  expect(edit.getByRole("button", { name: "Download Resume" })).toBeVisible()
  expect(edit.getByRole("button", { name: "Replace Resume" })).toBeVisible()

  fireEvent.click(edit.getByRole("button", { name: "Remove Resume" }))
  const confirmation = within(screen.getByRole("dialog", { name: "Remove resume" }))
  fireEvent.click(confirmation.getByRole("button", { name: "Confirm removal" }))
  expect(await edit.findByText("No resume attached.")).toBeVisible()
  expect(edit.getByRole("button", { name: "Attach Resume" })).toBeVisible()
  expect(location).toHaveValue("Toronto, ON")
  expect(edit.getByRole("button", { name: "Save changes" })).toBeEnabled()
})

it("shows an empty state and an attach action when none is linked", async () => {
  const details = await openDetails({ linked: false })
  expect(await details.findByText("No resume attached.")).toBeVisible()
  expect(details.queryByRole("link", { name: "View Resume" })).toBeNull()
  expect(details.queryByRole("button", { name: "Download Resume" })).toBeNull()
  expect(details.getByRole("button", { name: "Attach Resume" })).toBeVisible()
})

it("shows an in-dialog error when the attached PDF can no longer be downloaded", async () => {
  const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})
  const details = await openDetails({ downloadMissing: true })
  fireEvent.click(await details.findByRole("button", { name: "Download Resume" }))
  expect(await details.findByRole("alert")).toHaveTextContent("The attached PDF is no longer available.")
  expect(details.getByText("Original resume.pdf")).toBeVisible()
  expect(click).not.toHaveBeenCalled()
})

const replacementPdf = new File(["%PDF-1.7\n"], "Replacement.pdf", { type: "application/pdf" })

it.each([true, false])("confirms a PDF upload for an application linked=%s", async (linked) => {
  const details = await openDetails({ linked })
  fireEvent.click(await details.findByRole("button", { name: linked ? "Replace Resume" : "Attach Resume" }))
  fireEvent.change(details.getByLabelText("Choose a PDF resume"), { target: { files: [replacementPdf] } })
  const confirmation = within(screen.getByRole("dialog", { name: linked ? "Replace resume" : "Attach resume" }))
  expect(confirmation.getByText(replacementPdf.name)).toBeVisible()
  expect(fetchMock).not.toHaveBeenCalledWith(resumeUrl, expect.objectContaining({ method: "PATCH" }))
  fireEvent.click(confirmation.getByRole("button", { name: linked ? "Confirm replacement" : "Confirm attachment" }))

  expect(await details.findByText(linked ? "Resume replaced." : "Resume attached.")).toBeVisible()
  expect(details.getByText(replacementPdf.name)).toBeVisible()
  expect(details.getByRole("link", { name: "View Resume" })).toHaveAttribute("href", `${resumeUrl}?mode=view`)
  const options = fetchMock.mock.lastCall?.[1]
  expect(options.method).toBe("PATCH")
  expect(options.body.get("resume")).toBe(replacementPdf)
  expect(JSON.parse(options.body.get("attachment"))).toEqual({ expected_resume_version_id: linked ? "resume-id" : null })
})

it("cancels a replacement without uploading or changing the displayed resume", async () => {
  const details = await openDetails()
  fireEvent.click(await details.findByRole("button", { name: "Replace Resume" }))
  fireEvent.change(details.getByLabelText("Choose a PDF resume"), { target: { files: [replacementPdf] } })
  const confirmation = within(screen.getByRole("dialog", { name: "Replace resume" }))
  fireEvent.click(confirmation.getByRole("button", { name: "Cancel" }))
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Replace resume" })).toBeNull())
  expect(details.getByText("Original resume.pdf")).toBeVisible()
  expect(fetchMock).not.toHaveBeenCalledWith(resumeUrl, expect.objectContaining({ method: "PATCH" }))
})

it("confirms removal and reports an independent cleanup failure", async () => {
  const details = await openDetails({ cleanupWarning: "The previous PDF could not be cleaned up." })
  fireEvent.click(await details.findByRole("button", { name: "Remove Resume" }))
  const confirmation = within(screen.getByRole("dialog", { name: "Remove resume" }))
  expect(confirmation.getByText(/Detach this PDF/)).toBeVisible()
  fireEvent.click(confirmation.getByRole("button", { name: "Confirm removal" }))
  expect(await details.findByText("No resume attached.")).toBeVisible()
  expect(details.getByRole("status")).toHaveTextContent("Resume removed.")
  expect(details.getByRole("alert")).toHaveTextContent("The previous PDF could not be cleaned up.")
  expect(fetchMock).toHaveBeenLastCalledWith(resumeUrl, expect.objectContaining({
    method: "DELETE", body: JSON.stringify({ expected_resume_version_id: "resume-id" }),
  }))
})

it("reports upload errors without replacing the displayed attachment", async () => {
  const details = await openDetails({ mutationError: "Couldn’t upload the PDF. The current attachment was kept." })
  fireEvent.click(await details.findByRole("button", { name: "Replace Resume" }))
  fireEvent.change(details.getByLabelText("Choose a PDF resume"), { target: { files: [replacementPdf] } })
  const confirmation = within(screen.getByRole("dialog", { name: "Replace resume" }))
  fireEvent.click(confirmation.getByRole("button", { name: "Confirm replacement" }))
  expect(await confirmation.findByRole("alert")).toHaveTextContent("The current attachment was kept.")
  fireEvent.click(confirmation.getByRole("button", { name: "Cancel" }))
  expect(details.getByText("Original resume.pdf")).toBeVisible()
  expect(details.queryByText("Resume replaced.")).toBeNull()
})
