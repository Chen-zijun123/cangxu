export function FullscreenToggle({ full, onToggle, className = "" }: { full: boolean; onToggle: () => void; className?: string }) {
  const label = full ? "退出全屏" : "全屏";
  return (
    <button
      type="button"
      className={`tap grid h-8 w-8 place-items-center rounded-md border border-[var(--press)] bg-[var(--panel)] text-[var(--press)] ${className}`}
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
    >
      <svg width="15" height="15" viewBox="0 0 15 15" aria-hidden="true">
        {full ? (
          <path d="M6 2.5v3.2H2.8M9 2.5v3.2h3.2M6 12.5V9.3H2.8M9 12.5V9.3h3.2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        ) : (
          <path d="M2.5 6V2.5H6M9 2.5h3.5V6M2.5 9v3.5H6M12.5 9v3.5H9" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        )}
      </svg>
    </button>
  );
}
