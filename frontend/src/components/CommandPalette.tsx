import { Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Kbd } from "./ui";

export interface PaletteAction {
  id: string;
  label: string;
  hint?: string;
  group: string;
  icon: React.ReactNode;
  keywords?: string;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  actions: PaletteAction[];
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter((action) =>
      `${action.label} ${action.hint || ""} ${action.keywords || ""} ${action.group}`.toLowerCase().includes(q),
    );
  }, [actions, query]);

  useEffect(() => {
    setActive((current) => Math.min(current, Math.max(0, filtered.length - 1)));
  }, [filtered.length]);

  if (!open) return null;

  const run = (action: PaletteAction | undefined) => {
    if (!action) return;
    onClose();
    window.setTimeout(() => action.run(), 20);
  };

  return (
    <>
      <div className="palette-overlay" onMouseDown={onClose} />
      <div
        className="palette-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActive((value) => (filtered.length ? (value + 1) % filtered.length : 0));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((value) => (filtered.length ? (value - 1 + filtered.length) % filtered.length : 0));
          } else if (event.key === "Enter") {
            event.preventDefault();
            run(filtered[active]);
          } else if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
      >
        <div className="flex items-center gap-3 border-b border-line px-4 py-3.5">
          <Search size={16} className="text-dim" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Jump to a page or run an action..."
            className="flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-dim"
            aria-label="Search commands"
          />
          <Kbd>Esc</Kbd>
        </div>
        <div className="max-h-[min(420px,55vh)] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="px-3 py-8 text-center text-[12.5px] text-muted">
              Nothing matches "{query}".
            </div>
          ) : (
            filtered.map((action, index) => (
              <div key={action.id}>
                {(index === 0 || filtered[index - 1].group !== action.group) && (
                  <div className="eyebrow px-2.5 pb-1 pt-2.5 first:pt-1">{action.group}</div>
                )}
                <button
                  type="button"
                  className="command-item"
                  data-active={index === active}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => run(action)}
                >
                  <span className="command-icon grid h-7 w-7 place-items-center rounded-lg border border-line bg-bg-raised text-muted">
                    {action.icon}
                  </span>
                  <span className="flex-1 font-medium">{action.label}</span>
                  {action.hint ? <span className="text-[11px] text-dim">{action.hint}</span> : null}
                </button>
              </div>
            ))
          )}
        </div>
        <div className="flex items-center gap-3 border-t border-line px-4 py-2 text-[10.5px] text-dim">
          <span className="flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> move
          </span>
          <span className="flex items-center gap-1">
            <Kbd>Enter</Kbd> run
          </span>
          <span className="ml-auto">{filtered.length} actions</span>
        </div>
      </div>
    </>
  );
}
