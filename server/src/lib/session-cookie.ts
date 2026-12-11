import type { CookieOptions } from "express";

const secure = process.env.NODE_ENV === "production";

// Use the host-only cookie prefix in production.
export const sessionCookieName = secure ? "__Host-adaptyn-session" : "adaptyn-session";
// Keep the cookie HTTP-only and require HTTPS in production.
export const sessionCookieOptions: CookieOptions = {
  httpOnly: true,
  secure,
  sameSite: "lax",
  path: "/",
};
