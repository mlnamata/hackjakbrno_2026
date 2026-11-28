// Proxy Vercel → Raspberry Pi (FastAPI). Prohlížeč volá jen same-origin /api/*,
// token k backendu zná jen server (BACKEND_TOKEN), nikdy klient.
// Kontrakt API: docs/04_ARCHITEKTURA.md §5.
import type { NextRequest } from "next/server";
import { describeFetchError } from "@/lib/backend-errors";
import { COOKIE, QUICK_ACCOUNTS, ROLE_LABEL, accounts, readSessionUser } from "@/lib/auth";

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
  "content-length",
  "authorization",
  "cookie",
]);

function hasInvalidSegment(path: string[]): boolean {
  return path.length === 0 || path.some((seg) => !seg || seg === "." || seg === ".." || /[\\/]/.test(seg));
}

async function forward(request: NextRequest, path: string[]): Promise<Response> {
  if (hasInvalidSegment(path)) {
    return Response.json({ error: "invalid_path", detail: "Neplatná cesta API." }, { status: 400 });
  }
  // přihlášení a role kontroluje src/proxy.ts (matcher /api/:path*) dřív, než požadavek dojde sem

  const base = process.env.BACKEND_URL?.trim();
  if (!base) {
    return Response.json(
      { error: "backend_not_configured", detail: "Na Vercelu chybí env BACKEND_URL." },
      { status: 503 },
    );
  }

  const target = new URL(`${base.replace(/\/+$/, "")}/api/${path.map(encodeURIComponent).join("/")}`);
  target.search = request.nextUrl.search;

  const headers = new Headers();
  request.headers.forEach((value, key) => {
    if (!HOP_BY_HOP.has(key.toLowerCase())) headers.set(key, value);
  });
  if (process.env.BACKEND_TOKEN) headers.set("authorization", `Bearer ${process.env.BACKEND_TOKEN}`);
  // přihlášený uživatel pro backend (autor úkolu, audit); klient tyto hlavičky podvrhnout nemůže
  headers.delete("x-staff-user"); headers.delete("x-staff-label"); headers.delete("x-staff-role");
  const who = await readSessionUser(request.cookies.get(COOKIE)?.value);
  if (who) {
    const label = accounts().find((a) => a.username === who.username)?.label ?? QUICK_ACCOUNTS[who.username]?.label ?? ROLE_LABEL[who.role];
    headers.set("x-staff-user", who.username || who.role);
    headers.set("x-staff-role", who.role);
    headers.set("x-staff-label", encodeURIComponent(label)); // hlavička jen ASCII, backend dekóduje
  }

  const hasBody = !["GET", "HEAD"].includes(request.method);
  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(25_000),
    });
    const respHeaders = new Headers();
    upstream.headers.forEach((value, key) => {
      if (!HOP_BY_HOP.has(key.toLowerCase()) && key.toLowerCase() !== "content-encoding") {
        respHeaders.set(key, value);
      }
    });
    return new Response(upstream.body, { status: upstream.status, headers: respHeaders });
  } catch (err) {
    const d = describeFetchError(err);
    return Response.json({ error: "backend_unreachable", code: d.code, detail: d.detail }, { status: 503 });
  }
}

type Ctx = { params: Promise<{ path: string[] }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  return forward(req, (await ctx.params).path);
}
export async function POST(req: NextRequest, ctx: Ctx) {
  return forward(req, (await ctx.params).path);
}
export async function PUT(req: NextRequest, ctx: Ctx) {
  return forward(req, (await ctx.params).path);
}
export async function PATCH(req: NextRequest, ctx: Ctx) {
  return forward(req, (await ctx.params).path);
}
export async function DELETE(req: NextRequest, ctx: Ctx) {
  return forward(req, (await ctx.params).path);
}
