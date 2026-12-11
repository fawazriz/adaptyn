import { Request, Response, NextFunction } from "express";
import type { User } from "@supabase/supabase-js";
import { createSupabaseClient } from "../db/supabase-client";
import { sessionCookieName } from "../lib/session-cookie";

// Describe the user and database client added by authentication.
export interface AuthenticatedRequest extends Request {
  user: User;
  supabase: ReturnType<typeof createSupabaseClient>;
}

// Read the session token from the request cookie.
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies[sessionCookieName];

  if (typeof token !== "string" || !token) {
    return res.status(401).json({ error: "Missing token" });
  }

  try {
    // Ask Supabase which user the token belongs to.
    const { data, error } = await createSupabaseClient().auth.getUser(token);

    if (error || !data.user) {
      return res.status(401).json({ error: "Invalid token" });
    }

    // Pass the verified user and their Supabase client to the route.
    const authenticatedRequest = req as AuthenticatedRequest;
    authenticatedRequest.user = data.user;
    authenticatedRequest.supabase = createSupabaseClient(token);
    next();
  } catch (error) {
    next(error);
  }
}
