import { connection, type NextRequest } from "next/server";

import {
  PASSAGE_LIMIT,
  isCompanionAction,
  type CompanionAction,
  type CompanionContext,
  type CompanionTurn,
} from "@/lib/companion";
import { explainPassage } from "@/lib/llm";

function textOf(value: unknown, cap: number): string {
  return typeof value === "string" ? value.trim().slice(0, cap) : "";
}

function readContext(value: unknown): CompanionContext {
  if (!value || typeof value !== "object") return {};
  const record = value as { folder?: unknown; title?: unknown; summary?: unknown; url?: unknown };
  return {
    folder: textOf(record.folder, 60),
    title: textOf(record.title, 120),
    summary: textOf(record.summary, 300),
    url: textOf(record.url, 400),
  };
}

function readHistory(value: unknown): CompanionTurn[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is { role?: unknown; content?: unknown } => Boolean(entry) && typeof entry === "object")
    .map((entry) => ({
      role: entry.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: typeof entry.content === "string" ? entry.content.trim().slice(0, 900) : "",
    }))
    .filter((entry) => entry.content.length > 0)
    .slice(-6);
}

export async function POST(request: NextRequest) {
  await connection();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "请求不是 JSON。" }, { status: 400 });
  }

  const record = (body && typeof body === "object" ? body : {}) as {
    passage?: unknown;
    question?: unknown;
    action?: unknown;
    context?: unknown;
    history?: unknown;
  };

  const passage = typeof record.passage === "string" ? record.passage.trim() : "";
  if (!passage) {
    return Response.json({ error: "先把你看不懂的那段贴进来。" }, { status: 400 });
  }
  if (passage.length > PASSAGE_LIMIT) {
    return Response.json({ error: `这段太长了，先贴 ${PASSAGE_LIMIT} 字以内的一小段。` }, { status: 400 });
  }

  const action: CompanionAction = isCompanionAction(record.action) ? record.action : "explain";
  const question = textOf(record.question, 300);

  const result = await explainPassage({
    passage,
    question,
    action,
    context: readContext(record.context),
    history: readHistory(record.history),
  });

  return Response.json(result);
}