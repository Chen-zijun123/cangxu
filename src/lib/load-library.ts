import "server-only";

import { buildSnapshot } from "@/lib/library";
import { isLlmConfigured } from "@/lib/llm";
import { secretCacheKey } from "@/lib/session";
import type { LibrarySnapshot } from "@/lib/types";
import { fetchFavlistContentsPage, fetchFavlistPage, fetchRecentCollections, ZhihuError } from "@/lib/zhihu/client";
import { readFixtureCollections, readFixtureContents, readFixtureFavlists } from "@/lib/zhihu/fixtures";
import { collectFavlistContents, collectFavlists } from "@/lib/zhihu/paging";
import type { CollectionContentItem } from "@/lib/zhihu/types";

async function fromTransport(input: {
  mode: "fixture" | "live";
  folders: Awaited<ReturnType<typeof collectFavlists>>;
  readContents: (token: string) => Promise<{ items: CollectionContentItem[]; warnings: string[]; incomplete: boolean }>;
  recentItems: CollectionContentItem[];
  recentWarning?: string;
  recentOnlyNote?: string;
}): Promise<LibrarySnapshot> {
  const warnings = [...input.folders.warnings];
  if (input.recentWarning) warnings.push(input.recentWarning);
  const contentsByToken = new Map<string, { items: CollectionContentItem[]; readError: string | null }>();

  for (const folder of input.folders.items) {
    const token = String(folder.UrlToken);
    try {
      const page = await input.readContents(token);
      for (const warning of page.warnings) warnings.push(`「${folder.Title ?? token}」：${warning}`);
      contentsByToken.set(token, {
        items: page.items,
        readError: page.incomplete ? "内容没有读完。" : null,
      });
    } catch (error) {
      const message = error instanceof ZhihuError ? error.message : "这个收藏夹的内容没有读成。";
      warnings.push(`「${folder.Title ?? token}」：${message}`);
      contentsByToken.set(token, { items: [], readError: message });
    }
  }

  return buildSnapshot({
    mode: input.mode,
    warnings,
    folders: input.folders.items,
    contentsByToken,
    recentItems: input.recentItems,
    llmConfigured: isLlmConfigured(),
    recentOnlyNote: input.recentOnlyNote,
  });
}

async function loadFixture(): Promise<LibrarySnapshot> {
  const folders = await collectFavlists(async () => readFixtureFavlists());
  return fromTransport({
    mode: "fixture",
    folders,
    readContents: async (token) => collectFavlistContents(async (args) => readFixtureContents(token, args.offset, args.limit)),
    recentItems: readFixtureCollections().items,
    recentOnlyNote:
      "这份离线样例没有近期收藏接口的响应。条目全部来自逐个收藏夹。真实调用里，collections 只是最近窗口，不是全量。",
  });
}

async function loadLive(secret: string): Promise<LibrarySnapshot> {
  const folders = await collectFavlists(async (args) => fetchFavlistPage(secret, args));
  let recentItems: CollectionContentItem[] = [];
  let recentWarning: string | undefined;
  try {
    recentItems = await fetchRecentCollections(secret);
  } catch (error) {
    recentWarning =
      error instanceof ZhihuError
        ? `近期收藏接口没有读成：${error.message} 全量仍以逐个收藏夹为准。`
        : "近期收藏接口没有读成。全量仍以逐个收藏夹为准。";
  }
  return fromTransport({
    mode: "live",
    folders,
    readContents: async (token) =>
      collectFavlistContents(async (args) => fetchFavlistContentsPage(secret, token, args)),
    recentItems,
    recentWarning,
  });
}

const memory = new Map<string, { at: number; snapshot: LibrarySnapshot }>();
const TTL_MS = 60_000;

export async function getLibrary(
  force: boolean,
  options?: { fixture?: boolean; secret?: string },
): Promise<LibrarySnapshot> {
  if (options?.fixture) return loadFixture();
  const secret = options?.secret?.trim() ?? "";
  if (!secret) return loadFixture();
  const key = secretCacheKey(secret);
  const hit = memory.get(key);
  if (!force && hit && Date.now() - hit.at < TTL_MS) return hit.snapshot;
  const snapshot = await loadLive(secret);
  if (memory.size > 8) memory.clear();
  memory.set(key, { at: Date.now(), snapshot });
  return snapshot;
}
