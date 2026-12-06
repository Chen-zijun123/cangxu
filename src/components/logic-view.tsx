"use client";

import { useMemo, useState, useSyncExternalStore } from "react";

import { LogicCanvas, ChainThumb } from "@/components/logic-canvas";
import { includesText, SearchField } from "@/components/search-field";
import { EMPTY_LOGIC, LOGIC_KEY, readLogic, subscribeKey, uid, writeLogic, type LogicBoard, type LogicChain } from "@/lib/board-store";
import type { HierarchyResult, LibrarySnapshot } from "@/lib/types";

function subscribeLogic(onChange: () => void) {
  return subscribeKey(LOGIC_KEY, onChange);
}

function useLogicBoard() {
  return useSyncExternalStore(subscribeLogic, readLogic, () => EMPTY_LOGIC);
}

export function LogicView({
  library,
  hierarchy,
  error,
}: {
  library: LibrarySnapshot;
  hierarchy: HierarchyResult | null;
  error: string | null;
}) {
  void hierarchy;
  void error;
  const board = useLogicBoard();
  const [query, setQuery] = useState("");
  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>({});
  const [openChains, setOpenChains] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<string>("");
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [templateText, setTemplateText] = useState("");
  const [editingTemplate, setEditingTemplate] = useState("");
  const [renaming, setRenaming] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [note, setNote] = useState(library.llmConfigured ? "模型可用" : "未调用模型。可以手动新建，生成暂不可用。");
  const [busy, setBusy] = useState(false);

  const visibleFolders = useMemo(
    () => board.folders.filter((folder) => includesText(folder.name, query) || board.chains.some((chain) => chain.folderId === folder.id && (includesText(chain.title, query) || includesText(chain.summary, query)))),
    [board, query],
  );
  const loose = board.chains.filter((chain) => !chain.folderId && (includesText(chain.title, query) || includesText(chain.summary, query)));

  function save(next: LogicBoard) {
    writeLogic(next);
  }

  function createFolder() {
    const folder = { id: uid("f"), name: "新文件夹" };
    save({ ...board, folders: [...board.folders, folder] });
    setOpenFolders((current) => ({ ...current, [folder.id]: true }));
    setRenaming(folder.id);
    setRenameValue(folder.name);
  }

  function createChain(folderId = "") {
    const chain: LogicChain = { id: uid("c"), folderId, title: "新逻辑链", summary: "", nodes: [], edges: [] };
    save({ ...board, chains: [...board.chains, chain] });
    setOpenChains((current) => ({ ...current, [chain.id]: true }));
  }

  function rename(id: string) {
    const name = renameValue.trim();
    if (!name) return;
    save({
      ...board,
      folders: board.folders.map((folder) => (folder.id === id ? { ...folder, name } : folder)),
      chains: board.chains.map((chain) => (chain.id === id ? { ...chain, title: name } : chain)),
    });
    setRenaming("");
  }

  async function generate(template = "") {
    if (!library.llmConfigured) {
      setNote("未调用模型。可以手动新建，生成暂不可用。");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/logic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "logic", template }),
      });
      const data = (await response.json()) as { label?: string; chain?: { title?: string; summary?: string; nodes?: { ref?: string }[]; edges?: { from?: string; to?: string }[] } | null };
      setNote(data.label || "未生成");
      const raw = data.chain;
      if (!raw?.nodes || raw.nodes.length < 2) return;
      const nodes: LogicChain["nodes"] = [];
      const byRef = new Map<string, string>();
      raw.nodes.forEach((node, index) => {
        const item = library.items.find((entry) => entry.id === node.ref);
        if (!item || !node.ref) return;
        const id = uid("n");
        nodes.push({ id, x: 48 + index * 220, y: 72, title: item.title, note: "", kind: "item", ref: item.id, url: item.url });
        byRef.set(node.ref, id);
      });
      const edges: LogicChain["edges"] = [];
      for (const edge of raw.edges ?? []) {
        const from = byRef.get(edge.from ?? "");
        const to = byRef.get(edge.to ?? "");
        if (!from || !to) continue;
        edges.push({ id: uid("e"), from, to, fromPort: "right", toPort: "left", note: "" });
      }
      const chain: LogicChain = { id: uid("c"), folderId: "", title: raw.title || "模型整理的一条链", summary: raw.summary || "", nodes, edges };
      save({ ...board, chains: [...board.chains, chain] });
      setTemplatesOpen(false);
    } catch {
      setNote("模型调用失败，未生成");
    } finally {
      setBusy(false);
    }
  }

  const editingChain = board.chains.find((chain) => chain.id === editing);
  if (editingChain) {
    return (
      <LogicCanvas
        library={library}
        chain={editingChain}
        onBack={() => setEditing("")}
        onSave={(chain) => {
          save({ ...board, chains: board.chains.map((entry) => (entry.id === chain.id ? chain : entry)) });
          setEditing("");
        }}
      />
    );
  }

  function ChainRow({ chain }: { chain: LogicChain }) {
    const expanded = Boolean(openChains[chain.id]);
    return (
      <li className="rounded-2xl border border-[var(--line)]">
        <div className="flex flex-wrap items-center gap-2 px-3 py-2">
          <button type="button" className="min-w-0 flex-1 truncate text-left text-sm" onClick={() => setOpenChains((current) => ({ ...current, [chain.id]: !expanded }))}>
            {expanded ? "▾" : "▸"} {renaming === chain.id ? "" : chain.title}
          </button>
          {renaming === chain.id ? (
            <input value={renameValue} onChange={(event) => setRenameValue(event.target.value)} onBlur={() => rename(chain.id)} className="h-8 rounded-lg border border-[var(--line)] bg-transparent px-2 text-sm" />
          ) : null}
          <button type="button" className="tap rounded px-2 py-1 text-xs" onClick={() => setEditing(chain.id)}>
            编辑
          </button>
          <button
            type="button"
            className="tap rounded px-2 py-1 text-xs"
            onClick={() => {
              setRenaming(chain.id);
              setRenameValue(chain.title);
            }}
          >
            改名
          </button>
          <button type="button" className="tap rounded px-2 py-1 text-xs text-[var(--muted)]" onClick={() => save({ ...board, chains: board.chains.filter((entry) => entry.id !== chain.id) })}>
            删除
          </button>
        </div>
        {expanded && (
          <div className="flex items-start gap-3 border-t border-[var(--line)] px-3 py-3">
            <ChainThumb chain={chain} />
            <p className="text-sm leading-6 text-[var(--muted)]">{chain.summary.trim() || "还没有摘要。"}</p>
          </div>
        )}
      </li>
    );
  }

  return (
    <div className="module flex flex-1 flex-col rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
      <SearchField value={query} onChange={setQuery} />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="pill" onClick={createFolder}>
          新建文件夹
        </button>
        <button type="button" className="pill" onClick={() => createChain()}>
          新建逻辑链
        </button>
        <button type="button" className="pill" disabled={!library.llmConfigured || busy} onClick={() => void generate()}>
          {busy ? "生成中…" : "生成"}
        </button>
        <button type="button" className="pill" onClick={() => setTemplatesOpen(true)}>
          模板
        </button>
        <span className="text-xs text-[var(--muted)]">{note}</span>
      </div>
      <ul className="mt-4 space-y-3">
        {visibleFolders.map((folder) => {
          const expanded = openFolders[folder.id] !== false;
          const chains = board.chains.filter((chain) => chain.folderId === folder.id && (includesText(folder.name, query) || includesText(chain.title, query) || includesText(chain.summary, query)));
          return (
            <li key={folder.id} className="rounded-2xl border border-[var(--line)]">
              <div className="flex flex-wrap items-center gap-2 px-3 py-2">
                <button type="button" className="min-w-0 flex-1 text-left text-sm font-medium" onClick={() => setOpenFolders((current) => ({ ...current, [folder.id]: !expanded }))}>
                  {expanded ? "▾" : "▸"} {renaming === folder.id ? "" : folder.name}
                </button>
                {renaming === folder.id ? (
                  <input value={renameValue} onChange={(event) => setRenameValue(event.target.value)} onBlur={() => rename(folder.id)} className="h-8 rounded-lg border border-[var(--line)] bg-transparent px-2 text-sm" />
                ) : null}
                <button type="button" className="tap rounded px-2 py-1 text-xs" onClick={() => createChain(folder.id)}>
                  新建逻辑链
                </button>
                <button
                  type="button"
                  className="tap rounded px-2 py-1 text-xs"
                  onClick={() => {
                    setRenaming(folder.id);
                    setRenameValue(folder.name);
                  }}
                >
                  改名
                </button>
                <button
                  type="button"
                  className="tap rounded px-2 py-1 text-xs text-[var(--muted)]"
                  onClick={() => save({ ...board, folders: board.folders.filter((entry) => entry.id !== folder.id), chains: board.chains.map((chain) => (chain.folderId === folder.id ? { ...chain, folderId: "" } : chain)) })}
                >
                  删除
                </button>
              </div>
              {expanded && (
                <ul className="space-y-2 border-t border-[var(--line)] p-3">
                  {chains.map((chain) => (
                    <ChainRow key={chain.id} chain={chain} />
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {(loose.length > 0 || board.folders.length === 0) && (
        <div className="mt-4">
          <p className="text-sm text-[var(--muted)]">未分类</p>
          <ul className="mt-2 space-y-2">
            {loose.map((chain) => (
              <ChainRow key={chain.id} chain={chain} />
            ))}
            {loose.length === 0 && <li className="text-sm text-[var(--muted)]">还没有逻辑链。</li>}
          </ul>
        </div>
      )}
      {templatesOpen && (
        <div className="fixed inset-0 z-40 flex items-start justify-center bg-black/20 p-6" onClick={() => setTemplatesOpen(false)}>
          <div className="module mt-16 w-full max-w-lg rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4" onClick={(event) => event.stopPropagation()} role="dialog" aria-label="模板">
            <div className="flex items-center justify-between">
              <p className="font-medium">模板</p>
              <button type="button" className="tap rounded px-2 py-1 text-sm" onClick={() => setTemplatesOpen(false)}>
                关闭
              </button>
            </div>
            <ul className="mt-3 space-y-2">
              {board.templates.map((template) => (
                <li key={template.id} className="rounded-xl border border-[var(--line)] p-3 text-sm">
                  {editingTemplate === template.id ? (
                    <div className="space-y-2">
                      <input value={templateName} onChange={(event) => setTemplateName(event.target.value)} className="h-9 w-full rounded-lg border border-[var(--line)] bg-transparent px-2" />
                      <textarea value={templateText} onChange={(event) => setTemplateText(event.target.value)} className="h-24 w-full rounded-lg border border-[var(--line)] bg-transparent px-2 py-1" />
                      <button
                        type="button"
                        className="pill"
                        onClick={() => {
                          save({ ...board, templates: board.templates.map((entry) => (entry.id === template.id ? { ...entry, name: templateName.trim() || entry.name, text: templateText } : entry)) });
                          setEditingTemplate("");
                        }}
                      >
                        保存模板
                      </button>
                    </div>
                  ) : (
                    <>
                      <p className="font-medium">{template.name}</p>
                      <p className="mt-1 line-clamp-3 text-[var(--muted)]">{template.text}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="tap rounded px-2 py-1 text-xs"
                          onClick={() => {
                            setEditingTemplate(template.id);
                            setTemplateName(template.name);
                            setTemplateText(template.text);
                          }}
                        >
                          改
                        </button>
                        <button type="button" className="tap rounded px-2 py-1 text-xs" onClick={() => save({ ...board, templates: board.templates.filter((entry) => entry.id !== template.id) })}>
                          删除
                        </button>
                        <button type="button" className="pill" disabled={!library.llmConfigured || busy} onClick={() => void generate(template.text)}>
                          用这个模板生成
                        </button>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-3 space-y-2">
              <input value={editingTemplate ? "" : templateName} placeholder="模板名称" onChange={(event) => setTemplateName(event.target.value)} className="h-9 w-full rounded-lg border border-[var(--line)] bg-transparent px-2 text-sm" />
              <textarea value={editingTemplate ? "" : templateText} placeholder="提示词" onChange={(event) => setTemplateText(event.target.value)} className="h-24 w-full rounded-lg border border-[var(--line)] bg-transparent px-2 py-1 text-sm" />
              <button
                type="button"
                className="pill"
                onClick={() => {
                  const name = templateName.trim();
                  if (!name || editingTemplate) return;
                  save({ ...board, templates: [...board.templates, { id: uid("t"), name, text: templateText }] });
                  setTemplateName("");
                  setTemplateText("");
                }}
              >
                保存为新模板
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
