import { NextResponse, type NextRequest } from "next/server";
import {
  STAFF_COOKIE,
  computeStaffCookieValue,
  hasValidStaffCookie,
  isStaffAuthConfigured,
  verifyStaffPassword,
} from "@/lib/auth";

export async function GET(request: NextRequest) {
  return NextResponse.json({
    required: isStaffAuthConfigured(),
    authenticated: hasValidStaffCookie(request.cookies.get(STAFF_COOKIE)?.value),
  });
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { password?: unknown };
  const password = typeof body.password === "string" ? body.password : "";
  if (!verifyStaffPassword(password)) {
    return NextResponse.json({ error: "invalid_password", detail: "Nesprávné heslo personálu." }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  const configured = process.env.DEMO_PASSWORD?.trim();
  if (configured) {
    res.cookies.set(STAFF_COOKIE, computeStaffCookieValue(configured), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 3, // 3 dny (po dobu hackathonu)
    });
  }
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(STAFF_COOKIE);
  return res;
}
