/** @jest-environment node */
import { NextRequest } from "next/server"
import nextConfig from "../next.config"
import { middleware } from "../src/middleware"

const fetchMock = jest.spyOn(globalThis, "fetch")
const originalEnv = process.env

afterEach(() => {
  process.env = originalEnv
})

afterAll(() => {
  fetchMock.mockRestore()
})

function dashboardRequest(cookie?: string) {
  return new NextRequest("https://app.example.test/dashboard/resumes", {
    headers: cookie ? { Cookie: cookie } : undefined,
  })
}

it("redirects requests without a session", async () => {
  const response = await middleware(dashboardRequest())
  expect(response.headers.get("location")).toBe("https://app.example.test/login?from=%2Fdashboard%2Fresumes")
  expect(fetchMock).not.toHaveBeenCalled()
})

it("rejects a nonempty cookie when the API cannot verify it", async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }))
  const response = await middleware(dashboardRequest("adaptyn-session=forged"))
  expect(response.status).toBe(307)
  expect(fetchMock).toHaveBeenCalledWith(expect.objectContaining({ pathname: "/api/auth/session" }), {
    headers: { Cookie: "adaptyn-session=forged" },
    cache: "no-store",
    redirect: "error",
  })
})

it("allows dashboard access after the API verifies the session", async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
  const response = await middleware(dashboardRequest("adaptyn-session=verified"))
  expect(response.headers.get("x-middleware-next")).toBe("1")
  expect(response.headers.get("cache-control")).toBe("private, no-store")
})

it("fails closed when the authentication service is unreachable", async () => {
  fetchMock.mockRejectedValueOnce(new Error("Network unavailable"))
  const response = await middleware(dashboardRequest("adaptyn-session=unverified"))
  expect(response.status).toBe(503)
})

it("keeps the API proxy for local Vercel development", async () => {
  process.env = { ...originalEnv, VERCEL_ENV: "development", API_URL: "http://localhost:8000" }

  await expect(nextConfig.rewrites?.()).resolves.toEqual([
    { source: "/api/:path*", destination: "http://localhost:8000/api/:path*" },
  ])
})

it.each(["production", "preview"])("lets Services route the session check in Vercel %s", async (environment) => {
  process.env = { ...originalEnv, VERCEL_ENV: environment, API_URL: "https://adaptyn.example.test" }
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))

  await expect(nextConfig.rewrites?.()).resolves.toEqual([])
  const response = await middleware(dashboardRequest("__Host-adaptyn-session=verified"))

  expect(response.headers.get("x-middleware-next")).toBe("1")
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(fetchMock).toHaveBeenCalledWith(new URL("https://adaptyn.example.test/api/auth/session"), {
    headers: { Cookie: "__Host-adaptyn-session=verified" },
    cache: "no-store",
    redirect: "error",
  })
})

it("fails closed without a configured API origin on Vercel", async () => {
  process.env = { ...originalEnv, VERCEL_ENV: "production", API_URL: undefined, NEXT_PUBLIC_API_URL: undefined }

  const response = await middleware(dashboardRequest("__Host-adaptyn-session=unverified"))

  expect(response.status).toBe(503)
  expect(fetchMock).not.toHaveBeenCalled()
})
