import "server-only";

import type { CollectionContentItem, FavlistItem, Page, Paging } from "@/lib/zhihu/types";

const BASE = "https://developer.zhihu.com";

export class ZhihuError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZhihuError";
  }
}

type Envelope = {
  Code?: unknown;
  Message?: unknown;
  Data?: unknown;
};

function publicMessage(message: string, secret: string): string {
  return message.split(secret).join("").replace(/\s+/g, " ").trim().slice(0, 180);
}

function readPaging(data: Record<string, unknown>): Paging | null {
  const paging = data.Paging;
  if (!paging || typeof paging !== "object") return null;
  const source = paging as Record<string, unknown>;
  const result: Paging = {};
  if (typeof source.IsEnd === "boolean") result.IsEnd = source.IsEnd;
  if (typeof source.NextOffset === "number") result.NextOffset = source.NextOffset;
  if (typeof source.Totals === "number") result.Totals = source.Totals;
  return result;
}

function readItems<T>(data: Record<string, unknown>): T[] {
  return Array.isArray(data.Items) ? (data.Items as T[]) : [];
}

async function zhihuGet(path: string, query: Record<string, string>, secret: string): Promise<Envelope> {
  const url = new URL(path, BASE);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${secret}`,
        "X-Request-Timestamp": String(Math.floor(Date.now() / 1000)),
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ZhihuError("连不上知乎开放平台。");
  }

  const text = await response.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ZhihuError(`知乎返回的不是 JSON（HTTP ${response.status}）。`);
  }
  if (!json || typeof json !== "object") throw new ZhihuError("知乎返回无法识别。");
  const envelope = json as Envelope;
  if (response.status !== 200 || envelope.Code !== 0) {
    const message = typeof envelope.Message === "string" ? publicMessage(envelope.Message, secret) : "";
    throw new ZhihuError(
      `知乎接口没有成功（HTTP ${response.status}，Code=${String(envelope.Code)}）${message ? `：${message}` : ""}。`,
    );
  }
  return envelope;
}

function dataOf(envelope: Envelope): Record<string, unknown> {
  if (!envelope.Data || typeof envelope.Data !== "object") return {};
  return envelope.Data as Record<string, unknown>;
}

export async function fetchFavlistPage(
  secret: string,
  args: { limit: number; offset?: number },
): Promise<Page<FavlistItem>> {
  const query: Record<string, string> = { Limit: String(args.limit) };
  if (typeof args.offset === "number") query.Offset = String(args.offset);
  const data = dataOf(await zhihuGet("/api/v1/user/favlists", query, secret));
  return { items: readItems<FavlistItem>(data), paging: readPaging(data) };
}

export async function fetchFavlistContentsPage(
  secret: string,
  token: string,
  args: { offset: number; limit: number },
): Promise<Page<CollectionContentItem>> {
  const data = dataOf(
    await zhihuGet(
      "/api/v1/user/favlist_contents",
      {
        FavlistUrlToken: token,
        Offset: String(args.offset),
        Limit: String(args.limit),
      },
      secret,
    ),
  );
  return { items: readItems<CollectionContentItem>(data), paging: readPaging(data) };
}

export async function fetchRecentCollections(secret: string): Promise<CollectionContentItem[]> {
  const data = dataOf(await zhihuGet("/api/v1/user/collections", { Limit: "50" }, secret));
  return readItems<CollectionContentItem>(data);
}
