import { NextRequest } from "next/server";
import { authUrl, googleConfigured } from "@/lib/google";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const pass = process.env.APP_PASSCODE;
  const key = req.nextUrl.searchParams.get("key") || "";
  if (pass && key !== pass) return new Response("unauthorized — open /api/google/auth?key=YOUR_PASSCODE", { status: 401 });
  if (!googleConfigured()) return new Response("Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local first.", { status: 400 });
  return Response.redirect(authUrl(key));
}
