import {
  Check,
  CircleAlert,
  Cpu,
  FileCog,
  FolderOpen,
  Laptop,
  Monitor,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { call, type DisplayMode, type TuningConfig } from "../api";
import { Badge, ConfirmDialog, Segmented, Skeleton, Spinner, Toggle, Tip } from "../components/ui";
import { maskLabel, parseMaskThreads } from "../lib/format";
import type { PageCtx } from "./types";

interface Draft {
  tuning: TuningConfig;
  pinAffinity: boolean;
  affinityMask: string;
}

function sameDraft(a: Draft, b: Draft): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function SettingRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-[200px] flex-1">
        <div className="text-[13px] font-semibold text-ink">{label}</div>
        {description ? <div className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{description}</div> : null}
      </div>
      <div className="flex flex-none items-center gap-2">{children}</div>
    </div>
  );
}

function SubHeader({ children }: { children: ReactNode }) {
  return <div className="eyebrow border-b border-line pb-2 pt-1">{children}</div>;
}

export function TuningPage({ ctx }: { ctx: PageCtx }) {
  const { state, refreshState } = ctx;
  const { system, presets, tweaks, settings, game } = state;
  const [draft, setDraft] = useState<Draft>({
    tuning: tweaks.tuning,
    pinAffinity: settings.launch.pin_affinity,
    affinityMask: settings.launch.affinity_mask,
  });
  const [applying, setApplying] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [busyRestore, setBusyRestore] = useState(false);

  const applied: Draft = useMemo(
    () => ({
      tuning: tweaks.tuning,
      pinAffinity: settings.launch.pin_affinity,
      affinityMask: settings.launch.affinity_mask,
    }),
    [tweaks.tuning, settings.launch.pin_affinity, settings.launch.affinity_mask],
  );
  const appliedKey = JSON.stringify(applied);

  useEffect(() => {
    setDraft(JSON.parse(appliedKey) as Draft);
  }, [appliedKey]);

  const dirty = !sameDraft(draft, applied);
  const tuningDiffCount = (Object.keys(draft.tuning) as (keyof TuningConfig)[]).filter(
    (key) => draft.tuning[key] !== applied.tuning[key],
  ).length;
  const pendingCount =
    tuningDiffCount + (draft.pinAffinity !== applied.pinAffinity ? 1 : 0) + (draft.affinityMask !== applied.affinityMask ? 1 : 0);

  const updateTuning = <K extends keyof TuningConfig>(key: K, value: TuningConfig[K]) => {
    setDraft((prev) => ({ ...prev, tuning: { ...prev.tuning, [key]: value } }));
  };

  const apply = async () => {
    if (!tweaks.config_exists) {
      toast.error("config.ini not created yet", { description: "Launch Black Ops III once so it writes players/config.ini, then come back." });
      return;
    }
    setApplying(true);
    try {
      const result = await call<{ changed: { key: string }[]; backup: string | null }>("apply_tuning", draft.tuning);
      await call("save_settings", {
        launch: { ...settings.launch, pin_affinity: draft.pinAffinity, affinity_mask: draft.affinityMask },
      });
      if (result.changed.length > 0) {
        toast.success(`Applied ${result.changed.length} config change${result.changed.length === 1 ? "" : "s"}`, {
          description: result.backup ? `Previous config backed up as ${result.backup.split(/[\\/]/).pop()}` : undefined,
        });
      } else {
        toast.success("Config already matched - launch options saved");
      }
      await refreshState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not apply tuning");
    } finally {
      setApplying(false);
    }
  };

  const applyPreset = (presetId: string) => {
    const preset = presets.find((p) => p.id === presetId);
    if (!preset) return;
    setDraft({ tuning: { ...preset.tuning }, pinAffinity: true, affinityMask: preset.affinity_mask });
    setSelectedPreset(preset.id);
    toast.info(`${preset.label} preset loaded`, { description: "Review the values and hit Apply tuning to write them." });
  };

  const toggleOverlayKill = async (process: string) => {
    const current = settings.launch.kill_processes;
    const next = current.includes(process) ? current.filter((p) => p !== process) : [...current, process];
    try {
      await call("save_settings", { launch: { ...settings.launch, kill_processes: next } });
      await refreshState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update overlay list");
    }
  };

  const setD3d = async (renamed: boolean) => {
    setBusyKey("d3d");
    try {
      await call("set_d3dcompiler", renamed);
      toast.success(renamed ? "d3dcompiler_46.dll renamed to .nachtkit-bak" : "Original d3dcompiler_46.dll restored");
      await refreshState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not change d3dcompiler_46.dll");
    } finally {
      setBusyKey(null);
    }
  };

  const setFsOpt = async (disabled: boolean) => {
    setBusyKey("fsopt");
    try {
      await call("set_fullscreen_optimizations", disabled);
      toast.success(disabled ? "Fullscreen optimisations disabled for BO3 executables" : "Fullscreen optimisations re-enabled");
      await refreshState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update compatibility flags");
    } finally {
      setBusyKey(null);
    }
  };

  const setGameBar = async (disabled: boolean) => {
    setBusyKey("gamebar");
    try {
      await call("set_game_bar_disabled", disabled);
      toast.success(disabled ? "Xbox Game Bar capture disabled" : "Xbox Game Bar capture re-enabled");
      await refreshState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update Game Bar settings");
    } finally {
      setBusyKey(null);
    }
  };

  const restoreBackup = async () => {
    setBusyRestore(true);
    try {
      const result = await call<{ restored: string }>("restore_config_backup");
      toast.success("config.ini restored", { description: `From ${result.restored}` });
      setConfirmRestore(false);
      await refreshState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not restore backup");
    } finally {
      setBusyRestore(false);
    }
  };

  const maskThreads = parseMaskThreads(draft.affinityMask);
  const maskValid = maskThreads > 0;
  const d3d = tweaks.d3dcompiler;
  const fsopt = tweaks.fullscreen_opt;
  const gameBar = tweaks.game_bar;
  const killedSet = new Set(settings.launch.kill_processes);
  const runningSet = new Set(system.overlays_running.map((o) => o.process));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Tuning</h1>
          <p className="mt-2 max-w-[690px] text-[13.5px] leading-relaxed text-muted">
            Frame rate, CPU affinity, and Windows and DirectX settings for Black Ops III. Every config write backs up first.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tweaks.backups.length > 0 ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmRestore(true)} disabled={!tweaks.config_exists}>
              <Undo2 size={13} /> Restore backup
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!game.config_path}
            onClick={() => void call("open_path", game.config_path).catch((error) => toast.error(String(error)))}
          >
            <FileCog size={13} /> Open config.ini
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!game.game_dir}
            onClick={() => void call("open_path", game.game_dir).catch((error) => toast.error(String(error)))}
          >
            <FolderOpen size={13} /> Game folder
          </button>
        </div>
      </div>

      {!tweaks.config_exists ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--yellow-soft)] bg-[var(--yellow-soft)] px-4 py-3 text-[12.5px] text-warn">
          <CircleAlert size={15} className="flex-none" />
          <span className="text-ink-soft">
            {game.installed
              ? "players/config.ini does not exist yet. Launch Black Ops III once, close it, and rescan - then tuning can be written."
              : "Black Ops III was not found, so config.ini and the game-folder tweaks are unavailable until it is installed."}
          </span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className="card xl:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="eyebrow mb-1">This machine</div>
              <h2 className="card-title flex items-center gap-2">
                {system.hostname}
                <Badge tone={system.is_laptop ? "accent" : "teal"}>{system.is_laptop ? "Laptop" : "Desktop"}</Badge>
              </h2>
            </div>
            <Laptop size={20} className="text-dim" />
          </div>
          <div className="mt-4 grid grid-cols-1 gap-y-3 sm:grid-cols-2 sm:gap-x-4">
            <div>
              <div className="eyebrow mb-0.5 !text-[9.5px]">Processor</div>
              <div className="text-[12.5px] font-medium leading-snug text-ink-soft">{system.cpu_name}</div>
              <div className="mt-0.5 font-mono text-[10.5px] text-dim">
                {system.cores} cores · {system.threads} threads
              </div>
            </div>
            <div>
              <div className="eyebrow mb-0.5 !text-[9.5px]">Graphics</div>
              <div className="text-[12.5px] font-medium leading-snug text-ink-soft">{system.gpu_name}</div>
              <div className="mt-0.5 font-mono text-[10.5px] text-dim">{system.gpu_driver ? `driver ${system.gpu_driver}` : "driver unknown"}</div>
            </div>
            <div>
              <div className="eyebrow mb-0.5 !text-[9.5px]">Memory</div>
              <div className="text-[12.5px] font-medium text-ink-soft">{system.ram_gb ? `${system.ram_gb} GB` : "Unknown"}</div>
            </div>
            <div>
              <div className="eyebrow mb-0.5 !text-[9.5px]">Display</div>
              <div className="text-[12.5px] font-medium text-ink-soft">
                {system.refresh_hz ? `${system.refresh_hz} Hz` : "Refresh rate unknown"}
              </div>
            </div>
          </div>
          <div className="mt-4 rounded-xl border border-line bg-bg-raised px-3.5 py-2.5 font-mono text-[10.5px] leading-relaxed text-dim">
            {system.os}
            {system.model ? (
              <>
                <br />
                {system.model}
              </>
            ) : null}
          </div>
          <div className="mt-3 flex items-start gap-2 text-[11.5px] leading-relaxed text-muted">
            <Cpu size={13} className="mt-0.5 flex-none text-teal" />
            <span>
              {system.threads >= 16
                ? `${system.threads} threads are a lot for a 2015 engine. Pinning to the first 8 logical cores usually removes frame-time spikes; try 16 if you still want more headroom.`
                : "This CPU has fewer threads, so affinity pinning matters less. WorkerThreads 2 is still the safe default."}
            </span>
          </div>
        </section>

        <section className="card xl:col-span-7">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <h2 className="card-title">Presets</h2>
            </div>
            <Sparkles size={18} className="text-accent" />
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {presets.map((preset) => {
              const isActive =
                selectedPreset === preset.id &&
                sameDraft(draft, {
                  tuning: preset.tuning,
                  pinAffinity: true,
                  affinityMask: preset.affinity_mask,
                });
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className={`press rounded-2xl border p-3.5 text-left transition-colors ${
                    isActive
                      ? "border-[var(--accent-line)] bg-[var(--accent-soft)]"
                      : "border-line bg-bg-raised hover:border-line2"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-[14px] font-semibold tracking-[-0.01em] text-ink">{preset.label}</span>
                    {isActive ? <Check size={14} className="text-accent" /> : null}
                  </div>
                  <div className="mt-1 text-[11px] leading-snug text-muted">{preset.subtitle}</div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <Badge tone="muted">{preset.tuning.fps_cap_enabled ? `${preset.tuning.fps_cap} FPS` : "Uncapped"}</Badge>
                    <Badge tone="muted">{preset.affinity_mask}</Badge>
                    <Badge tone="muted">WT {preset.tuning.worker_threads}</Badge>
                  </div>
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-[11.5px] leading-relaxed text-dim">
            Laptop and Desktop presets are generic starting points for high-refresh many-core machines. Auto recalculates from
            the detected threads and refresh rate on whichever PC runs NachtKit. Picking a preset only fills the form; nothing is
            written until you press Apply tuning.
          </p>
        </section>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        <section className="card xl:col-span-7">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="eyebrow mb-1">config.ini</div>
              <h2 className="card-title">Game tuning</h2>
            </div>
            <Badge tone={dirty ? "warn" : "muted"}>{dirty ? `${pendingCount} pending change${pendingCount === 1 ? "" : "s"}` : "Matches config.ini"}</Badge>
          </div>

          <div className="flex flex-col gap-4">
            <div>
              <SubHeader>Frame pacing</SubHeader>
              <SettingRow
                label="Enforce an FPS cap"
                description="BO3's frame pacing is unstable uncapped. A cap a little under refresh keeps frame times flat."
              >
                <Toggle checked={draft.tuning.fps_cap_enabled} onCheckedChange={(v) => updateTuning("fps_cap_enabled", v)} label="Enforce an FPS cap" />
              </SettingRow>
              <div className={`flex flex-wrap items-center gap-2 pb-3 ${draft.tuning.fps_cap_enabled ? "" : "pointer-events-none opacity-45"}`}>
                {[60, 120, 141, 237].map((value) => (
                  <button
                    key={value}
                    type="button"
                    className="chip press"
                    data-active={draft.tuning.fps_cap === value}
                    onClick={() => updateTuning("fps_cap", value)}
                  >
                    {value}
                  </button>
                ))}
                <span className="ml-1 flex items-center gap-1.5 text-[11.5px] text-muted">
                  Custom
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    className="input input-mono !h-8 !w-[72px] !px-2 text-center"
                    value={draft.tuning.fps_cap}
                    onChange={(event) => {
                      const parsed = Number.parseInt(event.target.value || "0", 10);
                      updateTuning("fps_cap", Math.max(1, Math.min(1000, Number.isFinite(parsed) ? parsed : 1)));
                    }}
                    aria-label="Custom FPS cap"
                  />
                </span>
              </div>
              <SettingRow label="V-Sync" description="Leave off and rely on the cap (or G-Sync) for lower input lag.">
                <Toggle checked={draft.tuning.vsync} onCheckedChange={(v) => updateTuning("vsync", v)} label="V-Sync" />
              </SettingRow>
              <SettingRow label="Frame rate smoothing" description="SmoothFramerate adds input lag and can cause drops. Recommended off.">
                <Toggle checked={draft.tuning.smooth_framerate} onCheckedChange={(v) => updateTuning("smooth_framerate", v)} label="Frame rate smoothing" />
              </SettingRow>
            </div>

            <div>
              <SubHeader>CPU scheduling</SubHeader>
              <SettingRow label="Worker threads" description="The job queue size. 2 is the safest on modern many-core chips; 4 can help older quads.">
                <Segmented
                  value={String(draft.tuning.worker_threads)}
                  onChange={(value) => updateTuning("worker_threads", Number(value))}
                  options={[
                    { value: "2", label: "2" },
                    { value: "3", label: "3" },
                    { value: "4", label: "4" },
                  ]}
                  ariaLabel="Worker threads"
                />
              </SettingRow>
              <SettingRow label="Serialize render" description="Trades a few FPS for steadier frame times when CPU usage spikes on its own.">
                <Toggle checked={draft.tuning.serialize_render} onCheckedChange={(v) => updateTuning("serialize_render", v)} label="Serialize render" />
              </SettingRow>
              <SettingRow label="Max frame latency" description="Pre-rendered frames allowed. 0 is the lowest input lag.">
                <Segmented
                  value={String(draft.tuning.max_frame_latency)}
                  onChange={(value) => updateTuning("max_frame_latency", Number(value))}
                  options={[
                    { value: "0", label: "0" },
                    { value: "1", label: "1" },
                    { value: "2", label: "2" },
                    { value: "3", label: "3" },
                    { value: "4", label: "4" },
                  ]}
                  ariaLabel="Max frame latency"
                />
              </SettingRow>
              <SettingRow
                label="Pin CPU affinity at launch"
                description={
                  draft.pinAffinity
                    ? maskValid
                      ? `BlackOps3.exe gets ${maskThreads} logical thread${maskThreads === 1 ? "" : "s"} (${draft.affinityMask}) as soon as it appears. Applied by the launcher, not persisted in Windows.`
                      : "Enter a positive hex mask such as 0xFF (first 8 threads) or 0xFFFF (first 16)."
                    : "Off. The engine is free to hop across every core."
                }
              >
                <Toggle checked={draft.pinAffinity} onCheckedChange={(v) => setDraft((prev) => ({ ...prev, pinAffinity: v }))} label="Pin CPU affinity at launch" />
              </SettingRow>
              <div className={`flex flex-wrap items-center gap-2 pb-2 ${draft.pinAffinity ? "" : "pointer-events-none opacity-45"}`}>
                {[
                  { mask: "0xFF", label: "8 threads" },
                  { mask: "0xFFFF", label: "16 threads" },
                  { mask: "0xFFFFFF", label: "24 threads" },
                ].map((option) => (
                  <button
                    key={option.mask}
                    type="button"
                    className="chip press"
                    data-active={draft.affinityMask.toUpperCase() === option.mask}
                    onClick={() => setDraft((prev) => ({ ...prev, affinityMask: option.mask }))}
                  >
                    {option.label}
                    <span className="font-mono text-[10px] opacity-70">{option.mask}</span>
                  </button>
                ))}
                <span className="ml-1 flex items-center gap-1.5 text-[11.5px] text-muted">
                  Custom
                  <input
                    className="input input-mono !h-8 !w-[92px] !px-2 text-center"
                    value={draft.affinityMask}
                    onChange={(event) => {
                      const raw = event.target.value.trim();
                      if (/^0[xX][0-9a-fA-F]{0,16}$/.test(raw) || raw === "0x" || raw === "") {
                        setDraft((prev) => ({ ...prev, affinityMask: raw || "0x" }));
                      }
                    }}
                    onBlur={(event) => {
                      const raw = event.target.value.trim();
                      try {
                        const value = Number.parseInt(raw, 0);
                        if (!Number.isFinite(value) || value <= 0) throw new Error("bad mask");
                        setDraft((prev) => ({ ...prev, affinityMask: `0x${value.toString(16).toUpperCase()}` }));
                      } catch {
                        toast.error("Affinity mask must be positive hex like 0xFF");
                        setDraft((prev) => ({ ...prev, affinityMask: applied.affinityMask }));
                      }
                    }}
                    aria-label="Custom affinity mask"
                    spellCheck={false}
                  />
                </span>
                {draft.pinAffinity && !maskValid ? (
                  <span className="flex items-center gap-1 text-[11px] text-warn">
                    <CircleAlert size={12} /> Invalid mask
                  </span>
                ) : null}
              </div>
            </div>

            <div>
              <SubHeader>Display and graphics</SubHeader>
              <SettingRow label="Display mode" description="Fullscreen is lowest latency. Borderless alt-tabs cleanly. Windowed is for debugging.">
                <Segmented
                  value={draft.tuning.display_mode}
                  onChange={(value) => updateTuning("display_mode", value as DisplayMode)}
                  options={[
                    { value: "fullscreen", label: "Fullscreen" },
                    { value: "borderless", label: "Borderless" },
                    { value: "windowed", label: "Windowed" },
                  ]}
                  ariaLabel="Display mode"
                />
              </SettingRow>
              <SettingRow
                label="Restrict graphics options"
                description="Leave off to unlock every in-game graphics option regardless of what the game thinks your GPU can handle."
              >
                <Toggle
                  checked={draft.tuning.restrict_graphics_options}
                  onCheckedChange={(v) => updateTuning("restrict_graphics_options", v)}
                  label="Restrict graphics options"
                />
              </SettingRow>
            </div>
          </div>

          <div className="-mx-[var(--card-pad)] mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line px-[var(--card-pad)] pb-0 pt-3.5">
            <div className="flex items-center gap-2 text-[11.5px] text-dim">
              {dirty ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-warn" /> {pendingCount} unsaved change{pendingCount === 1 ? "" : "s"}
                </>
              ) : (
                <>
                  <Check size={13} className="text-good" /> Form matches what&apos;s applied
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft(applied)} disabled={!dirty || applying}>
                Reset
              </button>
              <Tip label={tweaks.config_exists ? "Back up config.ini, then write these values" : "config.ini does not exist yet"}>
                <span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void apply()}
                    disabled={!dirty || applying || !tweaks.config_exists || (draft.pinAffinity && !maskValid)}
                  >
                    {applying ? <Spinner size={14} /> : <SlidersHorizontal size={14} />}
                    {applying ? "Applying..." : "Apply tuning"}
                  </button>
                </span>
              </Tip>
            </div>
          </div>
        </section>

        <div className="flex flex-col gap-4 xl:col-span-5">
          <section className="card">
            <div className="mb-2">
              <div className="eyebrow mb-1">System tweaks</div>
              <h2 className="card-title">Windows and DirectX fixes</h2>
            </div>
            <p className="mb-1 text-[11.5px] leading-relaxed text-dim">
              These apply immediately when you flip them, not with Apply tuning. Everything can be toggled back.
            </p>

            <div className="mt-2 divide-y divide-line">
              <div className="flex items-start justify-between gap-4 py-3.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-ink">Rename d3dcompiler_46.dll</span>
                    <Badge tone={d3d.state === "renamed" ? "good" : d3d.state === "present" ? "warn" : "muted"}>
                      {d3d.state === "renamed" ? "Renamed" : d3d.state === "present" ? "Old DLL present" : "Not found"}
                    </Badge>
                  </div>
                  <div className="mt-1 max-w-[360px] text-[11.5px] leading-relaxed text-muted">
                    BO3 ships an outdated DirectX shader compiler that causes hitching and low GPU usage on new drivers.
                    Renaming it to <span className="mono text-[10.5px]">.nachtkit-bak</span> makes Windows load its current one.
                  </div>
                  <div className="mt-1.5 break-all font-mono text-[10px] text-dim">{d3d.dll_path || "game folder not detected"}</div>
                </div>
                <div className="flex-none pt-0.5">
                  {busyKey === "d3d" ? (
                    <Spinner size={15} className="text-accent" />
                  ) : (
                    <Tip label={d3d.state === "renamed" ? "Restore the original DLL" : "Rename the bundled DLL"}>
                      <span>
                        <Toggle
                          checked={d3d.state === "renamed"}
                          onCheckedChange={(checked) => void setD3d(checked)}
                          disabled={d3d.state === "missing" || d3d.state === "unavailable"}
                          label="Rename d3dcompiler_46.dll"
                        />
                      </span>
                    </Tip>
                  )}
                </div>
              </div>

              <div className="flex items-start justify-between gap-4 py-3.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-ink">Disable fullscreen optimisations</span>
                    <Badge tone={fsopt.disabled ? "good" : "muted"}>{fsopt.disabled ? "On" : "Off"}</Badge>
                  </div>
                  <div className="mt-1 max-w-[360px] text-[11.5px] leading-relaxed text-muted">
                    Adds the Windows compatibility flag for <span className="mono text-[10.5px]">BlackOps3.exe</span> (and{" "}
                    <span className="mono text-[10.5px]">t7x.exe</span> if present) so Windows stops replacing the game&apos;s
                    fullscreen with its own flip-optimisation layer.
                  </div>
                  <div className="mt-1.5 flex flex-col gap-1 font-mono text-[10px] text-dim">
                    {fsopt.targets.length === 0 ? (
                      <span>game folder not detected</span>
                    ) : (
                      fsopt.targets.map((target) => (
                        <span key={target.path} className="flex items-center gap-1.5">
                          {target.disabled ? <Check size={11} className="text-good" /> : <X size={11} className="text-dim" />}
                          {target.path.split(/[\\/]/).pop()} {target.exists ? "" : "(not installed)"}
                        </span>
                      ))
                    )}
                  </div>
                </div>
                <div className="flex-none pt-0.5">
                  {busyKey === "fsopt" ? (
                    <Spinner size={15} className="text-accent" />
                  ) : (
                    <Toggle
                      checked={fsopt.disabled}
                      onCheckedChange={(checked) => void setFsOpt(checked)}
                      disabled={!game.game_dir}
                      label="Disable fullscreen optimisations"
                    />
                  )}
                </div>
              </div>

              <div className="flex items-start justify-between gap-4 py-3.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-ink">Disable Xbox Game Bar capture</span>
                    <Badge tone={gameBar.disabled ? "good" : "muted"}>{gameBar.disabled ? "Disabled" : "Windows default"}</Badge>
                  </div>
                  <div className="mt-1 max-w-[360px] text-[11.5px] leading-relaxed text-muted">
                    Turns off the Windows Game DVR background recorder that can hitch the game and hook fullscreen swaps.
                  </div>
                </div>
                <div className="flex-none pt-0.5">
                  {busyKey === "gamebar" ? (
                    <Spinner size={15} className="text-accent" />
                  ) : (
                    <Toggle
                      checked={gameBar.disabled}
                      onCheckedChange={(checked) => void setGameBar(checked)}
                      label="Disable Xbox Game Bar capture"
                    />
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="mb-2 flex items-start justify-between gap-3">
              <div>
                <div className="eyebrow mb-1">Before launch</div>
                <h2 className="card-title">Overlays to close</h2>
              </div>
              <ShieldAlert size={18} className="text-dim" />
            </div>
            <p className="text-[11.5px] leading-relaxed text-muted">
              Tick the overlay processes NachtKit should close when you launch with Close overlays enabled. Running ones are
              marked with a green dot. Overwolf&apos;s OBS plugin is a known fatal crash with T7Patch.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {state.known_overlays.map((overlay) => {
                const selected = killedSet.has(overlay.process);
                const running = runningSet.has(overlay.process);
                return (
                  <Tip key={overlay.process} label={`${overlay.hint} (${overlay.process})`}>
                    <button
                      type="button"
                      className="chip press !h-[30px]"
                      data-active={selected}
                      onClick={() => void toggleOverlayKill(overlay.process)}
                    >
                      {running ? <span className="h-1.5 w-1.5 rounded-full bg-good" /> : null}
                      {overlay.name}
                      {selected ? <Check size={12} /> : null}
                    </button>
                  </Tip>
                );
              })}
            </div>
            {state.known_overlays.length === 0 ? (
              <div className="mt-3 text-[12px] text-dim">No known overlay catalog was returned by the backend.</div>
            ) : null}
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-line bg-bg-raised px-3.5 py-2.5 text-[11.5px] leading-relaxed text-muted">
              <Monitor size={13} className="mt-0.5 flex-none text-teal" />
              <span>
                {system.overlays_running.length > 0
                  ? `Running right now: ${system.overlays_running.map((o) => o.name).join(", ")}.`
                  : "No known overlay processes are running right now."}{" "}
                The Play page toggle decides whether this list is actually closed on launch.
              </span>
            </div>
          </section>

          <section className="card">
            <div className="mb-2 flex items-start justify-between gap-3">
              <div>
                <div className="eyebrow mb-1">Backups</div>
                <h2 className="card-title">config.ini history</h2>
              </div>
              <RotateCcw size={17} className="text-dim" />
            </div>
            {tweaks.backups.length === 0 ? (
              <div className="text-[12px] text-muted">No backups yet. Applying tuning creates one beside config.ini and in NachtKit&apos;s backups folder.</div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {tweaks.backups.map((name) => (
                  <div key={name} className="flex items-center justify-between rounded-lg border border-line bg-bg-raised px-3 py-1.5 font-mono text-[10.5px] text-muted">
                    <span className="truncate">{name}</span>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm mt-3"
              disabled={tweaks.backups.length === 0 || !tweaks.config_exists}
              onClick={() => setConfirmRestore(true)}
            >
              <Undo2 size={13} /> Restore latest backup
            </button>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={confirmRestore}
        onOpenChange={setConfirmRestore}
        title="Restore the latest config.ini backup?"
        body={
          <div className="flex flex-col gap-2">
            {tweaks.backups.length === 0 ? <Skeleton className="h-4 w-56" /> : null}
            <p>
              The current <span className="mono text-[11.5px] text-ink-soft">players\config.ini</span> is copied to a new backup
              first, then replaced with{" "}
              <span className="mono text-[11.5px] text-ink-soft">{tweaks.backups[0] || "the latest backup"}</span>.
            </p>
          </div>
        }
        confirmLabel={busyRestore ? "Restoring..." : "Restore backup"}
        busy={busyRestore}
        onConfirm={() => void restoreBackup()}
      />
    </div>
  );
}
