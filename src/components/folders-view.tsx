import { formatShanghai } from "@/lib/time";
import type { HierarchyResult, LibraryFolder, LibraryItem, LibrarySnapshot } from "@/lib/types";

function itemsIn(library: LibrarySnapshot, token: string): LibraryItem[] {
  return library.items.filter((item) => item.memberships.some((membership) => membership.folderToken === token));
}

function blurb(items: LibraryItem[]): string {
  const text = items
    .map((item) => item.summary.trim() || item.title.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(" ");
  return text || "这个收藏夹还没有可摘的内容。";
}

function latestFav(items: LibraryItem[], token: string): number | null {
  const times = items
    .flatMap((item) => item.memberships)
    .filter((membership) => membership.folderToken === token && membership.favTime != null)
    .map((membership) => membership.favTime as number);
  if (times.length === 0) return null;
  return Math.max(...times);
}

function relationMap(hierarchy: HierarchyResult | null): Map<string, string> {
  const map = new Map<string, string>();
  if (!hierarchy) return map;
  for (const topic of hierarchy.topics) {
    for (const token of topic.folderTokens) map.set(token, topic.relationLabel);
  }
  for (const token of hierarchy.flaggedFolderTokens) map.set(token, "名实不符");
  return map;
}

export function FoldersView({ library, hierarchy }: { library: LibrarySnapshot; hierarchy: HierarchyResult | null }) {
  const relations = relationMap(hierarchy);
  if (library.folders.length === 0) return <p className="text-sm text-[var(--muted)]">没有收藏夹。</p>;

  return (
    <ul>
      {library.folders.map((folder: LibraryFolder) => {
        const items = itemsIn(library, folder.urlToken);
        const types = [...new Set(items.map((item) => item.contentTypeLabel))];
        return (
          <li key={folder.urlToken} className="row-line grid gap-2 py-4 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1.6fr)_9.5rem] sm:items-baseline sm:gap-6">
            <div className="min-w-0">
              <p className="clip font-medium">{folder.displayName}</p>
              <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-[var(--muted)]">
                <span>{folder.isPublic ? "公开" : "私密"}</span>
                {folder.empty && <span>空</span>}
                {folder.duplicateTitle && <span>同名</span>}
                {folder.nameFlag.flagged && <span>名称不符</span>}
                {relations.get(folder.urlToken) && <span>{relations.get(folder.urlToken)}</span>}
                {types.slice(0, 3).map((type) => (
                  <span key={type}>{type}</span>
                ))}
              </div>
            </div>
            <p className="clip text-sm text-[var(--muted)]">{folder.empty ? "这个收藏夹是空的。" : blurb(items)}</p>
            <p className="text-sm text-[var(--muted)]">{formatShanghai(latestFav(items, folder.urlToken))}</p>
          </li>
        );
      })}
    </ul>
  );
}
