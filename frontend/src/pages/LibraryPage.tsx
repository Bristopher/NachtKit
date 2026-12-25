import {
  ArrowDownToLine,
  Check,
  CheckSquare,
  CircleAlert,
  Compass,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FolderOpen,
  FolderX,
  Globe,
  LayoutGrid,
  Library,
  List,
  Map as MapIcon,
  Power,
  PowerOff,
  Puzzle,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Undo2,
} from "lucide-react";
import { useEffect, useMemo, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import {
  call,
  type LibraryItem,
  type WorkshopDetailsItem,
  type WorkshopLookupResult,
} from "../api";
import { Badge, ConfirmDialog, EmptyState, Skeleton, Spinner, Tip } from "../components/ui";
import { folderHue, formatBytes, formatDate, relativeTime } from "../lib/format";
import type { LibraryTab, PageCtx } from "./types";

const TABS: { id: LibraryTab; label: string }[] = [
  { id: "library", label: "Local library" },
  { id: "cleanup", label: "Workshop cleanup" },
  { id: "downloader", label: "Downloader" },
  { id: "bridge", label: "Workshop button" },
];

function TileArt({
  label,
  kind,
  size = 46,
}: {
  label: string;
  kind: "map" | "mod" | "unknown" | string;
  size?: number;
}) {
  return (
    <span
      className="tile-art"
      style={{ width: size, height: size, "--hue": folderHue(label) } as CSSProperties}
      aria-hidden="true"
    >
      {kind === "map" ? <MapIcon size={size * 0.42} /> : kind === "mod" ? <Puzzle size={size * 0.42} /> : <FileCode2 size={size * 0.42} />}
    </span>
  );
}

function CheckboxButton({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`grid h-[19px] w-[19px] flex-none place-items-center rounded-[6px] border transition-colors press ${
        checked ? "border-accent bg-accent text-[var(--accent-ink)]" : "border-line2 bg-bg-raised hover:border-muted"
      }`}
    >
      <Check size={12} strokeWidth={3} className={checked ? "opacity-100" : "opacity-0"} />
    </button>
  );
}

function LocalItemRow({
  item,
  view,
  onUpdate,
  onToggle,
  onRollback,
  onDelete,
  onOpen,
}: {
  item: LibraryItem;
  view: "grid" | "list";
  onUpdate: (item: LibraryItem) => void;
  onToggle: (item: LibraryItem) => void;
  onRollback: (item: LibraryItem) => void;
  onDelete: (item: LibraryItem) => void;
  onOpen: (item: LibraryItem) => void;
}) {
  const kindLabel = item.kind === "map" ? "Map" : "Mod";
  const meta = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={item.kind === "map" ? "teal" : "accent"}>{kindLabel}</Badge>
        {!item.enabled ? <Badge tone="muted">Disabled</Badge> : null}
        {item.update_available ? <Badge tone="warn">Update available</Badge> : null}
        {item.rollback_available ? <Badge tone="accent">Rollback ready</Badge> : null}
        {item.item_id ? <Badge tone="muted">Workshop {item.item_id}</Badge> : <Badge tone="muted">Local only</Badge>}
      </div>
      <div className="mt-1.5 font-mono text-[10.5px] text-dim">{item.relative_path}</div>
    </>
  );
  const actions = (
    <div className="flex items-center gap-1">
      {item.update_available && item.item_id ? (
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onUpdate(item)}>
          <ArrowDownToLine size={12} /> Update
        </button>
      ) : null}
      {item.rollback_available ? (
        <Tip label="Swap back to the previous saved version">
          <button type="button" className="btn btn-secondary btn-sm" aria-label={`Roll back ${item.title}`} onClick={() => onRollback(item)}>
            <Undo2 size={12} /> Roll back
          </button>
        </Tip>
      ) : null}
      <Tip label={item.enabled ? "Disable and hide from the game (kept on disk)" : "Enable in the game again"}>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          aria-label={`${item.enabled ? "Disable" : "Enable"} ${item.title}`}
          onClick={() => onToggle(item)}
        >
          {item.enabled ? <PowerOff size={15} /> : <Power size={15} className="text-good" />}
        </button>
      </Tip>
      <Tip label="Open folder">
        <button type="button" className="btn btn-ghost btn-icon" aria-label={`Open ${item.title} folder`} onClick={() => onOpen(item)}>
          <FolderOpen size={15} />
        </button>
      </Tip>
      <Tip label="Delete from disk">
        <button type="button" className="btn btn-ghost btn-icon hover:!text-bad" aria-label={`Delete ${item.title}`} onClick={() => onDelete(item)}>
          <Trash2 size={15} />
        </button>
      </Tip>
    </div>
  );

  if (view === "grid") {
    return (
      <div className={`card card-hover !rounded-2xl !p-3.5 ${item.enabled ? "" : "opacity-75"}`}>
        <div className="flex items-start gap-3">
          <TileArt label={item.folder} kind={item.kind} size={54} />
          <div className="min-w-0 flex-1">
            <div className="truncate font-display text-[14.5px] font-semibold tracking-[-0.01em] text-ink">{item.title}</div>
            <div className="mt-1 text-[11.5px] text-muted">
              {formatBytes(item.size_bytes)} · {item.file_count} files · {item.modified ? relativeTime(item.modified) : "unknown date"}
            </div>
            {meta}
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5">{actions}</div>
      </div>
    );
  }

  return (
    <div className={`list-row ${item.enabled ? "" : "opacity-75"}`}>
      <TileArt label={item.folder} kind={item.kind} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13.5px] font-semibold text-ink">{item.title}</div>
        {meta}
      </div>
      <div className="hidden flex-none text-right sm:block">
        <div className="num text-[15px] text-ink">{formatBytes(item.size_bytes)}</div>
        <div className="mt-0.5 text-[10.5px] text-dim">
          {item.file_count} files · {item.modified ? relativeTime(item.modified) : "unknown"}
        </div>
      </div>
      <div className="flex-none">{actions}</div>
    </div>
  );
}

export function LibraryPage({ ctx }: { ctx: PageCtx }) {
  const { state, refreshState, runJob, libraryTab: tab, setLibraryTab: setTab } = ctx;
  const { library, workshop, game } = state;
  const job = state.job.current;
  const jobActive = Boolean(job && (job.state === "running" || job.state === "queued"));

  // Local library controls
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "map" | "mod" | "updates" | "disabled">("all");
  const [sort, setSort] = useState<"recent" | "name" | "size">("recent");
  const [view, setView] = useState<"list" | "grid">("list");
  const [checking, setChecking] = useState(false);

  // Workshop cleanup
  const [details, setDetails] = useState<Record<string, WorkshopDetailsItem>>({});
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [detailsTick, setDetailsTick] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [moveAfterImport, setMoveAfterImport] = useState(false);

  // Downloader
  const [query, setQuery] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<WorkshopLookupResult | null>(null);
  const [browserUrl, setBrowserUrl] = useState("");
  const [openingBrowser, setOpeningBrowser] = useState(false);

  // Bridge
  const [savingScript, setSavingScript] = useState(false);

  const [confirm, setConfirm] = useState<{
    title: string;
    body: ReactNode;
    confirmLabel: string;
    run: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const itemIdsKey = workshop.items.map((item) => item.item_id).join(",");

  useEffect(() => {
    if (tab !== "cleanup" || workshop.items.length === 0) return;
    const ids = workshop.items.map((item) => item.item_id);
    const missing = ids.filter((id) => !(id in details));
    if (missing.length === 0) return;
    let cancelled = false;
    setDetailsLoading(true);
    setDetailsError(null);
    call<Record<string, WorkshopDetailsItem>>("get_workshop_details", ids)
      .then((map) => {
        if (!cancelled) setDetails((prev) => ({ ...prev, ...map }));
      })
      .catch((error) => {
        if (!cancelled) setDetailsError(error instanceof Error ? error.message : "Could not load workshop details");
      })
      .finally(() => {
        if (!cancelled) setDetailsLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, itemIdsKey, detailsTick]);

  useEffect(() => {
    const ids = new Set(workshop.items.map((item) => item.item_id));
    setSelected((prev) => {
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [itemIdsKey, workshop.items]);

  const allItems = useMemo(() => [...library.maps, ...library.mods], [library]);
  const disabledCount = useMemo(() => allItems.filter((item) => !item.enabled).length, [allItems]);
  const lookupListItems: WorkshopDetailsItem[] = !lookupResult
    ? []
    : lookupResult.kind === "item"
      ? [lookupResult.item]
      : lookupResult.kind === "collection"
        ? lookupResult.collection.items
        : lookupResult.items;
  const lookupMissingItems = lookupListItems.filter((item) => !(item.installed || item.tracked));
  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    let items = allItems.filter((item) => {
      if (filter === "map" && item.kind !== "map") return false;
      if (filter === "mod" && item.kind !== "mod") return false;
      if (filter === "updates" && !item.update_available) return false;
      if (filter === "disabled" && item.enabled) return false;
      if (!q) return true;
      return `${item.title} ${item.folder} ${item.relative_path} ${item.item_id || ""}`.toLowerCase().includes(q);
    });
    items = [...items].sort((a, b) => {
      if (sort === "name") return a.title.localeCompare(b.title);
      if (sort === "size") return b.size_bytes - a.size_bytes;
      return (b.modified ? Date.parse(b.modified) : 0) - (a.modified ? Date.parse(a.modified) : 0);
    });
    return items;
  }, [allItems, filter, search, sort]);

  const checkUpdates = async () => {
    setChecking(true);
    try {
      const result = await call<{ checked: number; updates: { title: string }[]; unavailable: string[] }>("check_updates");
      if (result.checked === 0) toast.info("Nothing is tracked yet", { description: "Import or download items to track their workshop updates." });
      else if (result.updates.length === 0) toast.success(`All ${result.checked} tracked items are up to date`);
      else toast.info(`${result.updates.length} update${result.updates.length === 1 ? "" : "s"} available`, { description: result.updates.map((u) => u.title).slice(0, 3).join(", ") });
      await refreshState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not check for updates");
    } finally {
      setChecking(false);
    }
  };

  const askDeleteLocal = (item: LibraryItem) => {
    setConfirm({
      title: `Delete ${item.title} permanently?`,
      body: (
        <>
          This permanently deletes <code className="mono text-[11.5px] text-ink-soft">{item.relative_path}</code> ({formatBytes(item.size_bytes)}).
          {item.item_id ? " Its workshop tracking entry is removed too." : ""} It does not go to the Recycle Bin.
        </>
      ),
      confirmLabel: "Delete permanently",
      run: async () => {
        await call("delete_local_item", item.relative_path, item.enabled);
        toast.success(`${item.title} deleted (${formatBytes(item.size_bytes)} freed)`);
        await refreshState();
      },
    });
  };

  const toggleItem = async (item: LibraryItem) => {
    try {
      await call("toggle_library_item", item.relative_path, !item.enabled);
      toast.success(item.enabled ? `${item.title} disabled` : `${item.title} enabled`, {
        description: item.enabled ? "Moved out of the game folder; still on disk." : "Back in the game folder.",
      });
      await refreshState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not move the item");
    }
  };

  const rollbackItem = (item: LibraryItem) => {
    setConfirm({
      title: `Roll back ${item.title}?`,
      body: (
        <>
          Swaps the current copy in <code className="mono text-[11.5px] text-ink-soft">{item.relative_path}</code> with the
          previous saved version. The copy being replaced is kept as the new rollback, so you can swap back again.
        </>
      ),
      confirmLabel: "Roll back",
      run: async () => {
        await call("rollback_library_item", item.relative_path, item.enabled);
        toast.success(`${item.title} rolled back to the previous version`);
        await refreshState();
      },
    });
  };

  const askDeleteWorkshop = (ids: string[]) => {
    const chosen = workshop.items.filter((item) => ids.includes(item.item_id));
    const bytes = chosen.reduce((sum, item) => sum + item.size_bytes, 0);
    const stillSubscribed = ids.some((id) => workshop.acf_ids.includes(id));
    setConfirm({
      title: `Delete ${chosen.length} workshop leftover${chosen.length === 1 ? "" : "s"}?`,
      body: (
        <>
          This permanently deletes {formatBytes(bytes)} from{" "}
          <code className="mono text-[11.5px] text-ink-soft">steamapps\workshop\content\311210</code>. Anything already imported into
          <code className="mono mx-1 text-[11.5px] text-ink-soft">usermaps</code>/<code className="mono mr-1 text-[11.5px] text-ink-soft">mods</code>
          stays. {stillSubscribed ? "Steam's manifest still lists these subscriptions, so unsubscribe in Steam or they will download again on next launch." : ""}
        </>
      ),
      confirmLabel: "Delete leftovers",
      run: async () => {
        const result = await call<{ count: number; freed_bytes: number }>("delete_workshop_items", ids);
        setSelected(new Set());
        toast.success(`Deleted ${result.count} item${result.count === 1 ? "" : "s"} (${formatBytes(result.freed_bytes)} freed)`);
        await refreshState();
      },
    });
  };

  const importSelected = async (ids: string[]) => {
    if (ids.length === 0) return;
    setSelected(new Set());
    await runJob("workshop_import", { ids, move: moveAfterImport });
  };

  const lookup = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!query.trim()) return;
    setLookupBusy(true);
    setLookupError(null);
    try {
      const result = await call<WorkshopLookupResult>("workshop_lookup", query.trim());
      setLookupResult(result);
    } catch (error) {
      setLookupResult(null);
      setLookupError(error instanceof Error ? error.message : "Lookup failed");
    } finally {
      setLookupBusy(false);
    }
  };

  const downloadLookup = async () => {
    if (!lookupResult || lookupResult.kind !== "item") return;
    await runJob("workshop_download", { item_id: lookupResult.item.id });
  };

  const downloadBatch = async (items: WorkshopDetailsItem[]) => {
    const ids = items.map((item) => item.id);
    if (ids.length === 0) return;
    await runJob("workshop_download_batch", { ids, source: "downloader", skip_existing: true });
  };

  const openWorkshopBrowser = async (url = "") => {
    setOpeningBrowser(true);
    try {
      const result = await call<{ opened: boolean; url: string }>("open_workshop_browser", url);
      toast.success("Workshop browser opened", { description: result.url });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the Workshop browser");
    } finally {
      setOpeningBrowser(false);
    }
  };

  const enableWorkshopBrowser = async () => {
    try {
      await call("save_settings", { workshop_browser_enabled: true });
      await refreshState();
      toast.success("Built-in Workshop browser turned on");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the setting");
    }
  };

  const installUserscript = async () => {
    try {
      await call("open_userscript_install");
      toast.success("Opened the userscript install URL in your browser", { description: "Tampermonkey will ask you to confirm the install." });
      await refreshState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the userscript URL");
    }
  };

  const saveUserscript = async () => {
    setSavingScript(true);
    try {
      const result = await call<{ path: string }>("save_userscript");
      toast.success("Userscript saved", { description: result.path });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the userscript");
    } finally {
      setSavingScript(false);
    }
  };

  const copyUserscript = async () => {
    try {
      const result = await call<{ script: string }>("get_userscript");
      await navigator.clipboard.writeText(result.script);
      toast.success("Userscript copied to clipboard");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not copy the userscript");
    }
  };

  const selectedIds = [...selected].filter((id) => workshop.items.some((i) => i.item_id === id));
  const allSelected = workshop.items.length > 0 && selectedIds.length === workshop.items.length;
  const downloadingId = jobActive && job?.kind === "workshop_download" ? String(job.meta?.item_id || "") : null;

  const cleanupTitle = (item: (typeof workshop.items)[number]) => details[item.item_id]?.title || (detailsLoading ? "" : item.name);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Library</h1>
          <p className="mt-2 max-w-[660px] text-[13.5px] leading-relaxed text-muted">
            Manage maps and mods installed in Black Ops III&apos;s local folders, clean up Workshop leftovers, and download
            Workshop items without subscribing.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void checkUpdates()} disabled={checking || library.tracked_count === 0}>
            {checking ? <Spinner size={13} /> : <RefreshCw size={13} />}
            Check for updates
            {library.updates_available > 0 ? <span className="nav-count !ml-1">{library.updates_available}</span> : null}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="seg" role="tablist" aria-label="Library sections">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className="seg-btn press flex items-center gap-1.5"
              data-active={tab === item.id}
              onClick={() => setTab(item.id)}
            >
              {item.label}
              {item.id === "library" ? (
                <span className="font-mono text-[10px] opacity-70">{library.total_items}</span>
              ) : item.id === "cleanup" ? (
                <span className="font-mono text-[10px] opacity-70">{workshop.count}</span>
              ) : null}
            </button>
          ))}
        </div>
        <div className="text-[11.5px] text-dim">
          {formatBytes(library.total_bytes)} local · {formatBytes(workshop.total_bytes)} workshop leftovers
        </div>
      </div>

      {tab === "library" ? (
        <>
          <div className="card !p-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[220px] flex-1">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
                <input
                  className="input !pl-9"
                  placeholder="Search maps, mods, workshop IDs..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  aria-label="Search local library"
                />
              </div>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: "all", label: `All ${allItems.length}` },
                    { id: "map", label: `Maps ${library.maps.length}` },
                    { id: "mod", label: `Mods ${library.mods.length}` },
                    { id: "updates", label: `Updates ${library.updates_available}` },
                    { id: "disabled", label: `Disabled ${disabledCount}` },
                  ] as const
                ).map((chip) => (
                  <button key={chip.id} type="button" className="chip press" data-active={filter === chip.id} onClick={() => setFilter(chip.id)}>
                    {chip.label}
                  </button>
                ))}
              </div>
              <div className="seg" role="group" aria-label="Sort by">
                {(
                  [
                    { id: "recent", label: "Recent" },
                    { id: "name", label: "Name" },
                    { id: "size", label: "Size" },
                  ] as const
                ).map((option) => (
                  <button key={option.id} type="button" className="seg-btn press" data-active={sort === option.id} onClick={() => setSort(option.id)}>
                    {option.label}
                  </button>
                ))}
              </div>
              <div className="seg" role="group" aria-label="View">
                <Tip label="List view">
                  <button type="button" className="seg-btn press !px-2" data-active={view === "list"} aria-label="List view" onClick={() => setView("list")}>
                    <List size={14} />
                  </button>
                </Tip>
                <Tip label="Grid view">
                  <button type="button" className="seg-btn press !px-2" data-active={view === "grid"} aria-label="Grid view" onClick={() => setView("grid")}>
                    <LayoutGrid size={14} />
                  </button>
                </Tip>
              </div>
            </div>
          </div>

          {visibleItems.length === 0 ? (
            <EmptyState
              icon={<Library size={19} />}
              title={allItems.length === 0 ? "No local maps or mods yet" : "Nothing matches those filters"}
              description={
                allItems.length === 0
                  ? "Import items from the Workshop cleanup tab, or paste a Workshop link in the Downloader. Everything here works without a subscription."
                  : "Try clearing the search or switching the kind filter."
              }
              action={
                allItems.length === 0 ? (
                  <div className="flex items-center justify-center gap-2">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab("downloader")}>
                      <Download size={13} /> Open Downloader
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab("cleanup")}>
                      <FolderX size={13} /> Workshop cleanup
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setSearch("");
                      setFilter("all");
                    }}
                  >
                    Clear filters
                  </button>
                )
              }
            />
          ) : view === "grid" ? (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
              {visibleItems.map((item) => (
                <LocalItemRow
                  key={`${item.relative_path}-${item.enabled ? "on" : "off"}`}
                  item={item}
                  view="grid"
                  onUpdate={(target) => void runJob("update_items", { ids: [target.item_id] })}
                  onToggle={(target) => void toggleItem(target)}
                  onRollback={rollbackItem}
                  onDelete={askDeleteLocal}
                  onOpen={(target) => void call("open_path", target.path).catch((error) => toast.error(String(error)))}
                />
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {visibleItems.map((item) => (
                <LocalItemRow
                  key={`${item.relative_path}-${item.enabled ? "on" : "off"}`}
                  item={item}
                  view="list"
                  onUpdate={(target) => void runJob("update_items", { ids: [target.item_id] })}
                  onToggle={(target) => void toggleItem(target)}
                  onRollback={rollbackItem}
                  onDelete={askDeleteLocal}
                  onOpen={(target) => void call("open_path", target.path).catch((error) => toast.error(String(error)))}
                />
              ))}
            </div>
          )}
        </>
      ) : null}

      {tab === "cleanup" ? (
        <>
          <div className="card">
            <div className="flex flex-wrap items-start gap-4">
              <span className="grid h-11 w-11 flex-none place-items-center rounded-[13px] border border-[var(--accent-line)] bg-[var(--accent-soft)] text-accent">
                <Sparkles size={19} />
              </span>
              <div className="min-w-[260px] flex-1">
                <h2 className="card-title">Use local copies instead of subscriptions</h2>
                <p className="mt-1.5 max-w-[820px] text-[12.5px] leading-relaxed text-muted">
                  Steam subscriptions belong to your account, so every PC downloads them. Import what you want into local
                  folders below, then unsubscribe in Steam: these copies stay, and the laptop stops pulling the rest.
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2 text-[12px] text-ink-soft sm:grid-cols-3">
                  <div className="card-inset flex items-start gap-2 px-3 py-2">
                    <span className="mono mt-0.5 text-[10px] text-accent">01</span>
                    <span>Import items you want on this PC into <span className="mono text-[11px]">mods/</span> or <span className="mono text-[11px]">usermaps/</span>.</span>
                  </div>
                  <div className="card-inset flex items-start gap-2 px-3 py-2">
                    <span className="mono mt-0.5 text-[10px] text-accent">02</span>
                    <span>Open Steam subscriptions and unsubscribe from the ones you no longer want synced.</span>
                  </div>
                  <div className="card-inset flex items-start gap-2 px-3 py-2">
                    <span className="mono mt-0.5 text-[10px] text-accent">03</span>
                    <span>Delete the workshop leftovers here to get the disk space back.</span>
                  </div>
                </div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void call("open_url", "https://steamcommunity.com/myworkshopfiles/?appid=311210&browsefilter=mysubscriptions").catch((error) => toast.error(String(error)))}>
                <ExternalLink size={13} /> Open Steam subscriptions
              </button>
            </div>
          </div>

          {workshop.items.length === 0 ? (
            <EmptyState
              icon={<FolderX size={19} />}
              title="No workshop leftovers"
              description={
                workshop.has_dir
                  ? "Nothing is sitting in steamapps/workshop/content/311210. Any new item you subscribe to appears here; the Downloader installs straight into local folders without subscribing."
                  : "No workshop content folder was found. Once BO3 is installed and you subscribe to something, items land here so you can import them."
              }
              action={
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab("downloader")}>
                  <Download size={13} /> Open Downloader
                </button>
              }
            />
          ) : (
            <>
              <div className="card !py-3.5">
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" className="flex items-center gap-2 text-[12.5px] font-semibold text-ink" onClick={() => setSelected(allSelected ? new Set() : new Set(workshop.items.map((i) => i.item_id)))}>
                    {allSelected ? <CheckSquare size={16} className="text-accent" /> : <Square size={16} className="text-dim" />}
                    {allSelected ? "Clear selection" : "Select all"}
                    <span className="font-mono text-[10.5px] font-normal text-dim">
                      {selectedIds.length}/{workshop.items.length}
                    </span>
                  </button>
                  <div className="flex items-center gap-2 text-[12px] text-muted">
                    <CheckboxButton checked={moveAfterImport} onChange={() => setMoveAfterImport((value) => !value)} label="Remove workshop copy after import" />
                    Remove workshop copy after import
                  </div>
                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    <button type="button" className="btn btn-primary btn-sm" disabled={selectedIds.length === 0 || jobActive} onClick={() => void importSelected(selectedIds)}>
                      <ArrowDownToLine size={13} /> Import selected ({selectedIds.length})
                    </button>
                    <button type="button" className="btn btn-danger btn-sm" disabled={selectedIds.length === 0} onClick={() => askDeleteWorkshop(selectedIds)}>
                      <Trash2 size={13} /> Delete selected leftovers
                    </button>
                  </div>
                </div>
                {detailsError ? (
                  <div className="mt-3 flex items-center gap-2 rounded-lg border border-[var(--red-soft)] bg-[var(--red-soft)] px-3 py-2 text-[11.5px] text-bad">
                    <CircleAlert size={13} /> {detailsError}
                    <button type="button" className="btn btn-ghost btn-sm ml-auto" onClick={() => setDetailsTick((v) => v + 1)}>
                      <RefreshCw size={12} /> Retry
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="flex flex-col gap-2">
                {workshop.items.map((item) => {
                  const checked = selected.has(item.item_id);
                  const detail = details[item.item_id];
                  const title = cleanupTitle(item);
                  return (
                    <div key={item.item_id} className="list-row" data-selected={checked}>
                      <CheckboxButton
                        checked={checked}
                        onChange={() => {
                          setSelected((prev) => {
                            const next = new Set(prev);
                            if (next.has(item.item_id)) next.delete(item.item_id);
                            else next.add(item.item_id);
                            return next;
                          });
                        }}
                        label={`Select workshop item ${item.item_id}`}
                      />
                      <TileArt label={detail?.title || item.name} kind={item.kind} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[13.5px] font-semibold text-ink">
                            {title || <Skeleton className="inline-block h-[16px] w-[180px] align-middle" />}
                          </span>
                          <Badge tone={item.kind === "map" ? "teal" : item.kind === "mod" ? "accent" : "warn"}>
                            {item.kind === "map" ? "Map" : item.kind === "mod" ? "Mod" : "Unrecognized"}
                          </Badge>
                          {workshop.acf_ids.includes(item.item_id) ? <Badge tone="warn">Still subscribed</Badge> : null}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] text-dim">
                          <span>ID {item.item_id}</span>
                          <span>{formatBytes(item.size_bytes)}</span>
                          <span>{item.file_count} files</span>
                          {detail ? <span>updated {formatDate(new Date(detail.time_updated * 1000).toISOString(), false)}</span> : null}
                        </div>
                        {item.error ? <div className="mt-1 text-[11px] text-warn">{item.error}</div> : null}
                      </div>
                      <div className="flex flex-none items-center gap-1">
                        <button type="button" className="btn btn-secondary btn-sm" disabled={jobActive || item.kind === "unknown"} onClick={() => void importSelected([item.item_id])}>
                          {jobActive && job?.kind === "workshop_import" && Array.isArray(job.meta?.ids) && (job.meta.ids as string[]).includes(item.item_id) ? (
                            <Spinner size={12} />
                          ) : (
                            <ArrowDownToLine size={12} />
                          )}
                          Import
                        </button>
                        <Tip label="Delete leftover folder">
                          <button type="button" className="btn btn-ghost btn-icon hover:!text-bad" aria-label={`Delete workshop leftover ${item.item_id}`} onClick={() => askDeleteWorkshop([item.item_id])}>
                            <Trash2 size={15} />
                          </button>
                        </Tip>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="text-[11px] text-dim">
                Importing copies the item into{" "}
                <span className="mono">{game.game_dir || "<game>"}\{`mods`}</span> or{" "}
                <span className="mono">usermaps</span>, tracks its workshop ID for update checks, and works without a subscription.
              </div>
            </>
          )}
        </>
      ) : null}

      {tab === "downloader" ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="flex flex-col gap-4 xl:col-span-7">
            <section className="card">
              <div className="eyebrow mb-1">Direct download</div>
              <h2 className="card-title">Install any Workshop item directly</h2>
              <p className="mt-1.5 max-w-[600px] text-[12.5px] leading-relaxed text-muted">
                Paste a Black Ops III Workshop link or item ID. A collection link works too, and you can paste several links
                at once (one per line or separated by spaces). NachtKit pulls them with SteamCMD anonymously, drops them into
                your local <span className="mono text-[11px]">mods</span> or <span className="mono text-[11px]">usermaps</span>{" "}
                folder, and tracks updates. Nothing touches your Steam subscriptions, so your other PC never downloads it.
              </p>
              <form className="mt-4 flex flex-wrap items-center gap-2" onSubmit={lookup}>
                <div className="relative min-w-[260px] flex-1">
                  <Globe size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
                  <input
                    className="input !pl-9"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="One or more Workshop links / IDs, or a collection link"
                    aria-label="Workshop item URL, collection URL or IDs"
                    spellCheck={false}
                  />
                </div>
                <button type="submit" className="btn btn-primary" disabled={lookupBusy || !query.trim()}>
                  {lookupBusy ? <Spinner size={14} /> : <Search size={14} />}
                  Look up
                </button>
              </form>
              {lookupError ? (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-[var(--red-soft)] bg-[var(--red-soft)] px-3.5 py-2.5 text-[12px] text-bad">
                  <CircleAlert size={14} className="mt-0.5 flex-none" />
                  <span>{lookupError}</span>
                </div>
              ) : null}

              {lookupBusy ? (
                <div className="mt-4 flex items-center gap-4 rounded-2xl border border-line bg-bg-raised p-4">
                  <Skeleton className="h-[92px] w-[92px] !rounded-xl" />
                  <div className="flex-1">
                    <Skeleton className="h-4 w-[55%]" />
                    <Skeleton className="mt-2.5 h-3 w-[32%]" />
                    <Skeleton className="mt-2 h-3 w-full" />
                    <Skeleton className="mt-1.5 h-3 w-[78%]" />
                  </div>
                </div>
              ) : null}

              {lookupResult && !lookupBusy && lookupResult.kind === "item" ? (
                <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-bg-raised">
                  <div className="flex flex-col gap-4 p-4 sm:flex-row">
                    <div className="relative h-[132px] w-full flex-none overflow-hidden rounded-xl border border-line2 sm:w-[210px]">
                      {lookupResult.item.preview_url ? (
                        <img src={lookupResult.item.preview_url} alt="" className="h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = "none"; }} />
                      ) : null}
                      <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(circle_at_25%_20%,rgba(255,255,255,0.16),transparent_55%),linear-gradient(150deg,#ff8a3d33,#0b0e13)] text-accent">
                        <MapIcon size={34} />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-ink">{lookupResult.item.title}</h3>
                        {lookupResult.tracked || lookupResult.item.installed ? <Badge tone="good">Already in local library</Badge> : <Badge tone="accent">Not local yet</Badge>}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] text-dim">
                        <span>ID {lookupResult.item.id}</span>
                        <span>{formatBytes(lookupResult.item.file_size)} on Steam</span>
                        <span>updated {formatDate(new Date(lookupResult.item.time_updated * 1000).toISOString(), false)}</span>
                        <span>app {lookupResult.item.consumer_app_id}</span>
                      </div>
                      {lookupResult.item.description ? (
                        <p className="mt-2.5 line-clamp-3 text-[12px] leading-relaxed text-muted">{lookupResult.item.description}</p>
                      ) : (
                        <p className="mt-2.5 text-[12px] text-dim">Steam returned no description for this item.</p>
                      )}
                      <div className="mt-3.5 flex flex-wrap items-center gap-2">
                        <button type="button" className="btn btn-primary" onClick={() => void downloadLookup()} disabled={jobActive}>
                          {downloadingId === lookupResult.item.id ? <Spinner size={14} /> : <Download size={14} />}
                          {downloadingId === lookupResult.item.id
                            ? "Installing..."
                            : lookupResult.tracked || lookupResult.item.installed
                              ? "Re-download and update local copy"
                              : "Download & install locally"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() =>
                            void call("open_url", `https://steamcommunity.com/sharedfiles/filedetails/?id=${lookupResult.item.id}`).catch((error) => toast.error(String(error)))
                          }
                        >
                          <ExternalLink size={14} /> View on Steam
                        </button>
                        {state.settings.workshop_browser_enabled ? (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => void openWorkshopBrowser(`https://steamcommunity.com/sharedfiles/filedetails/?id=${lookupResult.item.id}`)}
                          >
                            <Compass size={14} /> Open in NachtKit
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {lookupResult && !lookupBusy && lookupResult.kind !== "item" ? (
                <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-bg-raised">
                  <div className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone="accent">
                            {lookupResult.kind === "collection"
                              ? `Collection · ${lookupResult.collection.items.length} items`
                              : `Batch · ${lookupResult.items.length} links`}
                          </Badge>
                          {lookupMissingItems.length > 0 ? (
                            <Badge tone="warn">{lookupMissingItems.length} missing</Badge>
                          ) : (
                            <Badge tone="good">All items installed</Badge>
                          )}
                        </div>
                        <h3 className="mt-2 font-display text-[18px] font-semibold tracking-[-0.02em] text-ink">
                          {lookupResult.kind === "collection" ? lookupResult.collection.title : "Several workshop items"}
                        </h3>
                        {lookupResult.kind === "collection" && lookupResult.collection.description ? (
                          <p className="mt-1.5 line-clamp-2 max-w-[620px] text-[12px] leading-relaxed text-muted">
                            {lookupResult.collection.description}
                          </p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => void downloadBatch(lookupMissingItems)}
                        disabled={jobActive || lookupMissingItems.length === 0}
                      >
                        {jobActive && job?.kind === "workshop_download_batch" ? <Spinner size={14} /> : <Download size={14} />}
                        {lookupMissingItems.length === 0
                          ? "Everything is installed"
                          : `Download ${lookupMissingItems.length} missing`}
                      </button>
                    </div>
                    <div className="mt-3 flex max-h-[320px] flex-col gap-1.5 overflow-y-auto pr-1">
                      {lookupListItems.map((item) => (
                        <div key={item.id} className="flex items-center gap-3 rounded-xl border border-line bg-panel px-3 py-2.5">
                          <span className="tile-art" style={{ width: 34, height: 34 } as CSSProperties} aria-hidden="true">
                            <MapIcon size={15} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-semibold text-ink">{item.title}</span>
                            <span className="mt-0.5 block font-mono text-[10px] text-dim">
                              {item.id}
                              {item.file_size ? ` · ${formatBytes(item.file_size)}` : ""}
                            </span>
                          </span>
                          {item.installed || item.tracked ? <Badge tone="good">Installed</Badge> : <Badge tone="warn">Will download</Badge>}
                        </div>
                      ))}
                    </div>
                    {lookupResult.kind === "collection" ? (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => void call("open_url", `https://steamcommunity.com/sharedfiles/filedetails/?id=${lookupResult.collection.id}`).catch((error) => toast.error(String(error)))}
                        >
                          <ExternalLink size={13} /> View collection on Steam
                        </button>
                        {state.settings.workshop_browser_enabled ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => void openWorkshopBrowser(`https://steamcommunity.com/sharedfiles/filedetails/?id=${lookupResult.collection.id}`)}
                          >
                            <Compass size={13} /> Open in NachtKit
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </section>

            <section className="card">
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 flex-none place-items-center rounded-xl border border-line bg-bg-raised text-teal">
                  <FileCode2 size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="card-title !text-[14.5px]">How the local install is laid out</h3>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="card-inset p-3">
                      <div className="eyebrow mb-1">Custom maps</div>
                      <div className="font-mono text-[11px] leading-relaxed text-muted">
                        usermaps\&lt;zm_name&gt;\zone\&lt;zm_name&gt;.ff
                        <br />
                        <span className="text-dim">...plus .xpak and the rest of the item folder</span>
                      </div>
                    </div>
                    <div className="card-inset p-3">
                      <div className="eyebrow mb-1">Mods</div>
                      <div className="font-mono text-[11px] leading-relaxed text-muted">
                        mods\&lt;mod name&gt;\
                        <br />
                        <span className="text-dim">mod.json + zone folders, copied intact</span>
                      </div>
                    </div>
                  </div>
                  <p className="mt-2.5 text-[11.5px] leading-relaxed text-dim">
                    SteamCMD runs on first use and downloads itself into NachtKit&apos;s tool folder. Its temporary copy is removed
                    after each install. Tracked items show up with an ID badge in Local library, ready for Check for updates.
                  </p>
                </div>
              </div>
            </section>
          </div>

          <div className="flex flex-col gap-4 xl:col-span-5">
            <section className="card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="eyebrow mb-1">Optional feature</div>
                  <h2 className="card-title">Built-in Workshop browser</h2>
                </div>
                <Badge tone={state.settings.workshop_browser_enabled ? "good" : "muted"}>
                  {state.settings.workshop_browser_enabled ? "On" : "Off"}
                </Badge>
              </div>
              {state.settings.workshop_browser_enabled ? (
                <>
                  <p className="mt-2 text-[12px] leading-relaxed text-muted">
                    Browse Steam Workshop inside NachtKit. Every item and collection page gets a{" "}
                    <strong className="text-ink-soft">Download with NachtKit</strong> bar, so you do not need Tampermonkey or
                    a second browser. It opens in its own window; keep NachtKit open while you browse.
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button type="button" className="btn btn-primary" onClick={() => void openWorkshopBrowser("")} disabled={openingBrowser}>
                      {openingBrowser ? <Spinner size={14} /> : <Compass size={14} />}
                      Browse Workshop
                    </button>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <input
                      className="input input-mono min-w-[220px] flex-1"
                      value={browserUrl}
                      onChange={(event) => setBrowserUrl(event.target.value)}
                      placeholder="Paste an item or collection URL to open"
                      aria-label="Workshop URL to open in NachtKit"
                      spellCheck={false}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => void openWorkshopBrowser(browserUrl)}
                      disabled={openingBrowser || !browserUrl.trim()}
                    >
                      Open URL
                    </button>
                  </div>
                  <div className="mt-2 text-[11px] leading-relaxed text-dim">
                    A page needs an individual item or collection URL to show the download button. The browser is optional;
                    turn it off in Settings to keep the app light.
                  </div>
                </>
              ) : (
                <>
                  <p className="mt-2 text-[12px] leading-relaxed text-muted">
                    Off so the app stays light and asks before adding extras. Turn it on if you want to browse the Workshop and
                    download items inside NachtKit without Tampermonkey.
                  </p>
                  <button type="button" className="btn btn-secondary mt-3" onClick={() => void enableWorkshopBrowser()}>
                    <Compass size={14} /> Turn on built-in browser
                  </button>
                </>
              )}
            </section>
            <section className="card">
              <div className="eyebrow mb-1">SteamCMD</div>
              <h2 className="card-title">SteamCMD downloads</h2>
              <div className="mt-3 flex flex-col gap-2.5 text-[12.5px] text-muted">
                <div className="flex items-start gap-2.5">
                  <Check size={14} className="mt-0.5 flex-none text-good" />
                  <span>Runs <span className="mono text-[11px] text-ink-soft">login anonymous</span> then <span className="mono text-[11px] text-ink-soft">workshop_download_item 311210 &lt;id&gt;</span>.</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Check size={14} className="mt-0.5 flex-none text-good" />
                  <span>No Steam login, no subscription, no workshop list change on any PC.</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Check size={14} className="mt-0.5 flex-none text-good" />
                  <span>First run can take a minute while SteamCMD updates itself; later downloads are quick.</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Check size={14} className="mt-0.5 flex-none text-good" />
                  <span>Downloads are tracked by workshop ID, so Check for updates can refresh them later.</span>
                </div>
              </div>
              <div className="mt-4 rounded-xl border border-line bg-bg-raised p-3 font-mono text-[10.5px] leading-relaxed text-dim">
                {state.settings.steamcmd_dir || `${state.app.data_dir}\\tools\\steamcmd`}
                <br />
                <span className="text-muted">Created automatically if you leave the Settings field empty.</span>
              </div>
            </section>
            <section className="card border-[var(--accent-line)] !bg-[var(--accent-soft)] !shadow-none">
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-panel text-accent">
                  <ShieldCheck size={17} />
                </span>
                <div>
                  <h3 className="card-title !text-[14.5px]">Why bypassing subscriptions is safer too</h3>
                  <p className="mt-1 text-[12px] leading-relaxed text-muted">
                    The known BO3 workshop RCE had a host force a mod into your client. Local-only installs and T7Patch&apos;s
                    disabled auto-install mean nobody can push a workshop item at you mid-lobby.
                  </p>
                </div>
              </div>
            </section>
          </div>
        </div>
      ) : null}

      {tab === "bridge" ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="flex flex-col gap-4 xl:col-span-7">
            <section className="card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="eyebrow mb-1">Tampermonkey userscript</div>
                  <h2 className="card-title">Turn Subscribe into Download locally</h2>
                </div>
                <Badge tone={state.bridge.running ? "good" : "bad"}>
                  {state.bridge.running ? `Bridge online :${state.bridge.port}` : "Bridge offline"}
                </Badge>
              </div>
              <p className="mt-2 max-w-[680px] text-[12.5px] leading-relaxed text-muted">
                Install the NachtKit userscript in Tampermonkey. On any Black Ops III workshop item page it adds a
                <strong className="text-ink-soft"> Download locally</strong> button, and it remaps the native Subscribe button
                to send the item to NachtKit instead. NachtKit downloads with SteamCMD and installs it into your local library,
                so you never subscribe and your other PCs never see it. You can toggle the Subscribe remap from the Tampermonkey
                menu at any time.
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button type="button" className="btn btn-primary" onClick={() => void installUserscript()} disabled={!state.bridge.running}>
                  <Download size={14} /> Install userscript in browser
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => void saveUserscript()} disabled={savingScript}>
                  {savingScript ? <Spinner size={13} /> : <FileCode2 size={14} />}
                  Save .user.js file
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => void copyUserscript()}>
                  <Copy size={14} /> Copy script
                </button>
              </div>
              {!state.bridge.running ? (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-[var(--red-soft)] bg-[var(--red-soft)] px-3.5 py-2.5 text-[12px] text-bad">
                  <CircleAlert size={14} className="mt-0.5 flex-none" />
                  <span>
                    The bridge server is not running{state.bridge.error ? ` (${state.bridge.error})` : ""}. Enable it in Settings
                    and pick another port if 53115 is in use. You can still use &quot;Save .user.js file&quot; and edit the port in
                    the script header.
                  </span>
                </div>
              ) : null}

              <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {[
                  {
                    n: "01",
                    title: "Install Tampermonkey",
                    body: "Use the browser you read Steam Workshop in (Chrome/Edge) and install the Tampermonkey extension.",
                  },
                  {
                    n: "02",
                    title: "Add the NachtKit script",
                    body: "Click Install userscript in browser. Tampermonkey opens its install page for 127.0.0.1 and asks you to confirm.",
                  },
                  {
                    n: "03",
                    title: "Open a BO3 workshop item",
                    body: "A floating \"Send to NachtKit\" button appears, plus Download locally next to Subscribe.",
                  },
                  {
                    n: "04",
                    title: "Click Subscribe (it is remapped)",
                    body: "Instead of subscribing, the click POSTs the item ID to NachtKit, which downloads it to the local library.",
                  },
                ].map((step) => (
                  <div key={step.n} className="card-inset p-3.5">
                    <div className="mb-1 flex items-center gap-2">
                      <span className="mono text-[10px] text-accent">{step.n}</span>
                      <span className="text-[12.5px] font-semibold text-ink">{step.title}</span>
                    </div>
                    <div className="text-[11.5px] leading-relaxed text-muted">{step.body}</div>
                  </div>
                ))}
              </div>
            </section>

            <section className="card">
              <div className="eyebrow mb-2">What the button looks like</div>
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-bg-raised p-4">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-line2 bg-panel2 px-3 py-1.5 text-[12px] font-semibold text-muted">
                  Subscribe
                  <span className="rounded-md border border-[var(--accent-line)] bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-accent">
                    remapped
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-line)] bg-[var(--accent-soft)] px-3 py-1.5 text-[12px] font-semibold text-accent">
                  <Download size={12} /> Download locally
                </span>
                <span className="ml-auto inline-flex items-center gap-2 rounded-[14px] border border-[var(--accent-line)] bg-panel px-3.5 py-2 text-[12px] font-semibold text-ink shadow-lg">
                  <span className="grid h-5 w-5 place-items-center rounded-md bg-gradient-to-b from-[#ffa35c] to-[#f06d1a] text-[11px] font-extrabold text-[#1a0d02]">N</span>
                  Send to NachtKit
                </span>
              </div>
              <p className="mt-2.5 text-[11.5px] leading-relaxed text-dim">
                When a click lands, NachtKit opens its job panel with the SteamCMD log and installs the item into
                <span className="mono mx-1 text-[11px] text-ink-soft">mods/</span>or<span className="mono mx-1 text-[11px] text-ink-soft">usermaps/</span>
                with the tracked workshop ID attached. The userscript menu also has a connection check and the remap toggle.
              </p>
            </section>
          </div>

          <div className="flex flex-col gap-4 xl:col-span-5">
            <section className="card">
              <div className="eyebrow mb-1">Bridge status</div>
              <h2 className="card-title">Local only, port {state.bridge.port || state.bridge.requested_port}</h2>
              <div className="mt-3 flex flex-col gap-2 text-[12.5px]">
                <div className="flex items-center justify-between rounded-xl border border-line bg-bg-raised px-3.5 py-2.5">
                  <span className="text-muted">Listening address</span>
                  <span className="mono text-[11px] text-ink-soft">127.0.0.1:{state.bridge.port || state.bridge.requested_port}</span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-line bg-bg-raised px-3.5 py-2.5">
                  <span className="text-muted">Userscript install URL</span>
                  <span className="mono max-w-[230px] truncate text-[11px] text-ink-soft">
                    {state.bridge.install_url || `http://127.0.0.1:${state.bridge.requested_port}/nachtkit-workshop.user.js`}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-line bg-bg-raised px-3.5 py-2.5">
                  <span className="text-muted">Accepts</span>
                  <span className="mono text-[11px] text-ink-soft">POST /api/workshop/install</span>
                </div>
              </div>
              <p className="mt-3 text-[11.5px] leading-relaxed text-dim">
                NachtKit must be open to catch workshop clicks. The bridge only accepts a numeric workshop item ID from the
                userscript header and only queues a BO3 item download; it exposes no filesystem access.
              </p>
            </section>
            <section className="card">
              <div className="eyebrow mb-1">Job queue</div>
              <h2 className="card-title">Bridge requests</h2>
              <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                A click from the userscript starts a <span className="mono text-[11px]">workshop_download</span> job in the same
                queue as the Downloader and Protect pages. The job slide-over opens automatically with the SteamCMD log, and
                finished items appear in Local library with a Workshop ID badge.
              </p>
              <div className="mt-3 flex items-center gap-2 text-[12px] text-muted">
                {jobActive ? <Spinner size={13} className="text-accent" /> : <Check size={14} className="text-good" />}
                {jobActive ? `Running: ${job?.title}` : "Idle, waiting for the next request"}
              </div>
            </section>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
        title={confirm?.title || ""}
        body={confirm?.body || null}
        confirmLabel={confirmBusy ? "Working..." : confirm?.confirmLabel || "Confirm"}
        busy={confirmBusy}
        onConfirm={() => {
          if (!confirm) return;
          setConfirmBusy(true);
          void confirm
            .run()
            .catch((error) => toast.error(error instanceof Error ? error.message : "Action failed"))
            .finally(() => {
              setConfirmBusy(false);
              setConfirm(null);
            });
        }}
      />

    </div>
  );
}
