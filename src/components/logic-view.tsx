import type { HierarchyResult, LibrarySnapshot } from "@/lib/types";

export function LogicView({
  library,
  hierarchy,
  error,
}: {
  library: LibrarySnapshot;
  hierarchy: HierarchyResult | null;
  error: string | null;
}) {
  if (error) return <p className="text-sm text-[var(--destructive)]">{error}</p>;
  if (!hierarchy) return <p className="text-sm text-[var(--muted)]">逻辑链还没有整理出来。</p>;

  const folderName = (token: string) => library.folders.find((folder) => folder.urlToken === token)?.displayName ?? token;
  const chains = hierarchy.topics.filter((topic) => topic.relation === "sequence" || topic.relation === "ladder");
  const related = hierarchy.topics.filter((topic) => topic.relation === "related");
  const parallel = hierarchy.topics.filter((topic) => topic.relation === "parallel");

  return (
    <div className="max-w-xl space-y-10">
      <p className="text-sm text-[var(--muted)]">{hierarchy.label}。竖着走的是先后，不是目录树，也不按收藏时间。</p>
      {chains.map((topic) => (
        <section key={topic.id}>
          <h2 className="text-base font-medium">{topic.title}</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">{topic.summary}</p>
          <ol className="mt-5 space-y-0 border-l border-[var(--line)] pl-5">
            {topic.chain.map((step, index) => (
              <li key={`${step.stage}-${step.title}`} className="relative pb-6">
                <span className="absolute top-1.5 -left-[1.45rem] size-2.5 rounded-full border border-[var(--ink)] bg-[var(--panel)]" />
                <p className="text-xs text-[var(--muted)]">
                  {index + 1} · {step.stage}
                </p>
                <p className="mt-0.5 font-medium">{step.folderToken ? folderName(step.folderToken) : step.title}</p>
                <p className="mt-1 text-sm leading-6 text-[var(--muted)]">{step.note}</p>
              </li>
            ))}
          </ol>
          {topic.asideItemIds.length > 0 && (
            <p className="text-sm text-[var(--muted)]">
              旁支先放着：
              {topic.asideItemIds
                .map((id) => library.items.find((item) => item.id === id)?.title)
                .filter(Boolean)
                .join("、")}
            </p>
          )}
          {topic.notes.map((note) => (
            <p key={note} className="mt-2 text-sm leading-6 text-[var(--muted)]">
              {note}
            </p>
          ))}
        </section>
      ))}
      {related.map((topic) => (
        <section key={topic.id}>
          <h2 className="text-base font-medium">{topic.title}</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">{topic.summary}</p>
          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
            {topic.folderTokens.map((token, index) => (
              <span key={token} className="contents">
                {index > 0 && <span className="text-[var(--muted)]">相邻</span>}
                <span className="rounded-full border border-[var(--line)] px-3 py-1">{folderName(token)}</span>
              </span>
            ))}
          </div>
        </section>
      ))}
      {parallel.map((topic) => (
        <section key={topic.id}>
          <h2 className="text-base font-medium">{topic.title}</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">{topic.summary}</p>
          <div className="mt-3 flex flex-wrap gap-2 text-sm">
            {topic.folderTokens.map((token) => (
              <span key={token} className="rounded-full border border-[var(--line)] px-3 py-1">
                {folderName(token)}
              </span>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
