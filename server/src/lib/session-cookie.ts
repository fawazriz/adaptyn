import type { CookieOptions } from "express";

const secure = process.env.NODE_ENV === "production"
  || process.env.VERCEL_ENV === "production"
  || process.env.VERCEL_ENV === "preview";

export const sessionCookieName = secure ? "__Host-adaptyn-session" : "adaptyn-session";
export const sessionCookieOptions: CookieOptions = {
  httpOnly: true,
  secure,
  sameSite: "lax",
  path: "/",
};
