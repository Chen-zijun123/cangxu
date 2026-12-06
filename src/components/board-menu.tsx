"use client";

export function BoardMenu({
  x,
  y,
  onClose,
  children,
}: {
  x: number;
  y: number;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const left = Math.max(8, Math.min(x, window.innerWidth - 248));
  const top = Math.max(8, Math.min(y, window.innerHeight - 320));
  return (
    <>
      <button type="button" className="fixed inset-0 z-[70] cursor-default" aria-label="关闭菜单" onClick={onClose} />
      <div
        data-board-menu
        role="menu"
        className="fixed z-[80] w-56 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3 text-sm shadow-lg"
        style={{ left, top }}
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </>
  );
}
