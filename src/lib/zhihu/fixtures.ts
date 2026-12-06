import raw from "../../../fixtures/all_folders.json";
import { parseShanghaiLocal } from "@/lib/time";
import type { CollectionContentItem, FavlistItem, Page, Paging } from "@/lib/zhihu/types";
import { clampLimit } from "@/lib/zhihu/paging";

type DumpItem = {
  ContentType?: string;
  Title?: string;
  summary_present?: boolean;
  summary_excerpt?: string;
  author_present?: boolean;
  author_name?: string | null;
  CreatedAt_shanghai?: string;
  FavTime_shanghai?: string;
  LikeCount?: number;
  CommentCount?: number;
  FavoriteCount?: number;
  Url?: string;
  Favlists?: { Title?: string; UrlToken?: number | string }[];
};

type DumpFolder = {
  folder: {
    UrlToken: number | string;
    Url?: string;
    Title?: string;
    Description?: string | null;
    IsPublic?: boolean;
  };
  items?: DumpItem[];
};

type DumpFile = {
  all_folders?: DumpFolder[];
};

const data = raw as unknown as DumpFile;

function toContent(item: DumpItem, folder: DumpFolder["folder"]): CollectionContentItem {
  const created = item.CreatedAt_shanghai ? parseShanghaiLocal(item.CreatedAt_shanghai) : null;
  const fav = item.FavTime_shanghai ? parseShanghaiLocal(item.FavTime_shanghai) : null;
  const authorName = item.author_present ? item.author_name?.trim() : "";
  return {
    ContentType: item.ContentType,
    Url: item.Url,
    Title: item.Title,
    Summary: item.summary_present ? (item.summary_excerpt ?? "") : "",
    CreatedAt: created ?? undefined,
    FavTime: fav ?? undefined,
    LikeCount: item.LikeCount,
    CommentCount: item.CommentCount,
    FavoriteCount: item.FavoriteCount,
    Author: authorName ? { Name: authorName } : undefined,
    Favlists:
      item.Favlists?.map((entry) => ({
        Title: entry.Title,
        UrlToken: entry.UrlToken,
      })) ?? [{ Title: folder.Title, UrlToken: folder.UrlToken }],
  };
}

const folders = data.all_folders ?? [];
const contents = new Map<string, CollectionContentItem[]>();
for (const entry of folders) {
  contents.set(
    String(entry.folder.UrlToken),
    (entry.items ?? []).map((item) => toContent(item, entry.folder)),
  );
}

export function readFixtureFavlists(): Page<FavlistItem> {
  return {
    items: folders.map((entry) => ({
      UrlToken: entry.folder.UrlToken,
      Url: entry.folder.Url,
      Title: entry.folder.Title,
      Description: entry.folder.Description ?? "",
      IsPublic: entry.folder.IsPublic,
    })),
    paging: null,
  };
}

export function readFixtureContents(token: string, offset = 0, limit = 50): Page<CollectionContentItem> {
  const all = contents.get(token) ?? [];
  const size = clampLimit(limit);
  const start = Math.max(0, offset);
  const items = all.slice(start, start + size);
  const next = start + items.length;
  const isEnd = next >= all.length;
  const paging: Paging = { IsEnd: isEnd, Totals: all.length };
  if (!isEnd) paging.NextOffset = next;
  return { items, paging };
}

export function readFixtureCollections(): Page<CollectionContentItem> {
  return { items: [], paging: null };
}

export function fixtureFolderTitles(): string[] {
  return folders.map((entry) => entry.folder.Title ?? "");
}
