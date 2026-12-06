export function Pager({
  page,
  pageCount,
  onPage,
}: {
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
}) {
  const safeCount = Math.max(1, pageCount);
  const safePage = Math.min(Math.max(0, page), safeCount - 1);
  return (
    <nav className="mt-4 flex items-center justify-center gap-3 text-sm" aria-label="翻页">
      <button
        type="button"
        className="tap rounded border border-[var(--line)] px-3 py-1 disabled:opacity-40"
        disabled={safePage <= 0}
        onClick={() => onPage(safePage - 1)}
      >
        上一页
      </button>
      <span className="text-[var(--muted)]">
        第 {safePage + 1} / {safeCount} 页
      </span>
      <button
        type="button"
        className="tap rounded border border-[var(--line)] px-3 py-1 disabled:opacity-40"
        disabled={safePage >= safeCount - 1}
        onClick={() => onPage(safePage + 1)}
      >
        下一页
      </button>
    </nav>
  );
}
