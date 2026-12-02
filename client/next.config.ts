import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    // Vercel Services sends these requests straight to Express.
    if (process.env.VERCEL_ENV === "production" || process.env.VERCEL_ENV === "preview") {
      return [];
    }

    const apiUrl = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
    return [{ source: "/api/:path*", destination: new URL("/api/:path*", apiUrl).href }];
  },
};

export default nextConfig;
