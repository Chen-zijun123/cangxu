"use client";

import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatShanghai, formatShanghaiDate } from "@/lib/time";
import type { LibraryItem, LibrarySnapshot, Membership } from "@/lib/types";

type Placed = {
  item: LibraryItem;
  sortKey: number;
};

function earliest(item: LibraryItem): number | null {
  const times = item.memberships.map((membership) => membership.favTime).filter((time): time is number => time != null);
  if (times.length === 0) return null;
  return Math.min(...times);
}

function orderedMemberships(memberships: Membership[], descending: boolean): Membership[] {
  return [...memberships].sort((a, b) => {
    if (a.favTime == null && b.favTime == null) return 0;
    if (a.favTime == null) return 1;
    if (b.favTime == null) return -1;
    return descending ? b.favTime - a.favTime : a.favTime - b.favTime;
  });
}

export function TimelineView({ library }: { library: LibrarySnapshot }) {
  const [descending, setDescending] = useState(false);
  const folderName = (token: string, fallback: string) =>
    library.folders.find((folder) => folder.urlToken === token)?.displayName ?? fallback;

  const placed: Placed[] = [];
  const unknown: LibraryItem[] = [];
  for (const item of library.items) {
    const sortKey = earliest(item);
    if (sortKey == null) unknown.push(item);
    else placed.push({ item, sortKey });
  }
  placed.sort((a, b) => (descending ? b.sortKey - a.sortKey : a.sortKey - b.sortKey));

  const groups: { date: string; events: Placed[] }[] = [];
  for (const event of placed) {
    const date = formatShanghaiDate(event.sortKey);
    const last = groups[groups.length - 1];
    if (last?.date === date) last.events.push(event);
    else groups.push({ date, events: [event] });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-xl text-sm leading-6 text-muted-foreground">
          时间轴只按收藏时间 FavTime 排列，不和主题逻辑链混在一起。同一条内容进了多个收藏夹时，画成分叉，各支保留自己的收藏时间。
        </p>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant={descending ? "outline" : "default"} onClick={() => setDescending(false)}>
            从早到晚
          </Button>
          <Button type="button" size="sm" variant={descending ? "default" : "outline"} onClick={() => setDescending(true)}>
            从晚到早
          </Button>
        </div>
      </div>

      {placed.length === 0 && unknown.length === 0 && (
        <p className="text-sm text-muted-foreground">没有可放上时间线的条目。</p>
      )}

      <div className="space-y-6">
        {groups.map((group) => (
          <section key={group.date}>
            <h2 className="mb-3 text-sm font-medium">{group.date}</h2>
            <ol className="space-y-3">
              {group.events.map(({ item }) => {
                const branches = orderedMemberships(item.memberships, descending);
                const forked = branches.length > 1;
                return (
                  <li key={item.id} className="rounded-xl border border-border bg-card px-3 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {forked && <Badge>分叉</Badge>}
                      <Badge variant="outline">{item.contentTypeLabel}</Badge>
                    </div>
                    <h3 className="mt-1 font-medium leading-6">{item.title}</h3>
                    <p className="text-xs text-muted-foreground">发表时间 {formatShanghai(item.createdAt)}</p>
                    <ul className={`mt-2 space-y-1 text-sm ${forked ? "border-l-2 border-primary pl-3" : ""}`}>
                      {branches.map((membership) => (
                        <li key={membership.folderToken}>
                          {forked ? "一支 · " : "收入 "}
                          {folderName(membership.folderToken, membership.folderTitle)} · {formatShanghai(membership.favTime)}
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>

      {unknown.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-medium">没有收藏时间</h2>
          <ul className="space-y-1 text-sm text-muted-foreground">
            {unknown.map((item) => (
              <li key={item.id}>{item.title}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
