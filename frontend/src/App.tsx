import {
  BookOpen,
  DownloadCloud,
  FolderX,
  Globe2,
  Library,
  Moon,
  RefreshCw,
  Rocket,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Toaster, toast } from "sonner";
import {
  call,
  initApi,
  type AppState,
  type AppUpdateInfo,
  type JobSnapshot,
  type LaunchMode,
  type PageId,
} from "./api";
import { CommandPalette, type PaletteAction } from "./components/CommandPalette";
import { JobDrawer } from "./components/JobDrawer";
import { OnboardingWizard } from "./components/OnboardingWizard";
import { SettingsDialog } from "./components/SettingsDialog";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { Skeleton } from "./components/ui";
import { FriendsPage } from "./pages/FriendsPage";
import { GuidePage } from "./pages/GuidePage";
import { LibraryPage } from "./pages/LibraryPage";
import { PlayPage } from "./pages/PlayPage";
import { ProtectPage } from "./pages/ProtectPage";
import { TuningPage } from "./pages/TuningPage";
import type { LibraryTab, PageCtx, RemoteStatus } from "./pages/types";

const PAGES: PageId[] = ["play", "library", "friends", "tuning", "protect", "guide"];

function pageFromHash(): PageId {
  const raw = window.location.hash.replace(/^#\/?/, "").split("/")[0] as PageId;
  return PAGES.includes(raw) ? raw : "play";
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function BootScreen({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  return (
    <div className="app-shell" data-theme="dark">
      <div className="flex h-full w-full items-center justify-center p-10">
        <div className="w-full max-w-[560px]">
          <div className="mb-6 flex items-center gap-3">
            <div className="brand-mark">N</div>
            <div>
              <div className="font-display text-[20px] font-bold tracking-[-0.04em] text-ink">NachtKit</div>
              <div className="eyebrow mt-1">Black Ops III launcher</div>
            </div>
          </div>
          {error ? (
            <div className="card">
              <div className="card-title">Cannot reach the NachtKit backend</div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{error}</p>
              <button type="button" className="btn btn-primary mt-4" onClick={onRetry}>
                <RefreshCw size={14} /> Try again
              </button>
            </div>
          ) : (
            <div className="card">
              <div className="eyebrow mb-3">Starting NachtKit</div>
              <div className="flex flex-col gap-2.5">
                <Skeleton className="h-4 w-[45%]" />
                <Skeleton className="h-3 w-[72%]" />
                <Skeleton className="h-3 w-[60%]" />
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <Skeleton className="h-16 w-full !rounded-xl" />
                  <Skeleton className="h-16 w-full !rounded-xl" />
                  <Skeleton className="h-16 w-full !rounded-xl" />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [mode, setMode] = useState<"bridge" | "mock" | "loading">("loading");
  const [state, setState] = useState<AppState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [page, setPage] = useState<PageId>(pageFromHash);
  const [libraryTab, setLibraryTab] = useState<LibraryTab>("library");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [job, setJob] = useState<JobSnapshot | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [remote, setRemote] = useState<RemoteStatus>({ t7patch: "idle", t7x: "idle" });
  const jobRef = useRef<JobSnapshot | null>(null);
  const stateRef = useRef<AppState | null>(null);
  const bootedRef = useRef(false);
  const remoteCheckedRef = useRef(false);
  const wizardAutoOpenedRef = useRef(false);
  stateRef.current = state;

  const refreshState = useCallback(async () => {
    try {
      const next = await call<AppState>("get_local_state");
      setState(next);
    } catch (error) {
      toast.error(errorText(error, "Could not refresh state"));
    }
  }, []);

  const refreshRemote = useCallback(async () => {
    setRemote({ t7patch: "loading", t7x: "loading" });
    const [patch, client, appUpdate] = await Promise.allSettled([
      call("check_t7patch_latest"),
      call("check_t7x_remote"),
      call("check_app_update"),
    ]);
    const next: RemoteStatus = {
      t7patch: patch.status === "fulfilled" ? "ok" : "error",
      t7x: client.status === "fulfilled" ? "ok" : "error",
    };
    setRemote(next);
    if (patch.status === "fulfilled") {
      const data = patch.value as { latest?: { version?: string }; installed?: { installed?: boolean; update_available?: boolean } };
      if (data?.installed?.installed && data?.installed?.update_available) {
        toast.info(`T7Patch v${data.latest?.version || "new"} is available`, {
          description: "Update from the Protect or Play page.",
        });
      }
    }
    if (client.status === "fulfilled") {
      const data = client.value as { installed?: { installed?: boolean; update_available?: boolean } };
      if (data?.installed?.installed && data?.installed?.update_available) {
        toast.info("T7X client update available", { description: "Update it from Protect." });
      }
    }
    if (appUpdate.status === "fulfilled") {
      const info = appUpdate.value as AppUpdateInfo;
      if (info.update_available) {
        toast.info(`NachtKit ${info.latest_version} is available`, {
          description: "Open Settings to update in one click.",
        });
      }
    }
    await refreshState();
  }, [refreshState]);

  const boot = useCallback(async () => {
    setLoadError(null);
    try {
      const detected = await initApi();
      setMode(detected);
      const first = await call<AppState>("get_local_state");
      setState(first);
      setJob(first.job.current);
      jobRef.current = first.job.current;
      if (first.job.current) setDrawerOpen(true);
      bootedRef.current = true;
    } catch (error) {
      setLoadError(errorText(error, "Could not load NachtKit state"));
    }
  }, []);

  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    void boot();
  }, [boot]);

  useEffect(() => {
    if (!state) return;
    if (!remoteCheckedRef.current) {
      remoteCheckedRef.current = true;
      void refreshRemote();
    }
    if (!state.settings.onboarding_done && !wizardAutoOpenedRef.current) {
      wizardAutoOpenedRef.current = true;
      setWizardOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state !== null]);

  // Theme / density / motion attributes
  useEffect(() => {
    const root = document.documentElement;
    if (!state) return;
    root.dataset.theme = state.settings.theme;
    root.dataset.density = state.settings.density;
    root.dataset.motion = state.settings.motion ? "on" : "off";
  }, [state]);

  // Job polling: also catches jobs queued by the Workshop userscript bridge
  useEffect(() => {
    if (!state) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const snap = await call<{ current: JobSnapshot | null; queued: number }>("get_job");
        if (cancelled) return;
        const cur = snap.current;
        const prev = jobRef.current;
        if (cur) {
          const isNew = !prev || prev.id !== cur.id;
          const justFinished =
            (cur.state === "done" || cur.state === "error") &&
            (!prev || prev.id !== cur.id || prev.state !== cur.state);
          if (isNew) setDrawerOpen(true);
          if (justFinished) {
            if (cur.state === "done") {
              toast.success(cur.title || "Job finished");
            } else {
              toast.error(cur.error ? `${cur.title || "Job"}: ${cur.error}` : "Job failed");
            }
            void refreshState();
          }
          jobRef.current = cur;
          setJob(cur);
        } else if (prev) {
          jobRef.current = null;
          setJob(null);
        }
      } catch {
        // bridge or backend temporarily busy; try again on next tick
      }
    };
    void tick();
    const timer = window.setInterval(tick, 900);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [state !== null, refreshState]);

  const runJob = useCallback(
    async (kind: string, payload: Record<string, unknown> = {}): Promise<boolean> => {
      try {
        await call("start_job", kind, payload);
        const snap = await call<{ current: JobSnapshot | null; queued: number }>("get_job");
        if (snap.current) {
          jobRef.current = snap.current;
          setJob(snap.current);
          setDrawerOpen(true);
        }
        return true;
      } catch (error) {
        toast.error(errorText(error, "Could not start the job"));
        return false;
      }
    },
    [],
  );

  const clearJob = useCallback(async () => {
    try {
      await call("clear_job");
    } catch {
      // ignore
    }
    jobRef.current = null;
    setJob(null);
    setDrawerOpen(false);
  }, []);

  const navigate = useCallback((nextPage: PageId, tab?: string) => {
    setPage(nextPage);
    if (tab) setLibraryTab(tab as LibraryTab);
    window.history.replaceState(null, "", `#/${nextPage}`);
    document.querySelector(".content-scroll")?.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  useEffect(() => {
    const onHashChange = () => setPage(pageFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (event.key === "Escape" && drawerOpen && !paletteOpen && !settingsOpen) {
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, paletteOpen, settingsOpen]);

  const toggleTheme = useCallback(async () => {
    const current = stateRef.current;
    if (!current) return;
    const next = current.settings.theme === "dark" ? "light" : "dark";
    try {
      await call("save_settings", { theme: next });
      await refreshState();
    } catch (error) {
      toast.error(errorText(error, "Could not switch theme"));
    }
  }, [refreshState]);

  const toggleSidebar = useCallback(async () => {
    const current = stateRef.current;
    if (!current) return;
    try {
      await call("save_settings", { sidebar_collapsed: !current.settings.sidebar_collapsed });
      await refreshState();
    } catch (error) {
      toast.error(errorText(error, "Could not update sidebar"));
    }
  }, [refreshState]);

  const paletteLaunch = useCallback(
    async (launchMode: LaunchMode) => {
      const current = stateRef.current;
      if (!current) return;
      if (!current.game.installed) {
        toast.error("Black Ops III was not found. Set the game folder in Settings.");
        return;
      }
      if (launchMode === "t7patch" && !current.t7patch.installed) {
        toast.error("Install T7Patch first from the Protect page");
        return;
      }
      try {
        const result = await call<{ steps: string[] }>("launch", launchMode, {
          pin_affinity: current.settings.launch.pin_affinity,
          affinity_mask: current.settings.launch.affinity_mask,
          kill_overlays: current.settings.launch.kill_overlays,
          kill_processes: current.settings.launch.kill_processes,
        });
        toast.success(`Launching ${launchMode === "t7x" ? "T7X" : launchMode === "vanilla" ? "vanilla BO3" : "with T7Patch"}`, {
          description: result.steps.slice(0, 2).join(" · "),
        });
        await refreshState();
      } catch (error) {
        toast.error(errorText(error, "Launch failed"));
      }
    },
    [refreshState],
  );

  const paletteActions = useMemo<PaletteAction[]>(() => {
    if (!state) return [];
    const navActions: PaletteAction[] = [
      { id: "nav-play", label: "Play", hint: "Launch and status", group: "Go to", icon: <Rocket size={14} />, run: () => navigate("play") },
      { id: "nav-library", label: "Library", hint: "Local maps, mods, workshop", group: "Go to", icon: <Library size={14} />, run: () => navigate("library") },
      { id: "nav-friends", label: "Play together", hint: "Friend invite packs", group: "Go to", icon: <Users size={14} />, run: () => navigate("friends") },
      { id: "nav-tuning", label: "Tuning", hint: "Stutter, display, overlays", group: "Go to", icon: <SlidersHorizontal size={14} />, run: () => navigate("tuning") },
      { id: "nav-protect", label: "Protect", hint: "T7Patch and T7X", group: "Go to", icon: <ShieldCheck size={14} />, run: () => navigate("protect") },
      { id: "nav-guide", label: "Guide", hint: "Help and reference", group: "Go to", icon: <BookOpen size={14} />, run: () => navigate("guide") },
    ];
    const actions: PaletteAction[] = [
      {
        id: "launch-t7patch",
        label: "Launch with T7Patch",
        hint: state.t7patch.installed ? `v${state.t7patch.version}` : "not installed",
        group: "Actions",
        icon: <ShieldCheck size={14} />,
        run: () => void paletteLaunch("t7patch"),
      },
      {
        id: "launch-t7x",
        label: "Launch T7X client",
        hint: state.t7x.installed ? "installed" : "not installed",
        group: "Actions",
        icon: <Globe2 size={14} />,
        run: () => void paletteLaunch("t7x"),
      },
      { id: "launch-vanilla", label: "Launch vanilla Black Ops III", group: "Actions", icon: <Rocket size={14} />, run: () => void paletteLaunch("vanilla") },
      {
        id: "install-t7patch",
        label: state.t7patch.installed ? "Update T7Patch to latest" : "Install T7Patch",
        hint: state.t7patch.latest ? `v${state.t7patch.latest.version}` : undefined,
        group: "Actions",
        icon: <DownloadCloud size={14} />,
        run: () => void runJob("t7patch_install", {}),
      },
      {
        id: "install-t7x",
        label: state.t7x.installed ? "Update T7X client" : "Install T7X client",
        group: "Actions",
        icon: <DownloadCloud size={14} />,
        run: () => void runJob("t7x_install", {}),
      },
      {
        id: "workshop-cleanup",
        label: "Open Workshop cleanup",
        hint: `${state.workshop.count} leftovers`,
        group: "Actions",
        icon: <FolderX size={14} />,
        run: () => navigate("library", "cleanup"),
      },
      {
        id: "workshop-downloader",
        label: "Open Downloader",
        hint: "Install by URL",
        group: "Actions",
        icon: <DownloadCloud size={14} />,
        run: () => navigate("library", "downloader"),
      },
      {
        id: "check-updates",
        label: "Check local mods for updates",
        group: "Actions",
        icon: <RefreshCw size={14} />,
        run: () => {
          void call<{ checked: number; updates: unknown[] }>("check_updates")
            .then((result) => {
              toast.success(result.updates.length ? `${result.updates.length} update(s) available` : "Tracked items are up to date");
              return refreshState();
            })
            .catch((error) => toast.error(errorText(error, "Update check failed")));
        },
      },
      { id: "wizard", label: "Run setup wizard", hint: "First-run setup", group: "Actions", icon: <Sparkles size={14} />, run: () => setWizardOpen(true) },
      { id: "settings", label: "Open Settings", group: "Actions", icon: <Settings size={14} />, run: () => setSettingsOpen(true) },
      {
        id: "theme",
        label: state.settings.theme === "dark" ? "Switch to light theme" : "Switch to dark theme",
        group: "Actions",
        icon: state.settings.theme === "dark" ? <Sun size={14} /> : <Moon size={14} />,
        run: () => void toggleTheme(),
      },
    ];
    return [...navActions, ...actions];
  }, [state, navigate, paletteLaunch, runJob, refreshState, toggleTheme]);

  const ctx = useMemo<PageCtx | null>(() => {
    if (!state) return null;
    return {
      state,
      refreshState,
      runJob,
      navigate,
      openSettings: () => setSettingsOpen(true),
      openPalette: () => setPaletteOpen(true),
      openWizard: () => setWizardOpen(true),
      remote,
      refreshRemote,
      libraryTab,
      setLibraryTab,
    };
  }, [state, refreshState, runJob, navigate, remote, refreshRemote, libraryTab]);

  if (!state || !ctx) {
    return (
      <>
        <BootScreen error={loadError} onRetry={() => void boot()} />
        <Toaster position="bottom-left" theme="dark" toastOptions={{ className: "nk-toast" }} />
      </>
    );
  }

  const collapsed = Boolean(state.settings.sidebar_collapsed);

  return (
    <>
      <div className="app-shell">
        <Sidebar
          page={page}
          onNavigate={navigate}
          state={state}
          collapsed={collapsed}
          onToggleCollapse={() => void toggleSidebar()}
          onOpenSettings={() => setSettingsOpen(true)}
        />
        <div className="main-col">
          <TopBar
            state={state}
            onOpenPalette={() => setPaletteOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onToggleTheme={() => void toggleTheme()}
          />
          <div className="content-scroll">
            <div className="content-inner" key={page}>
              {page === "play" ? <PlayPage ctx={ctx} /> : null}
              {page === "library" ? <LibraryPage ctx={ctx} /> : null}
              {page === "friends" ? <FriendsPage ctx={ctx} /> : null}
              {page === "tuning" ? <TuningPage ctx={ctx} /> : null}
              {page === "protect" ? <ProtectPage ctx={ctx} /> : null}
              {page === "guide" ? <GuidePage ctx={ctx} /> : null}
            </div>
          </div>
        </div>
        <JobDrawer
          job={drawerOpen ? job : null}
          onClose={() => setDrawerOpen(false)}
          onClear={() => void clearJob()}
          onViewLibrary={() => {
            setLibraryTab("library");
            navigate("library");
          }}
        />
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} actions={paletteActions} />
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        state={state}
        onSaved={refreshState}
        onOpenWizard={() => setWizardOpen(true)}
      />
      <OnboardingWizard open={wizardOpen} onOpenChange={setWizardOpen} ctx={ctx} />
      <Toaster
        position="bottom-left"
        theme={state.settings.theme}
        toastOptions={{ className: "nk-toast" }}
        closeButton
      />
      {mode === "mock" ? (
        <div className="pointer-events-none fixed bottom-1.5 left-1/2 z-30 -translate-x-1/2 rounded-full border border-line bg-panel/80 px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-dim backdrop-blur">
          Preview mode · mock data
        </div>
      ) : null}
    </>
  );
}
