import {
  Check,
  CircleAlert,
  DownloadCloud,
  LockKeyhole,
  FolderOpen,
  FolderX,
  Globe2,
  Library,
  Map,
  Play,
  Puzzle,
  RefreshCw,
  Rocket,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TriangleAlert,
  Wrench,
  X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { call, type ActivityEntry, type LaunchMode } from "../api";
import { Badge, Skeleton, Spinner, Toggle } from "../components/ui";
import { formatBytes, formatDate, maskLabel, relativeTime } from "../lib/format";
import type { PageCtx } from "./types";

function activityIcon(kind: string) {
  switch (kind) {
    case "launch":
      return <Rocket size={14} />;
    case "t7patch":
      return <ShieldCheck size={14} />;
    case "tuning":
      return <SlidersHorizontal size={14} />;
    case "library":
      return <Library size={14} />;
    case "workshop":
      return <DownloadCloud size={14} />;
    default:
      return <Sparkles size={14} />;
  }
}

function levelColor(level: string): string {
  if (level === "success") return "text-good";
  if (level === "warn") return "text-warn";
  if (level === "error") return "text-bad";
  return "text-muted";
}

function PreflightRow({
  tone,
  icon,
  title,
  detail,
  action,
}: {
  tone: "good" | "warn" | "bad" | "muted";
  icon: ReactNode;
  title: string;
  detail: ReactNode;
  action?: ReactNode;
}) {
  const toneClass =
    tone === "good" ? "text-good" : tone === "warn" ? "text-warn" : tone === "bad" ? "text-bad" : "text-dim";
  const bgClass =
    tone === "good" ? "bg-[var(--green-soft)]" : tone === "warn" ? "bg-[var(--yellow-soft)]" : tone === "bad" ? "bg-[var(--red-soft)]" : "bg-panel2";
  return (
    <div className="flex items-start gap-3 px-1 py-2.5">
      <span className={`mt-0.5 grid h-8 w-8 flex-none place-items-center rounded-[10px] ${bgClass} ${toneClass}`}>
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold text-ink">{title}</div>
        <div className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{detail}</div>
      </div>
      {action ? <div className="flex-none pt-0.5">{action}</div> : null}
    </div>
  );
}

export function PlayPage({ ctx }: { ctx: PageCtx }) {
  const { state, refreshState, runJob, navigate, libraryTab, setLibraryTab } = ctx;
  const [mode, setMode] = useState<LaunchMode>(state.settings.launch_mode);
  const [launching, setLaunching] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [jobRunning, setJobRunning] = useState(false);
  const job = state.job.current;
  const jobIsActive = Boolean(job && (job.state === "running" || job.state === "queued"));

  useEffect(() => {
    setMode(state.settings.launch_mode);
  }, [state.settings.launch_mode]);

  useEffect(() => {
    setJobRunning(jobIsActive);
  }, [jobIsActive]);

  const { game, library, workshop, t7patch, t7x, tweaks, settings, system } = state;
  const launchOptions = settings.launch;
  const runningOverlays = system.overlays_running.filter((o) => launchOptions.kill_processes.includes(o.process));
  const config = t7patch.config;

  const pickMode = async (next: LaunchMode) => {
    setMode(next);
    try {
      await call("save_settings", { launch_mode: next });
      await refreshState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save launch mode");
    }
  };

  const updateLaunchOption = async (patch: Partial<typeof launchOptions>) => {
    try {
      await call("save_settings", { launch: { ...launchOptions, ...patch } });
      await refreshState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save launch option");
    }
  };

  const installT7Patch = async () => {
    setBusyAction("t7patch");
    await ctx.runJob("t7patch_install", {});
    setBusyAction(null);
  };

  const doLaunch = async () => {
    if (!game.installed) {
      toast.error("Black Ops III was not found. Set the game folder in Settings.");
      return;
    }
    if (mode === "t7patch" && !t7patch.installed) {
      toast.error("Install T7Patch first");
      return;
    }
    setLaunching(true);
    try {
      const result = await call<{ steps: string[]; killed: string[]; affinity_mask: string | null }>("launch", mode, {
        pin_affinity: launchOptions.pin_affinity,
        affinity_mask: launchOptions.affinity_mask,
        kill_overlays: launchOptions.kill_overlays,
        kill_processes: launchOptions.kill_processes,
      });
      toast.success(
        mode === "t7x" ? "T7X is starting" : mode === "vanilla" ? "Launching vanilla Black Ops III" : "Launching with T7Patch",
        { description: result.steps.slice(0, 2).join(" · ") },
      );
      await refreshState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Launch failed");
    } finally {
      setLaunching(false);
    }
  };

  const chooseGameFolder = async () => {
    try {
      const picked = await call<{ path: string | null }>("choose_folder", "Choose the Black Ops III game folder", game.game_dir || game.steam_root || "");
      if (picked.path) {
        await call("save_settings", { game_dir: picked.path });
        await refreshState();
        toast.success("Game folder set", { description: picked.path });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the folder picker");
    }
  };

  const openSteamInstall = async () => {
    try {
      await call("open_steam_install");
      toast.success("Opened the Black Ops III install prompt in Steam");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open Steam");
    }
  };

  const repairSetup = async () => {
    setBusyAction("repair");
    try {
      const result = await call<{ steps: string[]; warnings: string[] }>("repair_setup");
      if (result.warnings.length) {
        toast.success("Repair finished with notes", { description: result.warnings.slice(0, 2).join(" "), duration: 7000 });
      } else {
        toast.success("Setup repaired", { description: result.steps.slice(0, 3).join(" · ") });
      }
      await refreshState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Repair failed");
    } finally {
      setBusyAction(null);
    }
  };

  const renameDllQuick = async () => {
    try {
      await call("set_d3dcompiler", true);
      toast.success("d3dcompiler_46.dll renamed to .nachtkit-bak");
      await refreshState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not rename d3dcompiler_46.dll");
    }
  };

  const launchLabel =
    mode === "t7patch" ? "Launch with T7Patch" : mode === "t7x" ? "Launch T7X client" : "Launch vanilla Black Ops III";

  const modeDescription = {
    t7patch:
      "Steam launch, protected. T7Patch starts first, applies the exploit fixes and your network password, then BO3 opens.",
    t7x: "Community client with its own servers and server browser. Bypasses Steam matchmaking entirely.",
    vanilla: "Plain Steam launch with no community patch. Only use it for offline play or troubleshooting.",
  }[mode];

  const safetyTone = !config.networkpassword || !config.isfriendsonly || config.autoinstallmods ? "warn" : "good";
  const t7patchTone = !t7patch.installed
    ? "bad"
    : t7patch.update_available
      ? "warn"
      : t7patch.latest === null && ctx.remote.t7patch === "loading"
        ? "muted"
        : "good";

  const tuningSummary = tweaks.config_exists
    ? `${tweaks.tuning.fps_cap_enabled ? `${tweaks.tuning.fps_cap} FPS cap` : "FPS uncapped"} · WorkerThreads ${tweaks.tuning.worker_threads} · ${tweaks.tuning.display_mode}`
    : "config.ini not created yet";

  const t7patchStatus = !t7patch.installed ? (
    <div className="flex items-center gap-2">
      <Badge tone="bad">Not installed</Badge>
      <button type="button" className="btn btn-primary btn-sm" onClick={installT7Patch} disabled={busyAction === "t7patch"}>
        {busyAction === "t7patch" ? <Spinner size={12} /> : <DownloadCloud size={12} />}
        Install
      </button>
    </div>
  ) : t7patch.update_available && t7patch.latest ? (
    <div className="flex items-center gap-2">
      <Badge tone="warn">v{t7patch.version} → v{t7patch.latest.version}</Badge>
      <button type="button" className="btn btn-primary btn-sm" onClick={installT7Patch} disabled={busyAction === "t7patch"}>
        {busyAction === "t7patch" ? <Spinner size={12} /> : <DownloadCloud size={12} />}
        Update
      </button>
    </div>
  ) : ctx.remote.t7patch === "loading" && !t7patch.latest ? (
    <Skeleton className="h-[19px]" width={88} />
  ) : (
    <Badge tone="good">v{t7patch.version || "installed"}</Badge>
  );

  const activityRows = state.activity.slice(0, 6);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Play</h1>
          <p className="mt-2 max-w-[640px] text-[13.5px] leading-relaxed text-muted">
            Launch Call of Duty: Black Ops III and check your setup before starting.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={ctx.openWizard}>
            <Sparkles size={13} /> Setup wizard
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void repairSetup()} disabled={busyAction === "repair"}>
            {busyAction === "repair" ? <Spinner size={13} /> : <Wrench size={13} />} Repair setup
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refreshState()}>
            <RefreshCw size={13} /> Rescan
          </button>
        </div>
      </div>

      {!game.installed ? (
        <div className="card flex flex-wrap items-center gap-4 border-[color-mix(in_srgb,var(--yellow)_35%,var(--line))] !bg-[var(--yellow-soft)] !shadow-none">
          <span className="grid h-10 w-10 flex-none place-items-center rounded-xl bg-panel text-warn">
            <TriangleAlert size={19} />
          </span>
          <div className="min-w-[260px] flex-1">
            <div className="card-title !text-[15px]">Black Ops III wasn&apos;t found in your Steam libraries</div>
            <div className="mt-1 text-[12.5px] leading-relaxed text-muted">
              Install it to a drive with room (Steam lists 100 GB; pick a library with free space if C: is small), launch it
              once, then rescan. You can also point NachtKit at a custom folder in Settings.
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void openSteamInstall()}>
              Open Steam install
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void chooseGameFolder()}>
              <FolderOpen size={13} /> Choose folder
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={ctx.openWizard}>
              <Sparkles size={13} /> Setup wizard
            </button>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="stat-tile">
          <div className="flex items-center justify-between">
            <span className="eyebrow">Local maps</span>
            <span className="stat-icon">
              <Map size={15} />
            </span>
          </div>
          <div className="num mt-2 text-[28px] leading-none">{library.maps.length}</div>
          <div className="mt-1.5 text-[11.5px] text-dim">
            {formatBytes(library.maps.reduce((sum, item) => sum + item.size_bytes, 0))} in usermaps
          </div>
        </div>
        <div className="stat-tile">
          <div className="flex items-center justify-between">
            <span className="eyebrow">Local mods</span>
            <span className="stat-icon">
              <Puzzle size={15} />
            </span>
          </div>
          <div className="num mt-2 text-[28px] leading-none">{library.mods.length}</div>
          <div className="mt-1.5 text-[11.5px] text-dim">
            {formatBytes(library.mods.reduce((sum, item) => sum + item.size_bytes, 0))} in mods
          </div>
        </div>
        <button
          type="button"
          className="stat-tile press text-left"
          onClick={() => {
            setLibraryTab("cleanup");
            navigate("library");
          }}
        >
          <div className="flex items-center justify-between">
            <span className="eyebrow">Workshop leftovers</span>
            <span className={`stat-icon ${workshop.total_bytes > 0 ? "!text-warn" : ""}`}>
              <FolderX size={15} />
            </span>
          </div>
          <div className="num mt-2 text-[28px] leading-none">{formatBytes(workshop.total_bytes)}</div>
          <div className="mt-1.5 text-[11.5px] text-dim">
            {workshop.count > 0 ? `${workshop.count} item${workshop.count === 1 ? "" : "s"} still in Steam` : "Nothing waiting to clean"}
          </div>
        </button>
        <button type="button" className="stat-tile press text-left" onClick={() => navigate("protect")}>
          <div className="flex items-center justify-between">
            <span className="eyebrow">T7Patch</span>
            <span className={`stat-icon ${t7patch.installed ? "!text-good" : "!text-bad"}`}>
              <ShieldCheck size={15} />
            </span>
          </div>
          <div className="num mt-2 text-[28px] leading-none">
            {t7patch.installed ? `v${t7patch.version || "?"}` : "None"}
          </div>
          <div className="mt-1.5 text-[11.5px] text-dim">
            {t7patch.installed
              ? t7patch.update_available && t7patch.latest
                ? `Update v${t7patch.latest.version} available`
                : "Maintained fork · up to date"
              : "Install to launch protected"}
          </div>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="flex flex-col gap-4 xl:col-span-7">
          <section className="card hero-card">
            <div className="relative z-10">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="eyebrow">Launch</div>
                <div className="flex items-center gap-2">
                  {state.running.game_running || state.running.t7x_running ? (
                    <Badge tone="good">Game running</Badge>
                  ) : null}
                  <Badge tone={safetyTone}>{safetyTone === "good" ? "Protected profile" : "Profile needs attention"}</Badge>
                </div>
              </div>

              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-[520px]">
                  <h2 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.03em] text-ink">
                    {game.installed ? "Ready to launch" : "Install the game first"}
                  </h2>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{modeDescription}</p>
                </div>
                <span className="hidden h-[74px] w-[74px] place-items-center rounded-[22px] border border-[var(--accent-line)] bg-[var(--accent-soft)] text-accent shadow-[0_12px_30px_var(--accent-glow)] sm:grid">
                  {mode === "t7patch" ? <ShieldCheck size={32} /> : mode === "t7x" ? <Globe2 size={32} /> : <Play size={32} />}
                </span>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <div className="seg" role="group" aria-label="Launch mode">
                  {(
                    [
                      { value: "t7patch", label: "T7Patch", icon: <ShieldCheck size={13} /> },
                      { value: "t7x", label: "T7X client", icon: <Globe2 size={13} /> },
                      { value: "vanilla", label: "Vanilla", icon: <Play size={13} /> },
                    ] as { value: LaunchMode; label: string; icon: ReactNode }[]
                  ).map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      className="seg-btn press flex items-center gap-1.5"
                      data-active={mode === item.value}
                      onClick={() => void pickMode(item.value)}
                    >
                      {item.icon}
                      {item.label}
                    </button>
                  ))}
                </div>
                {mode === "t7patch" && t7patch.installed && t7patch.update_available ? (
                  <Badge tone="warn">Update available</Badge>
                ) : null}
                {mode === "t7x" && !t7x.installed ? <Badge tone="warn">Not installed yet</Badge> : null}
                {mode === "t7x" && t7x.update_available ? <Badge tone="warn">Client update available</Badge> : null}
              </div>

              <div className="mt-5">
                {mode === "t7patch" && !t7patch.installed ? (
                  <div className="flex flex-wrap items-center gap-3 rounded-[13px] border border-[var(--accent-line)] bg-[var(--accent-soft)] px-4 py-3">
                    <CircleAlert size={16} className="text-accent" />
                    <div className="min-w-[200px] flex-1 text-[12.5px] leading-relaxed text-ink-soft">
                      T7Patch isn&apos;t installed yet. It takes one click and about 5 MB.
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={installT7Patch}
                      disabled={busyAction === "t7patch"}
                    >
                      {busyAction === "t7patch" ? <Spinner size={12} /> : <DownloadCloud size={12} />}
                      Install T7Patch
                    </button>
                  </div>
                ) : null}
                <button
                  type="button"
                  className="btn btn-primary btn-xl w-full"
                  onClick={() => void doLaunch()}
                  disabled={launching || !game.installed || (mode === "t7patch" && !t7patch.installed)}
                >
                  {launching ? <Spinner size={20} /> : mode === "t7patch" ? <ShieldCheck size={21} /> : mode === "t7x" ? <Globe2 size={21} /> : <Play size={21} />}
                  {launching ? "Launching..." : launchLabel}
                </button>
                {!game.installed ? (
                  <div className="mt-2 text-center text-[11.5px] text-dim">
                    Point NachtKit at your BO3 folder in Settings to enable launching.
                  </div>
                ) : mode === "t7patch" && t7patch.installed ? (
                  <div className="mt-2 text-center text-[11.5px] text-dim">
                    T7Patch v{t7patch.version} starts first, then Steam launches Black Ops III.
                  </div>
                ) : null}
              </div>

              <div className="mt-5 grid grid-cols-1 gap-2 border-t border-line pt-4 sm:grid-cols-2">
                <div className="toggle-row !p-2.5">
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold text-ink">Pin CPU affinity on launch</div>
                    <div className="mt-0.5 truncate font-mono text-[10.5px] text-dim">
                      {launchOptions.pin_affinity ? maskLabel(launchOptions.affinity_mask) : "Off · all cores"}
                    </div>
                  </div>
                  <Toggle
                    checked={launchOptions.pin_affinity}
                    onCheckedChange={(checked) => void updateLaunchOption({ pin_affinity: checked })}
                    label="Pin CPU affinity on launch"
                  />
                </div>
                <div className="toggle-row !p-2.5">
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold text-ink">Close overlays before launch</div>
                    <div className="mt-0.5 truncate font-mono text-[10.5px] text-dim">
                      {launchOptions.kill_overlays
                        ? runningOverlays.length > 0
                          ? `${runningOverlays.length} running and selected`
                          : "None running right now"
                        : "Off · overlays stay open"}
                    </div>
                  </div>
                  <Toggle
                    checked={launchOptions.kill_overlays}
                    onCheckedChange={(checked) => void updateLaunchOption({ kill_overlays: checked })}
                    label="Close overlays before launch"
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="card !py-2">
            <button
              type="button"
              className="flex w-full items-center gap-3 px-1 py-2 text-left"
              onClick={() => navigate("protect")}
              aria-label="Open Protect"
            >
              <div className="eyebrow mr-1">Safety</div>
              <div className="flex flex-1 flex-wrap items-center gap-x-5 gap-y-2">
                <span className={`flex items-center gap-2 text-[12px] font-medium ${config.networkpassword ? "text-ink-soft" : "text-warn"}`}>
                  {config.networkpassword ? <Check size={13} className="text-good" /> : <X size={13} className="text-warn" />}
                  Network password {config.networkpassword ? "set" : "missing"}
                </span>
                <span className={`flex items-center gap-2 text-[12px] font-medium ${config.isfriendsonly ? "text-ink-soft" : "text-warn"}`}>
                  {config.isfriendsonly ? <Check size={13} className="text-good" /> : <X size={13} className="text-warn" />}
                  Friends only {config.isfriendsonly ? "on" : "off"}
                </span>
                <span className={`flex items-center gap-2 text-[12px] font-medium ${!config.autoinstallmods ? "text-ink-soft" : "text-bad"}`}>
                  {!config.autoinstallmods ? <Check size={13} className="text-good" /> : <X size={13} className="text-bad" />}
                  Workshop auto-install {config.autoinstallmods ? "ON" : "off"}
                </span>
              </div>
              <span className="text-[11px] text-dim">Manage</span>
            </button>
          </section>
        </div>

        <section className="card xl:col-span-5">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <div className="eyebrow mb-1">Checks</div>
              <h2 className="card-title">Pre-flight</h2>
            </div>
            <Badge tone={tweaks.config_exists ? "teal" : "muted"}>
              {tweaks.config_exists ? "config.ini found" : "no config yet"}
            </Badge>
          </div>

          <div className="flex flex-col divide-y divide-line">
            <PreflightRow
              tone={t7patchTone}
              icon={<ShieldCheck size={15} />}
              title="T7Patch protection"
              detail={
                !t7patch.installed ? (
                  "Not installed yet. Play looks for T7Patch before launching."
                ) : t7patch.update_available && t7patch.latest ? (
                  <>
                    Installed v{t7patch.version}. Latest maintained fork is v{t7patch.latest.version} (
                    {relativeTime(t7patch.checked_at)}).
                  </>
                ) : (
                  <>
                    v{t7patch.version} installed, maintained Scroptss fork.
                    {ctx.remote.t7patch === "error" ? " Latest check failed." : t7patch.checked_at ? ` Checked ${relativeTime(t7patch.checked_at)}.` : ""}
                  </>
                )
              }
              action={t7patchStatus}
            />
            <PreflightRow
              tone={config.networkpassword && config.isfriendsonly && !config.autoinstallmods ? "good" : "warn"}
              icon={<LockKeyhole size={15} />}
              title="Workshop auto-install"
              detail={
                <>
                  Network password {config.networkpassword ? "set" : "missing"} · Friends only {config.isfriendsonly ? "on" : "off"} ·
                  Auto-install mods {config.autoinstallmods ? "ON" : "off"}.
                </>
              }
              action={
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate("protect")}>
                  Edit
                </button>
              }
            />
            <PreflightRow
              tone={tweaks.config_exists ? "good" : "warn"}
              icon={<SlidersHorizontal size={15} />}
              title="Stutter tuning"
              detail={tuningSummary}
              action={
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate("tuning")}>
                  Tune
                </button>
              }
            />
            <PreflightRow
              tone={launchOptions.pin_affinity ? "good" : "muted"}
              icon={<Sparkles size={15} />}
              title="CPU affinity"
              detail={
                launchOptions.pin_affinity
                  ? `${maskLabel(launchOptions.affinity_mask)} applied when BlackOps3.exe appears.`
                  : "Off. BO3 is free to schedule across all cores."
              }
              action={
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate("tuning")}>
                  Change
                </button>
              }
            />
            <PreflightRow
              tone={tweaks.d3dcompiler.state === "renamed" ? "good" : "muted"}
              icon={<RefreshCw size={15} />}
              title="d3dcompiler_46.dll"
              detail={
                tweaks.d3dcompiler.state === "renamed"
                  ? "Renamed to .nachtkit-bak, so Windows uses the modern DirectX shader compiler."
                  : tweaks.d3dcompiler.state === "missing"
                    ? "File not found in the game folder."
                    : "Still the old bundled DLL. Renaming it is a known stutter fix."
              }
              action={
                tweaks.d3dcompiler.state === "present" && game.installed ? (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void renameDllQuick()}>
                    Rename
                  </button>
                ) : undefined
              }
            />
          </div>
        </section>
      </div>

      <section className="card">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <div className="eyebrow mb-1">Timeline</div>
            <h2 className="card-title">Recent activity</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setLibraryTab("cleanup");
                navigate("library");
              }}
            >
              <FolderX size={13} /> Workshop cleanup
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void call("open_path", game.game_dir || state.app.data_dir).catch((e) => toast.error(String(e)))}
            >
              <FolderOpen size={13} /> Game folder
            </button>
          </div>
        </div>
        {activityRows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[12.5px] text-muted">
            Nothing logged yet. Launch the game or apply a tweak and it shows up here.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
            {activityRows.map((entry: ActivityEntry) => (
              <div key={entry.id} className="flex items-start gap-3 border-b border-line py-2.5 last:border-0">
                <span className={`mt-0.5 ${levelColor(entry.level)}`}>{activityIcon(entry.kind)}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] leading-snug text-ink-soft">{entry.text}</div>
                  <div className="mt-0.5 font-mono text-[10px] text-dim">
                    {relativeTime(entry.at)} · {formatDate(entry.at, true)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
