import {
  Check,
  CircleAlert,
  Copy,
  DownloadCloud,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Globe2,
  KeyRound,
  Monitor,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wand2,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { call, type T7PatchConfig, type TuningConfig } from "../api";
import type { PageCtx } from "../pages/types";
import { Badge, Modal, Spinner, Toggle } from "./ui";

function generatePassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const byte of bytes) out += alphabet[byte % alphabet.length];
  return `nacht-${out.slice(0, 4)}-${out.slice(4)}`;
}

function SectionCard({
  step,
  icon,
  title,
  subtitle,
  children,
}: {
  step: string;
  icon: ReactNode;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <section className="card-inset p-4">
      <div className="mb-3 flex items-start gap-3">
        <span className="grid h-9 w-9 flex-none place-items-center rounded-xl border border-line bg-panel text-accent">{icon}</span>
        <div className="min-w-0 flex-1">
          <div className="eyebrow mb-0.5">{step}</div>
          <div className="font-display text-[15px] font-semibold tracking-[-0.015em] text-ink">{title}</div>
          <div className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{subtitle}</div>
        </div>
      </div>
      {children}
    </section>
  );
}

function ChoiceRow({
  checked,
  onChange,
  title,
  description,
  disabled = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  title: string;
  description: string;
  disabled?: boolean;
}) {
  return (
    <div className="toggle-row !px-2" data-disabled={disabled}>
      <div className="min-w-0">
        <div className="text-[12.5px] font-semibold text-ink">{title}</div>
        <div className="mt-0.5 text-[11px] leading-relaxed text-muted">{description}</div>
      </div>
      <Toggle checked={checked} onCheckedChange={onChange} disabled={disabled} label={title} />
    </div>
  );
}

export function OnboardingWizard({
  open,
  onOpenChange,
  ctx,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ctx: PageCtx;
}) {
  const { state, refreshState } = ctx;
  const { game, system, presets } = state;
  const [playerName, setPlayerName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [presetId, setPresetId] = useState("auto");
  const [renameDll, setRenameDll] = useState(true);
  const [disableFsOpt, setDisableFsOpt] = useState(true);
  const [disableGameBar, setDisableGameBar] = useState(true);
  const [workshopBrowser, setWorkshopBrowser] = useState(true);
  const [installT7x, setInstallT7x] = useState(false);
  const [makeDesktop, setMakeDesktop] = useState(true);
  const [makeStartMenu, setMakeStartMenu] = useState(true);
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open && !wasOpen.current) {
      const cfg = state.settings.t7patch;
      setPlayerName(cfg.playername || "");
      setPassword(cfg.networkpassword || generatePassword());
      setShowPassword(false);
      setPresetId("auto");
      setRenameDll(true);
      setDisableFsOpt(true);
      setDisableGameBar(true);
      setWorkshopBrowser(true);
      setInstallT7x(false);
      setMakeDesktop(true);
      setMakeStartMenu(true);
      setBusy(false);
    }
    wasOpen.current = open;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const preset = presets.find((item) => item.id === presetId) || presets[0];
  const libraryCount = game.library_details?.length || 0;

  const chooseFolder = async () => {
    setChoosing(true);
    try {
      const picked = await call<{ path: string | null }>(
        "choose_folder",
        "Choose the Call of Duty Black Ops III game folder",
        game.game_dir || game.steam_root || "",
      );
      if (picked.path) {
        await call("save_settings", { game_dir: picked.path });
        await refreshState();
        toast.success("Game folder changed", { description: picked.path });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the folder picker");
    } finally {
      setChoosing(false);
    }
  };

  const autoDetect = async () => {
    try {
      await call("save_settings", { game_dir: "" });
      await refreshState();
      toast.success("Back to automatic Steam library detection");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not reset the folder");
    }
  };

  const openSteamInstall = async () => {
    try {
      await call("open_steam_install");
      toast.success("Opened the BO3 install prompt in Steam");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open Steam");
    }
  };

  const copyPassword = async () => {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      toast.success("Network password copied");
    } catch {
      toast.error("Clipboard is not available; select and copy it manually");
    }
  };

  const skipForNow = async () => {
    try {
      await call("save_settings", { onboarding_done: true });
      await refreshState();
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save");
    }
  };

  const doEverything = async () => {
    setBusy(true);
    const done: string[] = [];
    const warnings: string[] = [];
    const run = async (label: string, fn: () => Promise<unknown>) => {
      try {
        await fn();
        done.push(label);
      } catch (error) {
        warnings.push(`${label}: ${error instanceof Error ? error.message : "failed"}`);
      }
    };
    const patchConfig: T7PatchConfig = {
      playername: playerName.trim().slice(0, 15),
      isfriendsonly: true,
      autoinstallmods: false,
      networkpassword: password,
    };
    await run("Saved T7Patch protection", () => call("save_t7patch_config", patchConfig));
    await run("Saved setup options", () =>
      call("save_settings", {
        onboarding_done: true,
        workshop_browser_enabled: workshopBrowser,
        launch_mode: "t7patch",
        launch: { ...state.settings.launch, pin_affinity: true, affinity_mask: preset?.affinity_mask || "0xFF" },
      }),
    );
    if (game.installed && state.tweaks.config_exists && preset) {
      await run("Applied tuning preset", () => call("apply_tuning", preset.tuning as TuningConfig));
    } else if (game.installed) {
      warnings.push("Tuning: launch BO3 once so players/config.ini exists, then apply the preset in Tuning.");
    } else {
      warnings.push("Black Ops III was not found; game tuning and folder fixes were skipped.");
    }
    if (game.installed && renameDll && state.tweaks.d3dcompiler.state === "present") {
      await run("Renamed d3dcompiler_46.dll", () => call("set_d3dcompiler", true));
    }
    if (game.installed && disableFsOpt) {
      await run("Disabled fullscreen optimisations", () => call("set_fullscreen_optimizations", true));
    }
    if (disableGameBar) {
      await run("Disabled Xbox Game Bar capture", () => call("set_game_bar_disabled", true));
    }
    const needPatch = !state.t7patch.installed || state.t7patch.update_available;
    if (needPatch) {
      await run("Queued T7Patch install", () => call("start_job", "t7patch_install", {}));
    }
    if (installT7x && game.installed && !state.t7x.installed) {
      await run("Queued T7X install", () => call("start_job", "t7x_install", {}));
    }
    if (makeDesktop || makeStartMenu) {
      await run("Created shortcuts", () => call("set_shortcuts", makeDesktop, makeStartMenu));
    }
    await refreshState();
    setBusy(false);
    onOpenChange(false);
    if (warnings.length) {
      toast.success("Setup mostly done", { description: warnings.slice(0, 2).join(" "), duration: 7000 });
    } else {
      toast.success("Setup complete", {
        description: `${done.slice(0, 3).join(" · ")}${needPatch ? " · T7Patch installs in the job panel" : ""}`,
      });
    }
  };

  if (!preset) return null;

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
      eyebrow="First-run setup"
      title="Set up NachtKit"
      description="Find the game, install protection, apply tuning, and choose optional extras. Everything can be changed later."
      width={800}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={() => void skipForNow()} disabled={busy}>
            Skip for now
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void doEverything()} disabled={busy}>
            {busy ? <Spinner size={14} /> : <Sparkles size={14} />}
            {busy ? "Applying setup..." : "Run setup"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <SectionCard
          step="Step 01 · Game location"
          icon={<Monitor size={18} />}
          title={game.installed ? "Black Ops III found" : "Black Ops III is not installed yet"}
          subtitle="NachtKit checks every Steam library and supports a custom folder if yours lives somewhere unusual."
        >
          {game.installed ? (
            <div className="rounded-xl border border-line bg-panel px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="good">Installed</Badge>
                {game.build_id ? <Badge tone="muted">build {game.build_id}</Badge> : null}
                {typeof game.disk_free_gb === "number" ? (
                  <Badge tone={game.disk_space_warn ? "warn" : "muted"}>{game.disk_free_gb} GB free</Badge>
                ) : null}
              </div>
              <div className="mt-1.5 break-all font-mono text-[10.5px] text-muted">{game.game_dir}</div>
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--yellow-soft)] bg-[var(--yellow-soft)] px-3 py-2.5 text-[12px] leading-relaxed text-ink-soft">
              Install it from Steam (about 100 GB on a drive with free space), or pick an existing folder below. You can finish
              setup now and install the game later.
            </div>
          )}
          {libraryCount > 0 ? (
            <div className="mt-2.5 flex flex-col gap-1.5">
              {game.library_details?.map((lib) => (
                <div key={lib.path} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel px-3 py-1.5 font-mono text-[10.5px] text-muted">
                  <span className="min-w-0 flex-1 truncate">{lib.path}</span>
                  {lib.has_bo3 ? <Badge tone="good">BO3 here</Badge> : <Badge tone="muted">no BO3</Badge>}
                  {typeof lib.free_gb === "number" ? <span className="text-dim">{lib.free_gb} GB free</span> : null}
                </div>
              ))}
            </div>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {!game.installed ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void openSteamInstall()}>
                <ExternalLink size={13} /> Open Steam install
              </button>
            ) : null}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void chooseFolder()} disabled={choosing}>
              {choosing ? <Spinner size={12} /> : <FolderOpen size={13} />}
              Choose game folder
            </button>
            {game.override ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void autoDetect()}>
                <RefreshCw size={13} /> Auto-detect
              </button>
            ) : null}
            <span className="ml-auto text-[11px] text-dim">
              {game.disk_space_warn
                ? `Only ${game.disk_free_gb ?? "?"} GB free there; BO3 wants ~${game.disk_required_gb || 100} GB.`
                : "You can change this anytime in Settings or on the Play page."}
            </span>
          </div>
        </SectionCard>

        <SectionCard
          step="Step 02 · Protection"
          icon={<ShieldCheck size={18} />}
          title="T7Patch session"
          subtitle="Installs the maintained T7Patch fork and writes your name, network password, Friends only and auto-install-off settings."
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="field-label">
              <span>Player name (15 characters max)</span>
              <input
                className="input"
                maxLength={15}
                value={playerName}
                onChange={(event) => setPlayerName(event.target.value)}
                placeholder="Name shown in lobbies"
                spellCheck={false}
              />
            </label>
            <div className="field-label">
              <span>Network password (share with friends)</span>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <KeyRound size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
                  <input
                    className="input input-mono !pl-8 !pr-16"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value.slice(0, 1023))}
                    spellCheck={false}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    className="absolute right-7 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-dim hover:text-ink"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                  <button
                    type="button"
                    className="absolute right-1 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-dim hover:text-ink"
                    onClick={() => void copyPassword()}
                    aria-label="Copy password"
                  >
                    <Copy size={13} />
                  </button>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm !h-[38px]"
                  onClick={() => setPassword(generatePassword())}
                >
                  <Wand2 size={13} /> New
                </button>
              </div>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px] text-muted">
            {state.t7patch.installed ? (
              <Badge tone={state.t7patch.update_available ? "warn" : "good"}>
                {state.t7patch.update_available ? `v${state.t7patch.version} needs update` : `v${state.t7patch.version} installed`}
              </Badge>
            ) : (
              <Badge tone="warn">T7Patch will be installed</Badge>
            )}
            <span>Friends only is always on and workshop auto-install is always off in this safe default.</span>
          </div>
        </SectionCard>

        <SectionCard
          step="Step 03 · Performance and extras"
          icon={<SlidersHorizontal size={18} />}
          title="Tuning and optional features"
          subtitle="The preset is selected from the detected CPU threads and display refresh rate. Optional extras stay off unless enabled."
        >
          <div className="flex flex-wrap items-center gap-2">
            {presets.map((item) => (
              <button
                key={item.id}
                type="button"
                className="chip press"
                data-active={presetId === item.id}
                onClick={() => setPresetId(item.id)}
              >
                {item.label}
                <span className="font-mono text-[10px] opacity-75">
                  {item.tuning.fps_cap_enabled ? `${item.tuning.fps_cap} FPS` : "uncapped"} · {item.affinity_mask}
                </span>
              </button>
            ))}
            <span className="ml-auto font-mono text-[10.5px] text-dim">
              {system.hostname} · {system.cores}C/{system.threads}T · {system.refresh_hz || "?"} Hz
            </span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
            <div className="flex flex-col gap-1 rounded-xl border border-line bg-panel px-2 py-1">
              <ChoiceRow
                checked={renameDll}
                onChange={setRenameDll}
                title="Rename d3dcompiler_46.dll"
                description="Known stutter fix; reversible in Tuning."
                disabled={!game.installed}
              />
              <ChoiceRow
                checked={disableFsOpt}
                onChange={setDisableFsOpt}
                title="Disable fullscreen optimisations"
                description="Windows compatibility flag for BO3 and T7X."
                disabled={!game.installed}
              />
              <ChoiceRow
                checked={disableGameBar}
                onChange={setDisableGameBar}
                title="Disable Xbox Game Bar capture"
                description="Stops Game DVR hooks and recording hitches."
              />
            </div>
            <div className="flex flex-col gap-1 rounded-xl border border-line bg-panel px-2 py-1">
              <ChoiceRow
                checked={workshopBrowser}
                onChange={setWorkshopBrowser}
                title="Built-in Workshop browser (optional)"
                description="Browse and download workshop items inside NachtKit, no extension required."
              />
              <ChoiceRow
                checked={installT7x}
                onChange={setInstallT7x}
                title="Install T7X client (optional, ~3 MB)"
                description="Alterware community client with its own servers."
                disabled={!game.installed}
              />
              <ChoiceRow
                checked={makeDesktop}
                onChange={setMakeDesktop}
                title="Desktop shortcut"
                description="Add NachtKit to the desktop."
              />
              <ChoiceRow
                checked={makeStartMenu}
                onChange={setMakeStartMenu}
                title="Start Menu entry"
                description="Add NachtKit to the Start Menu."
              />
              <div className="px-2 py-2 text-[11px] leading-relaxed text-dim">
                The Tampermonkey userscript for your normal browser stays optional on Library &gt; Workshop button.
              </div>
            </div>
          </div>
          <div className="mt-3 flex items-start gap-2 text-[11.5px] leading-relaxed text-dim">
            <CircleAlert size={13} className="mt-0.5 flex-none text-warn" />
            <span>
              &quot;Do everything&quot; saves your protection settings, applies the preset to BO3&apos;s config.ini, flips the
              Windows fixes above, queues T7Patch (and T7X if chosen), and skips anything that needs the game installed.
            </span>
          </div>
        </SectionCard>

        <div className="flex items-center gap-2 px-1 text-[11px] text-dim">
          <Check size={12} className="text-good" />
          {state.library.total_items} local item(s) already found · settings live in {state.app.data_dir}
        </div>
        <div className="flex flex-wrap gap-2 px-1">
          <button type="button" className="btn btn-ghost btn-sm" onClick={ctx.openSettings}>
            <DownloadCloud size={13} /> Advanced settings
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => ctx.navigate("guide")}>
            <Globe2 size={13} /> Read the guide first
          </button>
        </div>
      </div>
    </Modal>
  );
}
