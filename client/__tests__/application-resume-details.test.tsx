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

async function openDetails({ linked = true, downloadMissing = false } = {}) {
  fetchMock.mockImplementation(async (url: string) => {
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
      return { ok: true, json: async () => ({ attachment: { filename: "Original resume.pdf" } }) }
    }
    if (url === `${resumeUrl}?mode=download`) {
      return downloadMissing ? { ok: false, status: 404 } : { ok: true, json: async () => ({ url: signedUrl }) }
    }
    throw new Error(`Unexpected request: ${url}`)
  })
  render(<ApplicationsPage />)
  const card = await screen.findByRole("button", { name: "Engineer Acme" })
  expect(fetchMock).not.toHaveBeenCalledWith(`${resumeUrl}?mode=metadata`, expect.anything())
  fireEvent.click(card)
  return within(screen.getByRole("dialog", { name: "Acme" }))
}

it("shows the saved filename, opens View in a new tab, and starts the private download", async () => {
  const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})
  const details = await openDetails()
  expect(details.getByRole("heading", { name: "Resume" })).toBeVisible()
  expect(await details.findByText("Original resume.pdf")).toBeVisible()
  expect(fetchMock).toHaveBeenCalledWith(`${resumeUrl}?mode=metadata`, expect.objectContaining({ credentials: "include" }))
  const view = details.getByRole("link", { name: "View" })
  expect(view).toHaveAttribute("href", `${resumeUrl}?mode=view`)
  expect(view).toHaveAttribute("target", "_blank")
  expect(view).toHaveAttribute("rel", "noopener noreferrer")

  fireEvent.click(details.getByRole("button", { name: "Download" }))
  await waitFor(() => expect(click).toHaveBeenCalledTimes(1))
  expect(click.mock.contexts[0]).toHaveAttribute("href", signedUrl)
  expect(fetchMock).toHaveBeenCalledWith(`${resumeUrl}?mode=download`, expect.objectContaining({ credentials: "include" }))
})

it("shows an empty state without requesting a resume when none is linked", async () => {
  const details = await openDetails({ linked: false })
  expect(details.getByText("No resume attached.")).toBeVisible()
  expect(details.queryByRole("link", { name: "View" })).toBeNull()
  expect(details.queryByRole("button", { name: "Download" })).toBeNull()
  expect(fetchMock).not.toHaveBeenCalledWith(`${resumeUrl}?mode=metadata`, expect.anything())
})

it("shows an in-dialog error when the attached PDF can no longer be downloaded", async () => {
  const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})
  const details = await openDetails({ downloadMissing: true })
  fireEvent.click(await details.findByRole("button", { name: "Download" }))
  expect(await details.findByRole("alert")).toHaveTextContent("The attached PDF is no longer available.")
  expect(details.getByText("Original resume.pdf")).toBeVisible()
  expect(click).not.toHaveBeenCalled()
})
