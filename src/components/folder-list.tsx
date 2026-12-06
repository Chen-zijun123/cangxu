import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { LibraryFolder } from "@/lib/types";

export function FolderList({
  folders,
  onOpen,
}: {
  folders: LibraryFolder[];
  onOpen: (token: string) => void;
}) {
  if (folders.length === 0) {
    return <p className="text-muted-foreground">这次没有返回收藏夹。</p>;
  }

  const duplicates = folders.filter((folder) => folder.duplicateTitle);

  return (
    <div className="space-y-4">
      {duplicates.length > 0 && (
        <p className="rounded-lg border border-border bg-card px-3 py-2 text-sm">
          有同名收藏夹（{duplicates.map((folder) => folder.displayName).join("、")}）。按 UrlToken 分开，条目不会并到一起。
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {folders.map((folder) => (
          <Card key={folder.urlToken} size="sm">
            <CardHeader>
              <CardTitle className="text-base">{folder.displayName}</CardTitle>
              <CardDescription>
                {folder.description || "没有简介。"}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                <Badge variant="outline">{folder.isPublic ? "公开" : "私密"}</Badge>
                <Badge variant="secondary">{folder.itemCount} 条</Badge>
                {folder.empty && <Badge variant="outline">空收藏夹</Badge>}
                {folder.readError && <Badge variant="destructive">没读完</Badge>}
                {folder.duplicateTitle && <Badge variant="secondary">同名分开</Badge>}
                {folder.nameFlag.flagged && <Badge variant="destructive">名称不符</Badge>}
              </div>
              {folder.nameFlag.flagged && (
                <p className="text-xs leading-5 text-muted-foreground">{folder.nameFlag.reason}</p>
              )}
              {folder.readError && <p className="text-xs text-destructive">{folder.readError}</p>}
              <p className="font-mono text-xs text-muted-foreground">UrlToken {folder.urlToken}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => onOpen(folder.urlToken)}>
                看里面的条目
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
