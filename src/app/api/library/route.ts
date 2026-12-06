import { connection, type NextRequest } from "next/server";

import { getLibrary } from "@/lib/load-library";
import { ZhihuError } from "@/lib/zhihu/client";

export async function GET(request: NextRequest) {
  await connection();
  const force = request.nextUrl.searchParams.get("refresh") === "1";
  try {
    const library = await getLibrary(force);
    return Response.json(library);
  } catch (error) {
    const message = error instanceof ZhihuError ? error.message : "读取失败。";
    return Response.json({ error: message }, { status: 502 });
  }
}
