import { connection, type NextRequest } from "next/server";

import { getLibrary } from "@/lib/load-library";
import { structureHierarchy } from "@/lib/llm";
import { ZhihuError } from "@/lib/zhihu/client";

export async function GET(request: NextRequest) {
  await connection();
  const force = request.nextUrl.searchParams.get("refresh") === "1";
  try {
    const library = await getLibrary(force);
    const hierarchy = await structureHierarchy(library);
    return Response.json(hierarchy);
  } catch (error) {
    const message = error instanceof ZhihuError ? error.message : "主题整理失败。";
    return Response.json({ error: message }, { status: 502 });
  }
}
