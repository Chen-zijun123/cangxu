import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatShanghai } from "@/lib/time";
import type { LibraryFolder, LibraryItem } from "@/lib/types";

export function ItemList({
  folders,
  items,
  folderToken,
  query,
  onFolderToken,
  onQuery,
}: {
  folders: LibraryFolder[];
  items: LibraryItem[];
  folderToken: string;
  query: string;
  onFolderToken: (token: string) => void;
  onQuery: (query: string) => void;
}) {
  const selected = folders.find((folder) => folder.urlToken === folderToken) ?? null;
  const filtered = items.filter((item) => {
    if (folderToken !== "all" && !item.memberships.some((membership) => membership.folderToken === folderToken)) {
      return false;
    }
    if (!query.trim()) return true;
    return item.title.includes(query.trim());
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="flex flex-1 flex-col gap-1 text-xs text-muted-foreground">
          收藏夹
          <select
            className="h-9 rounded-lg border border-input bg-card px-2 text-sm text-foreground"
            value={folderToken}
            onChange={(event) => onFolderToken(event.target.value)}
          >
            <option value="all">全部已读到的条目</option>
            {folders.map((folder) => (
              <option key={folder.urlToken} value={folder.urlToken}>
                {folder.displayName}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-1 flex-col gap-1 text-xs text-muted-foreground">
          筛选标题
          <input
            className="h-9 rounded-lg border border-input bg-card px-2 text-sm text-foreground"
            value={query}
            placeholder="在已读取的标题里找"
            onChange={(event) => onQuery(event.target.value)}
          />
        </label>
      </div>

      {selected?.empty && (
        <p className="rounded-lg border border-dashed border-border bg-card px-3 py-6 text-sm text-muted-foreground">
          「{selected.displayName}」是空的。开放平台没有返回条目，这里也不会拿别的夹来填。
        </p>
      )}
      {selected?.readError && (
        <p className="rounded-lg border border-border bg-card px-3 py-3 text-sm text-destructive">{selected.readError}</p>
      )}
      {!selected?.empty && filtered.length === 0 && (
        <p className="text-sm text-muted-foreground">没有符合筛选的条目。</p>
      )}

      <div className="space-y-3">
        {filtered.map((item) => (
          <Card key={item.id} size="sm">
            <CardHeader>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline">{item.contentTypeLabel}</Badge>
                {item.memberships.length > 1 && <Badge>分叉收藏</Badge>}
              </div>
              <CardTitle className="text-base leading-6">
                {item.url ? (
                  <a href={item.url} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                    {item.title}
                  </a>
                ) : (
                  item.title
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p className="leading-6 text-muted-foreground">{item.summary || "没有摘要。"}</p>
              <p>
                {item.author ? (
                  <>
                    {item.author.name}
                    {item.author.headline ? ` · ${item.author.headline}` : ""}
                  </>
                ) : (
                  "作者未返回"
                )}
              </p>
              <p>发表时间 {formatShanghai(item.createdAt)}</p>
              <ul className="space-y-1">
                {item.memberships.map((membership) => {
                  const folder = folders.find((entry) => entry.urlToken === membership.folderToken);
                  return (
                    <li key={membership.folderToken}>
                      收藏时间 {folder?.displayName ?? membership.folderTitle} · {formatShanghai(membership.favTime)}
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
