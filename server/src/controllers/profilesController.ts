import { Request, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth";

// Look up the signed-in user's profile.
export async function getMyProfile(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const id = user.id;

    const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", id)
        .maybeSingle();

    if (error) {
        return res.status(400).json({ error: error.message });
    }

    return res.status(200).json(data);
}

// Update the supplied fields on the user's profile.
export async function updateMyProfile(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const id = user.id;
    const { name, headline, location, bio } = req.body;

    const updates: Record<string, unknown> = {};
    if (name) updates.name = name;
    if (headline) updates.headline = headline;
    if (location) updates.location = location;
    if (bio) updates.bio = bio;

    const { data, error } = await supabase
        .from("profiles")
        .update(updates)
        .eq("id", id)
        .select("*")
        .maybeSingle();

    if (error) {
        return res.status(400).json({ error: error.message });
    }

    if (!data) {
        return res.status(404).json({ error: "Profile not found" });
    }

    return res.status(200).json(data);
}

// Delete the signed-in user's profile.
export async function deleteMyProfile(req: Request, res: Response) {
    const { supabase, user } = req as AuthenticatedRequest;
    const id = user.id;

    const { data, error } = await supabase
        .from("profiles")
        .delete()
        .eq("id", id)
        .select("*")
        .maybeSingle();

    if (error) {
        return res.status(400).json({ error: error.message });
    }

    if (!data) {
        return res.status(404).json({ error: "Profile not found" });
    }

    return res.status(200).json({ message: "Profile deleted successfully" });
}
