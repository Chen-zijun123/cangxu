"use client";

import { useEffect, useState } from "react";

import { FolderList } from "@/components/folder-list";
import { HierarchyView } from "@/components/hierarchy-view";
import { ItemList } from "@/components/item-list";
import { TimelineView } from "@/components/timeline-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { HierarchyResult, LibrarySnapshot } from "@/lib/types";

async function readJson(response: Response): Promise<{ ok: boolean; data: unknown }> {
  const data = (await response.json().catch(() => ({}))) as unknown;
  return { ok: response.ok, data };
}

function errorFrom(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "error" in data && typeof data.error === "string" && data.error.trim()) {
    return data.error;
  }
  return fallback;
}

export function CangxuApp() {
  const [library, setLibrary] = useState<LibrarySnapshot | null>(null);
  const [hierarchy, setHierarchy] = useState<HierarchyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hierarchyError, setHierarchyError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("folders");
  const [folderToken, setFolderToken] = useState("all");
  const [query, setQuery] = useState("");

  async function load(refresh: boolean) {
    setLoading(true);
    setError(null);
    const suffix = refresh ? "?refresh=1" : "";
    try {
      const libraryResult = await readJson(await fetch(`/api/library${suffix}`, { cache: "no-store" }));
      if (!libraryResult.ok) {
        setError(errorFrom(libraryResult.data, "读取失败。"));
        return;
      }
      setLibrary(libraryResult.data as LibrarySnapshot);
      setHierarchyError(null);
      const hierarchyResult = await readJson(await fetch("/api/hierarchy", { cache: "no-store" }));
      if (!hierarchyResult.ok) {
        setHierarchy(null);
        setHierarchyError(errorFrom(hierarchyResult.data, "主题整理失败。"));
        return;
      }
      setHierarchy(hierarchyResult.data as HierarchyResult);
    } catch {
      setError("页面没有连上本地接口。");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function openFolder(token: string) {
    setFolderToken(token);
    setQuery("");
    setTab("items");
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      <header className="space-y-4 border-b border-border pb-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <p className="text-sm tracking-widest text-primary">CANGXU</p>
            <h1 className="text-3xl font-medium tracking-tight">藏序</h1>
            <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
              只读当前已授权账号自己的知乎收藏夹。主题逻辑链和收藏时间线分成两个视图，不会合成一棵总树。
            </p>
          </div>
          <Button type="button" disabled={loading} onClick={() => void load(true)}>
            {loading ? "正在读取…" : "读取当前已授权账号"}
          </Button>
        </div>
        {library && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant={library.mode === "live" ? "default" : "secondary"}>
              {library.mode === "live" ? "已授权账号" : "离线示例"}
            </Badge>
            <span>收藏夹 {library.folders.length}</span>
            <span>唯一内容 {library.fullItemCount}</span>
            <span>收藏记录 {library.membershipCount}</span>
            <span>{library.mode === "fixture" ? "样例未含近期接口" : `近期接口 ${library.recentCollectionCount}`}</span>
          </div>
        )}
      </header>

      {error && (
        <p className="rounded-lg border border-destructive/30 bg-card px-3 py-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      {loading && !library && <p className="text-sm text-muted-foreground">正在读取收藏夹…</p>}

      {library && (
        <>
          <details className="rounded-lg border border-border bg-card px-3 py-2 text-sm">
            <summary className="cursor-pointer font-medium">这次读取的说明</summary>
            <p className="mt-2 leading-6 text-muted-foreground">{library.recentOnlyNote}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
              {library.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </details>

          <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
            <TabsList className="h-auto w-full flex-wrap justify-start">
              <TabsTrigger className="h-8 flex-none px-3" value="folders">
                收藏夹
              </TabsTrigger>
              <TabsTrigger className="h-8 flex-none px-3" value="items">
                条目
              </TabsTrigger>
              <TabsTrigger className="h-8 flex-none px-3" value="hierarchy">
                主题与逻辑链
              </TabsTrigger>
              <TabsTrigger className="h-8 flex-none px-3" value="timeline">
                时间线
              </TabsTrigger>
            </TabsList>
            <TabsContent value="folders" className="pt-2">
              <FolderList folders={library.folders} onOpen={openFolder} />
            </TabsContent>
            <TabsContent value="items" className="pt-2">
              <ItemList
                folders={library.folders}
                items={library.items}
                folderToken={folderToken}
                query={query}
                onFolderToken={setFolderToken}
                onQuery={setQuery}
              />
            </TabsContent>
            <TabsContent value="hierarchy" className="pt-2">
              <HierarchyView library={library} hierarchy={hierarchy} error={hierarchyError} />
            </TabsContent>
            <TabsContent value="timeline" className="pt-2">
              <TimelineView library={library} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </main>
  );
}
