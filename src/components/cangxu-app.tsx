"use client";

import { useState } from "react";

import { EntriesView } from "@/components/entries-view";
import { FoldersView } from "@/components/folders-view";
import { GraphView } from "@/components/graph-view";
import { LogicView } from "@/components/logic-view";
import { TreeView } from "@/components/tree-view";
import type { HierarchyResult, LibrarySnapshot } from "@/lib/types";

type Section = "folders" | "entries" | "tree" | "logic";

const SECTIONS: { id: Section; label: string }[] = [
  { id: "folders", label: "收藏夹" },
  { id: "entries", label: "条目" },
  { id: "tree", label: "层级结构" },
  { id: "logic", label: "逻辑链" },
];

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

function toggleAppearance() {
  const root = document.documentElement;
  const next = root.dataset.mode === "dark" ? "light" : "dark";
  root.dataset.mode = next;
  localStorage.setItem("cangxu-appearance", next);
}

export function CangxuApp() {
  const [key, setKey] = useState("");
  const [started, setStarted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [library, setLibrary] = useState<LibrarySnapshot | null>(null);
  const [hierarchy, setHierarchy] = useState<HierarchyResult | null>(null);
  const [hierarchyError, setHierarchyError] = useState<string | null>(null);
  const [section, setSection] = useState<Section>("folders");
  const [graphOpen, setGraphOpen] = useState(false);

  async function loadLibrary(source: "auto" | "fixture", refresh: boolean) {
    const params = new URLSearchParams();
    if (refresh) params.set("refresh", "1");
    if (source === "fixture") params.set("source", "fixture");
    const suffix = params.size ? `?${params.toString()}` : "";
    const libraryResult = await readJson(await fetch(`/api/library${suffix}`, { cache: "no-store" }));
    if (!libraryResult.ok) {
      setStarted(false);
      setError(errorFrom(libraryResult.data, "读取失败。"));
      return;
    }
    setLibrary(libraryResult.data as LibrarySnapshot);
    setStarted(true);
    setError(null);
    const hierarchyResult = await readJson(await fetch(`/api/hierarchy${suffix}`, { cache: "no-store" }));
    if (!hierarchyResult.ok) {
      setHierarchy(null);
      setHierarchyError(errorFrom(hierarchyResult.data, "层级没有整理出来。"));
      return;
    }
    setHierarchy(hierarchyResult.data as HierarchyResult);
    setHierarchyError(null);
  }

  async function start(source: "auto" | "fixture") {
    setLoading(true);
    setError(null);
    try {
      if (source === "auto") {
        const session = await readJson(
          await fetch("/api/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ key }),
          }),
        );
        setKey("");
        if (!session.ok) {
          setError(errorFrom(session.data, "密钥没有记下。"));
          return;
        }
      }
      await loadLibrary(source, false);
    } catch {
      setError("页面没有连上本地接口。");
    } finally {
      setLoading(false);
    }
  }

  async function clearKey() {
    await fetch("/api/session", { method: "DELETE" });
    setKey("");
    setStarted(false);
    setLibrary(null);
    setHierarchy(null);
    setGraphOpen(false);
    setError(null);
  }

  const sectionLabel = SECTIONS.find((entry) => entry.id === section)?.label ?? "";

  return (
    <div className="min-h-full px-3 py-4 sm:px-6 sm:py-8">
      <div className="frame mx-auto flex min-h-[calc(100vh-2.5rem)] w-full max-w-5xl flex-col px-5 py-6 sm:min-h-[calc(100vh-4rem)] sm:px-10 sm:py-8">
        {!started && (
          <main className="flex flex-1 flex-col">
            <div className="flex justify-end">
              <button type="button" className="text-sm text-[var(--muted)]" onClick={toggleAppearance}>
                深浅
              </button>
            </div>
            <div className="flex flex-1 flex-col items-center justify-center pb-16">
              <h1 className="brand-name text-5xl sm:text-6xl">藏序</h1>
              <p className="mt-4 text-sm text-[var(--muted)]">收藏已经很多，缺的是顺序。</p>
              <form
                className="mt-14 flex w-full max-w-md flex-col gap-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void start("auto");
                }}
              >
                <label className="sr-only" htmlFor="access-key">
                  请输入你的 API key
                </label>
                <input
                  id="access-key"
                  type="password"
                  autoComplete="off"
                  value={key}
                  placeholder="请输入你的 API key"
                  onChange={(event) => setKey(event.target.value)}
                  className="h-12 rounded-2xl border border-[var(--ink)] bg-transparent px-4 text-sm outline-none"
                />
                <button type="submit" disabled={loading} className="h-12 rounded-2xl border border-[var(--ink)] text-base">
                  {loading ? "正在呈现…" : "开始呈现"}
                </button>
              </form>
              {error && (
                <div className="mt-6 max-w-md text-center text-sm" role="alert">
                  <p className="text-[var(--destructive)]">{error}</p>
                  <button type="button" className="mt-3 text-[var(--muted)] underline-offset-2 hover:underline" onClick={() => void start("fixture")}>
                    用本地样例预览
                  </button>
                </div>
              )}
            </div>
          </main>
        )}

        {started && library && (
          <div className="flex min-h-0 flex-1 flex-col">
            <header className="flex items-start justify-between gap-4">
              <button type="button" className="brand-name text-2xl" onClick={() => setStarted(false)}>
                藏序
              </button>
              <div className="flex items-center gap-4 text-sm text-[var(--muted)]">
                <button type="button" onClick={() => void clearKey()}>
                  清除本次密钥
                </button>
                <button type="button" onClick={toggleAppearance}>
                  深浅
                </button>
              </div>
            </header>
            <nav className="mt-8 flex flex-wrap gap-2">
              {SECTIONS.map((entry) => (
                <button key={entry.id} type="button" className="pill" aria-pressed={section === entry.id} onClick={() => setSection(entry.id)}>
                  {entry.label}
                </button>
              ))}
            </nav>
            <section className="relative mt-8 flex min-h-0 flex-1 flex-col">
              <div className="mb-6 flex items-start justify-between gap-4">
                <div>
                  <h1 className="text-lg font-medium">{sectionLabel}</h1>
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    {library.folders.length} 个收藏夹 · {library.fullItemCount} 条内容 · {library.mode === "live" ? "已授权账号" : "本地样例"}
                    {hierarchy ? ` · ${hierarchy.label}` : ""}
                  </p>
                </div>
                <button type="button" className="pill shrink-0" onClick={() => setGraphOpen(true)}>
                  知识图谱
                </button>
              </div>
              <div className="min-h-0 flex-1">
                {section === "folders" && <FoldersView library={library} hierarchy={hierarchy} />}
                {section === "entries" && <EntriesView library={library} />}
                {section === "tree" && <TreeView library={library} hierarchy={hierarchy} error={hierarchyError} />}
                {section === "logic" && <LogicView library={library} hierarchy={hierarchy} error={hierarchyError} />}
              </div>
              {graphOpen && (
                <div className="absolute inset-0 z-10 flex flex-col bg-[var(--panel)]">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-sm text-[var(--muted)]">由已经读到的收藏夹、条目和层级连成。可缩放，可拖动。</p>
                    <button type="button" className="pill" onClick={() => setGraphOpen(false)}>
                      关闭
                    </button>
                  </div>
                  <GraphView library={library} hierarchy={hierarchy} />
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
