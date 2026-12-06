import { parseZhihuTime } from "@/lib/time";
import type { Author, LibraryFolder, LibraryItem, LibrarySnapshot, NameFlag } from "@/lib/types";
import type { AuthorRaw, CollectionContentItem, FavlistItem } from "@/lib/zhihu/types";

const CONTENT_TYPE_LABEL: Record<string, string> = {
  answer: "回答",
  article: "文章",
  zvideo: "视频",
  pin: "想法",
  question: "问题",
};

const NAME_FLAGS: Record<string, string> = {
  积累: "「积累」和里面的内容对不上：一条是南北战争，一条是《黄帝内经》。不要接到写作链上。",
  我的收藏: "「我的收藏」是默认私密夹，内容很杂。不把这个夹名当成一个主题。",
  我的收藏夹: "「我的收藏夹」更像早期合集，单独标出，不排成学习路径。",
};

export function assessFolderName(title: string): NameFlag {
  const reason = NAME_FLAGS[title.trim()];
  if (!reason) return { flagged: false, reason: "" };
  return { flagged: true, reason };
}

function readAuthor(raw: AuthorRaw | undefined): Author | null {
  if (!raw) return null;
  const name = raw.Name?.trim() ?? "";
  const urlToken = raw.UrlToken?.trim() ?? "";
  if (!name && !urlToken) return null;
  return {
    name: name || "未署名",
    urlToken,
    url: raw.Url ?? "",
    headline: raw.Headline?.trim() ?? "",
  };
}

function contentTypeLabel(contentType: string): string {
  return CONTENT_TYPE_LABEL[contentType] ?? (contentType || "内容");
}

export function buildSnapshot(input: {
  mode: "fixture" | "live";
  warnings: string[];
  folders: FavlistItem[];
  contentsByToken: Map<string, { items: CollectionContentItem[]; readError: string | null }>;
  recentItems: CollectionContentItem[];
  llmConfigured: boolean;
  recentOnlyNote?: string;
}): LibrarySnapshot {
  const titleCounts = new Map<string, number>();
  for (const folder of input.folders) {
    const title = (folder.Title ?? "").trim() || "未命名收藏夹";
    titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1);
  }

  const itemsById = new Map<string, LibraryItem>();
  const folders: LibraryFolder[] = [];

  for (const folder of input.folders) {
    const urlToken = String(folder.UrlToken);
    const title = (folder.Title ?? "").trim() || "未命名收藏夹";
    const duplicateTitle = (titleCounts.get(title) ?? 0) > 1;
    const loaded = input.contentsByToken.get(urlToken) ?? {
      items: [],
      readError: "没有读到这个收藏夹的内容。",
    };
    const readError = loaded.readError;

    for (const raw of loaded.items) {
      const id = raw.Url?.trim() || `${raw.ContentType ?? "item"}:${raw.Title ?? ""}:${urlToken}`;
      let item = itemsById.get(id);
      if (!item) {
        const contentType = raw.ContentType ?? "";
        item = {
          id,
          contentType,
          contentTypeLabel: contentTypeLabel(contentType),
          url: raw.Url?.trim() ?? "",
          title: raw.Title?.trim() || "无标题",
          summary: raw.Summary?.trim() ?? "",
          createdAt: parseZhihuTime(raw.CreatedAt),
          author: readAuthor(raw.Author),
          likeCount: typeof raw.LikeCount === "number" ? raw.LikeCount : null,
          commentCount: typeof raw.CommentCount === "number" ? raw.CommentCount : null,
          favoriteCount: typeof raw.FavoriteCount === "number" ? raw.FavoriteCount : null,
          memberships: [],
        };
        itemsById.set(id, item);
      }
      if (!item.memberships.some((membership) => membership.folderToken === urlToken)) {
        item.memberships.push({
          folderToken: urlToken,
          folderTitle: title,
          favTime: parseZhihuTime(raw.FavTime),
        });
      }
    }

    const itemCount = loaded.items.length;
    folders.push({
      urlToken,
      url: folder.Url ?? "",
      title,
      description: folder.Description?.trim() ?? "",
      isPublic: Boolean(folder.IsPublic),
      displayName: duplicateTitle ? `${title} · ${urlToken}` : title,
      duplicateTitle,
      empty: itemCount === 0 && !readError,
      itemCount,
      readError,
      nameFlag: assessFolderName(title),
    });
  }

  const items = [...itemsById.values()];
  const recentCount = input.recentItems.length;
  const warnings = [...input.warnings];
  if (input.mode === "fixture") {
    warnings.unshift("没有配置知乎 Access Secret，这次没有请求知乎，展示的是离线示例。");
  } else {
    warnings.unshift("已读取当前 Access Secret 所属账号自己的收藏。没有按用户名查询其他账号。");
  }

  return {
    mode: input.mode,
    warnings,
    folders,
    items,
    recentCollectionCount: recentCount,
    fullItemCount: items.length,
    membershipCount: items.reduce((sum, item) => sum + item.memberships.length, 0),
    recentOnlyNote:
      input.recentOnlyNote ??
      `近期收藏接口返回 ${recentCount} 条，没有分页，只是最近窗口，不是全部。全量 ${items.length} 条唯一内容来自逐个收藏夹的 favlist_contents。`,
    llmConfigured: input.llmConfigured,
  };
}
