export function includesText(value: string, query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return value.toLowerCase().includes(needle);
}

export function SearchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <input
      type="search"
      value={value}
      placeholder="搜索"
      aria-label="搜索"
      onChange={(event) => onChange(event.target.value)}
      className="block h-10 w-full max-w-sm rounded-xl border border-[var(--line)] bg-transparent px-3 text-sm outline-none"
    />
  );
}
