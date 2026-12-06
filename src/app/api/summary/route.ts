import { connection, type NextRequest } from "next/server";

import { summarizeOne } from "@/lib/llm";

export async function POST(request: NextRequest) {
  await connection();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "请求不是 JSON。" }, { status: 400 });
  }
  const title = body && typeof body === "object" && typeof (body as { title?: unknown }).title === "string" ? (body as { title: string }).title.trim() : "";
  const summary =
    body && typeof body === "object" && typeof (body as { summary?: unknown }).summary === "string"
      ? (body as { summary: string }).summary
      : "";
  if (!title) return Response.json({ error: "缺少标题。" }, { status: 400 });
  const result = await summarizeOne(title, summary);
  return Response.json(result);
}
