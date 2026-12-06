"use client";

import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import type { HierarchyResult, LibraryItem, LibrarySnapshot, TopicNode } from "@/lib/types";

function itemsInFolder(library: LibrarySnapshot, token: string): LibraryItem[] {
  return library.items.filter((item) => item.memberships.some((membership) => membership.folderToken === token));
}

function TopicBody({ topic, library }: { topic: TopicNode; library: LibrarySnapshot }) {
  const folderName = (token: string) => library.folders.find((folder) => folder.urlToken === token)?.displayName ?? token;

  if (topic.relation === "related") {
    const [left, right] = topic.folderTokens;
    const shared =
      left && right
        ? library.items.filter(
            (item) =>
              item.memberships.some((membership) => membership.folderToken === left) &&
              item.memberships.some((membership) => membership.folderToken === right),
          )
        : [];
    return (
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          {topic.folderTokens.map((token) => (
            <div key={token} className="rounded-lg border border-border px-3 py-3">
              <p className="font-medium">{folderName(token)}</p>
              <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                {itemsInFolder(library, token).map((item) => (
                  <li key={item.id}>{item.title}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          两边都有的条目：{shared.length > 0 ? shared.map((item) => item.title).join("、") : "没有"}。重叠只说明相邻，不说明先后。
        </p>
      </div>
    );
  }

  if (topic.relation === "parallel") {
    return (
      <ul className="grid gap-2 sm:grid-cols-2">
        {topic.folderTokens.map((token) => {
          const folder = library.folders.find((entry) => entry.urlToken === token);
          return (
            <li key={token} className="rounded-lg border border-border px-3 py-3 text-sm">
              <p className="font-medium">{folder?.displayName ?? token}</p>
              <p className="text-muted-foreground">{folder?.empty ? "空收藏夹，不进入步骤。" : `${folder?.itemCount ?? 0} 条，与其他生活夹并列。`}</p>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <ol className="space-y-0">
      {topic.chain.map((step, index) => (
        <li key={`${step.stage}-${step.title}`} className="relative pb-5 pl-8">
          {index < topic.chain.length - 1 && <span className="absolute top-6 bottom-0 left-[11px] w-px bg-border" />}
          <span className="absolute top-0.5 left-0 flex size-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
            {index + 1}
          </span>
          <p className="text-xs text-primary">{step.stage}</p>
          <p className="font-medium leading-6">{step.title}</p>
          <p className="text-sm leading-6 text-muted-foreground">{step.note}</p>
          {step.folderToken && (
            <ul className="mt-1 space-y-1 text-sm text-muted-foreground">
              {itemsInFolder(library, step.folderToken).map((item) => (
                <li key={item.id}>{item.title}</li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}

export function HierarchyView({
  library,
  hierarchy,
  error,
}: {
  library: LibrarySnapshot;
  hierarchy: HierarchyResult | null;
  error: string | null;
}) {
  const [topicId, setTopicId] = useState<string | null>(null);
  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!hierarchy) return <p className="text-sm text-muted-foreground">正在整理主题…</p>;

  const topic = hierarchy.topics.find((entry) => entry.id === (topicId ?? hierarchy.topics[0]?.id)) ?? null;
  const folderName = (token: string) => library.folders.find((folder) => folder.urlToken === token)?.displayName ?? token;
  const itemTitle = (id: string) => library.items.find((item) => item.id === id)?.title ?? id;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-card px-3 py-3 text-sm leading-6">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <Badge variant={hierarchy.source === "llm" ? "default" : "secondary"}>{hierarchy.label}</Badge>
        </div>
        <p>{hierarchy.disclaimer}</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <div className="flex gap-2 overflow-x-auto lg:flex-col">
          {hierarchy.topics.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => setTopicId(entry.id)}
              className={`shrink-0 rounded-lg border px-3 py-2 text-left text-sm ${
                topic?.id === entry.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"
              }`}
            >
              {entry.title}
              <span className="mt-0.5 block text-xs opacity-80">{entry.relationLabel}</span>
            </button>
          ))}
        </div>
        {topic && (
          <div className="space-y-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-medium">{topic.title}</h2>
                <Badge variant="outline">{topic.relationLabel}</Badge>
              </div>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{topic.summary}</p>
            </div>
            {topic.chain.length === 0 && topic.relation !== "related" && topic.relation !== "parallel" ? (
              <p className="text-sm text-muted-foreground">这一组没有排成链。</p>
            ) : (
              <TopicBody topic={topic} library={library} />
            )}
            {topic.notes.map((note) => (
              <p key={note} className="rounded-lg bg-muted px-3 py-2 text-sm leading-6 text-muted-foreground">
                {note}
              </p>
            ))}
            {topic.asideItemIds.length > 0 && (
              <div>
                <h3 className="text-sm font-medium">旁支，不硬塞进阶梯</h3>
                <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                  {topic.asideItemIds.map((id) => (
                    <li key={id}>{itemTitle(id)}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      <section className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-card px-3 py-3 text-sm">
          <h3 className="font-medium">空收藏夹</h3>
          {hierarchy.emptyFolderTokens.length === 0 ? (
            <p className="mt-1 text-muted-foreground">没有空收藏夹。</p>
          ) : (
            <ul className="mt-1 space-y-1 text-muted-foreground">
              {hierarchy.emptyFolderTokens.map((token) => (
                <li key={token}>{folderName(token)} 不进入逻辑链。</li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-lg border border-border bg-card px-3 py-3 text-sm">
          <h3 className="font-medium">未归类 / 名实不符</h3>
          <ul className="mt-1 space-y-2 text-muted-foreground">
            {hierarchy.flaggedFolderTokens.map((token) => {
              const folder = library.folders.find((entry) => entry.urlToken === token);
              return (
                <li key={token}>
                  {folder?.displayName ?? token}
                  {folder?.nameFlag.reason ? `。${folder.nameFlag.reason}` : ""}
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </div>
  );
}
