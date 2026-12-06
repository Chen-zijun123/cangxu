import { cookies } from "next/headers";
import { connection, type NextRequest } from "next/server";

import { hasServerSecret, SESSION_COOKIE } from "@/lib/session";

function cookieOptions(request: NextRequest) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: request.nextUrl.protocol === "https:",
    path: "/",
  };
}

export async function POST(request: NextRequest) {
  await connection();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "请求不是 JSON。" }, { status: 400 });
  }
  const key =
    body && typeof body === "object" && typeof (body as { key?: unknown }).key === "string"
      ? (body as { key: string }).key.trim()
      : "";
  if (key.length > 2000) {
    return Response.json({ error: "这串密钥太长了。" }, { status: 400 });
  }
  const jar = await cookies();
  if (!key) {
    jar.delete(SESSION_COOKIE);
    return Response.json({ ok: true, using: hasServerSecret() ? "server" : "fixture" });
  }
  try {
    jar.set(SESSION_COOKIE, key, cookieOptions(request));
  } catch {
    return Response.json({ error: "这次密钥没能记下。" }, { status: 500 });
  }
  return Response.json({ ok: true, using: "session" });
}

export async function DELETE(request: NextRequest) {
  await connection();
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", { ...cookieOptions(request), maxAge: 0 });
  return Response.json({ ok: true });
}
