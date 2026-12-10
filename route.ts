import { NextRequest } from "next/server";
import { saveCode } from "@/lib/google";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const pass = process.env.APP_PASSCODE;
  const sp = req.nextUrl.searchParams;
  if (pass && sp.get("state") !== pass) return new Response("unauthorized", { status: 401 });
  const code = sp.get("code");
  if (!code) return new Response("Missing code", { status: 400 });
  try {
    await saveCode(code);
  } catch (e: any) {
    return new Response("Google error: " + (e?.message || e), { status: 500 });
  }
  return Response.redirect(new URL("/", req.url));
}
