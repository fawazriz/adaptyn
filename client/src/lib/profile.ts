// src/lib/api/profiles.ts

export async function fetchProfile() {
  const res = await fetch("/api/profiles", {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error("Failed to fetch profile");
  }

  return res.json();
}


export function intiialsFromProfile(profile: { full_name: string | null } | null): string {
  if (!profile?.full_name) return ""
  return profile.full_name.trim()
    .split(" ")
    .map((name) => name[0])
    .join("")
    .toUpperCase();
}
