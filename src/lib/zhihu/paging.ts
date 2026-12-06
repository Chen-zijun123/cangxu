import type { CollectionContentItem, FavlistItem, Page } from "@/lib/zhihu/types";

export const MAX_LIMIT = 50;
const MAX_CONTENT_PAGES = 40;

export function clampLimit(limit: number): number {
  if (!Number.isFinite(limit)) return 20;
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(limit)));
}

export function tokenOf(item: FavlistItem): string {
  return String(item.UrlToken);
}

export function contentKey(item: CollectionContentItem): string {
  if (item.Url && item.Url.trim()) return item.Url.trim();
  return `${item.ContentType ?? ""}:${item.Title ?? ""}:${String(item.CreatedAt ?? "")}`;
}

/**
 * favlists 只请求一次 Limit=50。
 * 已核实：Offset 可能被忽略，响应里也经常没有 Totals。
 * 只有服务端明确给出 IsEnd=false 且带 NextOffset 时才再试一页；
 * 若没有新 UrlToken，就当成 Offset 被忽略并停止。
 */
export async function collectFavlists(
  fetchPage: (args: { limit: number; offset?: number }) => Promise<Page<FavlistItem>>,
): Promise<{ items: FavlistItem[]; warnings: string[] }> {
  const warnings: string[] = [];
  const first = await fetchPage({ limit: MAX_LIMIT });
  const items = [...first.items];
  const seen = new Set(items.map(tokenOf));
  const paging = first.paging;

  if (!paging || paging.Totals == null) {
    warnings.push(
      "收藏夹列表没有返回 Totals。这个接口的 Offset 也可能被忽略，因此没有自行用偏移继续翻页。",
    );
  }

  if (paging && paging.IsEnd === false && typeof paging.NextOffset === "number") {
    const next = await fetchPage({ limit: MAX_LIMIT, offset: paging.NextOffset });
    const fresh = next.items.filter((item) => !seen.has(tokenOf(item)));
    if (fresh.length === 0) {
      warnings.push("按 NextOffset 再请求了一次，没有新的收藏夹。Offset 可能被忽略，已停止翻页。");
    } else {
      for (const item of fresh) seen.add(tokenOf(item));
      items.push(...fresh);
      if (next.paging?.IsEnd !== true) {
        warnings.push("收藏夹列表可能仍不完整。分页不可靠，没有继续翻。");
      }
    }
  }

  return { items, warnings };
}

/**
 * favlist_contents 用服务端 Paging 翻页，不用返回条数推 Offset。
 * IsEnd=false 但没有 NextOffset，或偏移不前进、或本页没有新条目时停止。
 */
export async function collectFavlistContents(
  fetchPage: (args: { offset: number; limit: number }) => Promise<Page<CollectionContentItem>>,
): Promise<{ items: CollectionContentItem[]; warnings: string[]; incomplete: boolean }> {
  const warnings: string[] = [];
  const items: CollectionContentItem[] = [];
  const seen = new Set<string>();
  let offset = 0;
  let incomplete = false;

  for (let page = 0; page < MAX_CONTENT_PAGES; page += 1) {
    const result = await fetchPage({ offset, limit: MAX_LIMIT });
    let added = 0;
    for (const item of result.items) {
      const key = contentKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
      added += 1;
    }

    const paging = result.paging;
    if (!paging || paging.IsEnd === true) {
      return { items, warnings, incomplete };
    }
    if (typeof paging.NextOffset !== "number") {
      warnings.push("收藏夹内容的分页不完整：IsEnd 为 false，但没有 NextOffset，已停止。");
      return { items, warnings, incomplete: true };
    }
    if (paging.NextOffset === offset) {
      warnings.push("NextOffset 没有前进，已停止，避免重复请求。");
      return { items, warnings, incomplete: true };
    }
    if (added === 0) {
      warnings.push("这一页没有新条目，已停止，避免重复请求。");
      return { items, warnings, incomplete: true };
    }
    offset = paging.NextOffset;
    incomplete = false;
  }

  warnings.push("收藏夹内容翻页次数达到上限，已停止。");
  incomplete = true;
  return { items, warnings, incomplete };
}
