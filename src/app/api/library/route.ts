import { connection, type NextRequest } from "next/server";

import { getLibrary } from "@/lib/load-library";
import { resolveSecret } from "@/lib/session";
import { ZhihuError } from "@/lib/zhihu/client";

export async function GET(request: NextRequest) {
  await connection();
  const force = request.nextUrl.searchParams.get("refresh") === "1";
  const fixture = request.nextUrl.searchParams.get("source") === "fixture";
  const secret = fixture ? "" : await resolveSecret();
  try {
    const library = await getLibrary(force, { fixture: fixture || !secret, secret });
    return Response.json(library);
  } catch (error) {
    const message = error instanceof ZhihuError ? error.message : "读取失败。";
    return Response.json({ error: message }, { status: 502 });
  }
}
