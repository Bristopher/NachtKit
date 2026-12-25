import { useEffect, useState } from "react";
import {
  Compass,
  DownloadCloud,
  ExternalLink,
  FolderCog,
  FolderOpen,
  LifeBuoy,
  Monitor,
  Palette,
  Radio,
  Save,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { call, type AppState, type AppUpdateInfo } from "../api";
import { Badge, Modal, Segmented, Spinner, Toggle } from "./ui";

export function SettingsDialog({
  open,
  onOpenChange,
  state,
  onSaved,
  onOpenWizard,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  state: AppState;
  onSaved: () => Promise<void>;
  onOpenWizard?: () => void;
}) {
  const [theme, setTheme] = useState<"dark" | "light">(state.settings.theme);
  const [density, setDensity] = useState<"comfortable" | "compact">(state.settings.density);
  const [motion, setMotion] = useState(state.settings.motion);
  const [gameDir, setGameDir] = useState(state.settings.game_dir);
  const [storageDir, setStorageDir] = useState(state.settings.storage_dir);
  const [steamcmdDir, setSteamcmdDir] = useState(state.settings.steamcmd_dir);
  const [t7patchDir, setT7patchDir] = useState(state.settings.t7patch_dir);
  const [workshopBrowser, setWorkshopBrowser] = useState(state.settings.workshop_browser_enabled);
  const [updateRepo, setUpdateRepo] = useState(state.settings.update_repo);
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [updateBusy, setUpdateBusy] = useState<string | null>(null);
  const [diagBusy, setDiagBusy] = useState<string | null>(null);
  const [portableBusy, setPortableBusy] = useState(false);
  const [shortcutBusy, setShortcutBusy] = useState(false);
  const [bridgeEnabled, setBridgeEnabled] = useState(state.settings.bridge_enabled);
  const [bridgePort, setBridgePort] = useState(String(state.settings.bridge_port));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTheme(state.settings.theme);
    setDensity(state.settings.density);
    setMotion(state.settings.motion);
    setGameDir(state.settings.game_dir);
    setStorageDir(state.settings.storage_dir);
    setSteamcmdDir(state.settings.steamcmd_dir);
    setT7patchDir(state.settings.t7patch_dir);
    setWorkshopBrowser(state.settings.workshop_browser_enabled);
    setUpdateRepo(state.settings.update_repo);
    setUpdateInfo(state.app_update || null);
    setBridgeEnabled(state.settings.bridge_enabled);
    setBridgePort(String(state.settings.bridge_port));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = async () => {
    const port = Number(bridgePort);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      toast.error("Bridge port must be a whole number between 1024 and 65535");
      return;
    }
    setBusy(true);
    try {
      await call("save_settings", {
        theme,
        density,
        motion,
        game_dir: gameDir.trim(),
        storage_dir: storageDir.trim(),
        steamcmd_dir: steamcmdDir.trim(),
        t7patch_dir: t7patchDir.trim(),
        workshop_browser_enabled: workshopBrowser,
        update_repo: updateRepo.trim(),
        bridge_enabled: bridgeEnabled,
        bridge_port: port,
      });
      await onSaved();
      toast.success("Settings saved");
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save settings");
    } finally {
      setBusy(false);
    }
  };

  const browseFor = async (initial: string, setter: (value: string) => void, title: string) => {
    try {
      const picked = await call<{ path: string | null }>("choose_folder", title, initial);
      if (picked.path) setter(picked.path);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the folder picker");
    }
  };

  const copyDiagnostics = async () => {
    setDiagBusy("copy");
    try {
      const result = await call<{ text: string }>("get_diagnostics");
      await navigator.clipboard.writeText(result.text);
      toast.success("Diagnostics copied", { description: "Passwords are redacted." });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not copy diagnostics");
    } finally {
      setDiagBusy(null);
    }
  };

  const saveDiagnostics = async () => {
    setDiagBusy("save");
    try {
      const result = await call<{ path: string }>("save_diagnostics");
      toast.success("Support bundle saved", { description: result.path });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save diagnostics");
    } finally {
      setDiagBusy(null);
    }
  };

  const checkUpdate = async () => {
    setUpdateBusy("check");
    try {
      if (updateRepo.trim() !== state.settings.update_repo) {
        await call("save_settings", { update_repo: updateRepo.trim() });
        await onSaved();
      }
      const info = await call<AppUpdateInfo>("check_app_update");
      setUpdateInfo(info);
      if (info.update_available) toast.info(`NachtKit ${info.latest_version} is available`);
      else if (info.configured) toast.success("NachtKit is up to date");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not check for updates");
    } finally {
      setUpdateBusy(null);
    }
  };

  const updateNow = async () => {
    setUpdateBusy("update");
    try {
      const prepared = await call<{ version: string; release_url?: string }>("prepare_app_update");
      await call("apply_app_update");
      toast.success(`Installing NachtKit ${prepared.version}`, {
        description: "The app closes, replaces its files and restarts automatically.",
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start the update");
      setUpdateBusy(null);
    }
  };

  const openRelease = async (url: string) => {
    try {
      await call("open_url", url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the release page");
    }
  };

  const toggleShortcut = async (kind: "desktop" | "start_menu", value: boolean) => {
    setShortcutBusy(true);
    try {
      const desktop = kind === "desktop" ? value : state.app.shortcuts.desktop;
      const startMenu = kind === "start_menu" ? value : state.app.shortcuts.start_menu;
      await call("set_shortcuts", desktop, startMenu);
      await onSaved();
      const label = kind === "desktop" ? "Desktop" : "Start Menu";
      toast.success(value ? `${label} shortcut added` : `${label} shortcut removed`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update shortcuts");
    } finally {
      setShortcutBusy(false);
    }
  };

  const enablePortable = async () => {
    setPortableBusy(true);
    try {
      const result = await call<{ message: string }>("enable_portable_mode");
      toast.success("Portable mode", { description: result.message, duration: 8000 });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not enable portable mode");
    } finally {
      setPortableBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      eyebrow="Preferences"
      title="Settings"
      description="Saved to settings.json on this PC, never in browser storage."
      width={660}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
            {busy ? <Spinner /> : <Save size={15} />}
            Save settings
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <section>
          <div className="mb-2.5 flex items-center gap-2">
            <Palette size={15} className="text-accent" />
            <span className="card-title !text-[14px]">Appearance</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="card-inset flex items-center justify-between gap-3 p-3">
              <div>
                <div className="text-[12.5px] font-semibold text-ink">Theme</div>
                <div className="text-[11px] text-dim">Dark-first, light is fully supported</div>
              </div>
              <Segmented
                value={theme}
                onChange={setTheme}
                options={[
                  { value: "dark", label: "Dark" },
                  { value: "light", label: "Light" },
                ]}
              />
            </div>
            <div className="card-inset flex items-center justify-between gap-3 p-3">
              <div>
                <div className="text-[12.5px] font-semibold text-ink">Density</div>
                <div className="text-[11px] text-dim">Card padding</div>
              </div>
              <Segmented
                value={density}
                onChange={setDensity}
                options={[
                  { value: "comfortable", label: "Comfortable" },
                  { value: "compact", label: "Compact" },
                ]}
              />
            </div>
          </div>
          <div className="toggle-row mt-2 !px-1">
            <div>
              <div className="text-[12.5px] font-semibold text-ink">Animations and motion</div>
              <div className="text-[11px] text-dim">Turn off for instant transitions and no page motion</div>
            </div>
            <Toggle checked={motion} onCheckedChange={setMotion} label="Animations and motion" />
          </div>
        </section>

        <section>
          <div className="mb-2.5 flex items-center gap-2">
            <FolderCog size={15} className="text-accent" />
            <span className="card-title !text-[14px]">Game and tools</span>
          </div>
          <div className="flex flex-col gap-3">
            <div className="field-label">
              <span>Black Ops III game folder (leave empty to auto-detect across Steam libraries)</span>
              <div className="flex items-center gap-1.5">
                <input
                  className="input input-mono"
                  value={gameDir}
                  onChange={(event) => setGameDir(event.target.value)}
                  placeholder={state.game.game_dir || "Auto-detected from your Steam libraries"}
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm !h-[38px]"
                  onClick={() => void browseFor(gameDir || state.game.game_dir || "", setGameDir, "Choose the Black Ops III game folder")}
                >
                  <FolderOpen size={13} /> Browse
                </button>
              </div>
            </div>
            <div className="field-label">
              <span>Downloads and tools folder (SteamCMD, T7Patch, T7X cache, backups; leave empty for default)</span>
              <div className="flex items-center gap-1.5">
                <input
                  className="input input-mono"
                  value={storageDir}
                  onChange={(event) => setStorageDir(event.target.value)}
                  placeholder={state.app.storage_dir || "AppData\\NachtKit"}
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm !h-[38px]"
                  onClick={() => void browseFor(storageDir || state.app.storage_dir, setStorageDir, "Choose a folder for NachtKit tools and backups")}
                >
                  <FolderOpen size={13} /> Browse
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="field-label">
                <span>SteamCMD folder (leave empty to download on demand)</span>
                <input
                  className="input input-mono"
                  value={steamcmdDir}
                  onChange={(event) => setSteamcmdDir(event.target.value)}
                  placeholder="tools\\steamcmd in the tools folder"
                  spellCheck={false}
                />
              </label>
              <label className="field-label">
                <span>T7Patch folder override</span>
                <input
                  className="input input-mono"
                  value={t7patchDir}
                  onChange={(event) => setT7patchDir(event.target.value)}
                  placeholder="Installed by Protect"
                  spellCheck={false}
                />
              </label>
            </div>
            <div className="text-[11px] leading-relaxed text-dim">
              Changing the tools folder affects new downloads, installs and backups; existing files stay where they are.
              {typeof state.game.disk_free_gb === "number" ? (
                <>
                  {" "}
                  Current game drive: <strong className="text-muted">{state.game.disk_free_gb} GB free</strong>
                  {state.game.disk_space_warn ? ` (BO3 wants about ${state.game.disk_required_gb || 100} GB).` : "."}
                </>
              ) : null}
            </div>
          </div>
        </section>

        <section>
          <div className="mb-2.5 flex items-center gap-2">
            <Sparkles size={15} className="text-accent" />
            <span className="card-title !text-[14px]">Setup and optional features</span>
          </div>
          <div className="card-inset p-3.5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-[12.5px] font-semibold text-ink">Built-in Workshop browser</div>
                <div className="mt-0.5 text-[11.5px] leading-relaxed text-dim">
                  Optional extra: opens Steam Workshop in its own window with a Download with NachtKit bar, no Tampermonkey
                  needed. Leave it off to keep the app light.
                </div>
              </div>
              <Toggle checked={workshopBrowser} onCheckedChange={setWorkshopBrowser} label="Built-in Workshop browser" />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {onOpenWizard ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    onOpenChange(false);
                    onOpenWizard();
                  }}
                >
                  <Sparkles size={13} /> Run setup wizard
                </button>
              ) : null}
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void enablePortable() } disabled={portableBusy}>
                {portableBusy ? <Spinner size={12} /> : <FolderOpen size={13} />}
                {state.app.portable ? "Already portable" : "Enable portable mode"}
              </button>
              <span className="text-[11px] text-dim">
                Portable keeps settings and tools in <span className="mono">NachtKit-data</span> next to the app.
              </span>
            </div>
          </div>
        </section>

        <section>
          <div className="mb-2.5 flex items-center gap-2">
            <Monitor size={15} className="text-accent" />
            <span className="card-title !text-[14px]">Shortcuts</span>
          </div>
          <div className="card-inset flex flex-col gap-2 p-3.5">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold text-ink">Desktop shortcut</div>
                <div className="mt-0.5 break-all font-mono text-[10px] text-dim">{state.app.shortcuts.paths.desktop}</div>
              </div>
              <Toggle
                checked={state.app.shortcuts.desktop}
                onCheckedChange={(value) => void toggleShortcut("desktop", value)}
                disabled={shortcutBusy}
                label="Desktop shortcut"
              />
            </div>
            <div className="flex items-center justify-between gap-4 border-t border-line pt-2">
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold text-ink">Start Menu entry</div>
                <div className="mt-0.5 break-all font-mono text-[10px] text-dim">{state.app.shortcuts.paths.start_menu}</div>
              </div>
              <Toggle
                checked={state.app.shortcuts.start_menu}
                onCheckedChange={(value) => void toggleShortcut("start_menu", value)}
                disabled={shortcutBusy}
                label="Start Menu shortcut"
              />
            </div>
            <div className="text-[11px] leading-relaxed text-dim">
              Only one NachtKit.lnk is kept per location. App updates and reinstalls refresh the same shortcut automatically,
              so Start Menu and Desktop never fill up with duplicates. {state.app.frozen ? "" : "Source-run shortcuts target this PC's Python environment."}
            </div>
          </div>
        </section>

        <section>
          <div className="mb-2.5 flex items-center gap-2">
            <LifeBuoy size={15} className="text-accent" />
            <span className="card-title !text-[14px]">Support and updates</span>
          </div>
          <div className="card-inset p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyDiagnostics()} disabled={diagBusy !== null}>
                {diagBusy === "copy" ? <Spinner size={12} /> : <ShieldCheck size={13} />}
                Copy diagnostics
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void saveDiagnostics()} disabled={diagBusy !== null}>
                {diagBusy === "save" ? <Spinner size={12} /> : <Save size={13} />}
                Save support bundle
              </button>
              <span className="text-[11px] text-dim">Passwords are redacted before anything is copied or saved.</span>
            </div>
            <div className="mt-3 border-t border-line pt-3">
              <div className="flex flex-wrap items-end gap-2">
                <label className="field-label min-w-[240px] flex-1">
                  <span>GitHub release repository (owner/repo)</span>
                  <input
                    className="input input-mono"
                    value={updateRepo}
                    onChange={(event) => setUpdateRepo(event.target.value)}
                    placeholder="Bristopher/NachtKit"
                    spellCheck={false}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm !h-[38px]"
                  onClick={() => void checkUpdate()}
                  disabled={updateBusy !== null}
                >
                  {updateBusy === "check" ? <Spinner size={12} /> : <Compass size={13} />}
                  Check now
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] leading-relaxed text-dim">
                <span>
                  Current version <span className="mono text-ink-soft">{state.app.version}</span>.{" "}
                  {updateInfo
                    ? updateInfo.update_available
                      ? `Version ${updateInfo.latest_version} is available on GitHub.`
                      : updateInfo.configured
                        ? "You are on the latest GitHub release."
                        : updateInfo.message || "No update feed is configured."
                    : "Checks the latest GitHub release for a newer build."}
                </span>
                {updateInfo?.update_available ? <Badge tone="accent">Update available</Badge> : null}
              </div>
              {updateInfo?.update_available || updateInfo?.url ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {updateInfo.update_available && state.app.frozen && updateInfo.asset_name ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void updateNow()}
                      disabled={updateBusy !== null}
                    >
                      {updateBusy === "update" ? <Spinner size={12} /> : <DownloadCloud size={13} />}
                      {updateBusy === "update" ? "Downloading and installing..." : `Update to ${updateInfo.latest_version}`}
                    </button>
                  ) : null}
                  {updateInfo.url ? (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void openRelease(updateInfo.url as string)}>
                      <ExternalLink size={13} /> Open release page
                    </button>
                  ) : null}
                  {updateInfo.update_available && !state.app.frozen ? (
                    <span className="text-[11px] text-dim">Self-update applies to the packaged .exe; download the release for source runs.</span>
                  ) : null}
                </div>
              ) : null}
              {updateInfo?.notes && updateInfo.update_available ? (
                <div className="mt-2 max-h-[96px] overflow-y-auto whitespace-pre-line rounded-xl border border-line bg-panel px-3 py-2 text-[11.5px] leading-relaxed text-muted">
                  {updateInfo.notes.slice(0, 600)}
                </div>
              ) : null}
            </div>
          </div>
        </section>

        <section>
          <div className="mb-2.5 flex items-center gap-2">
            <Radio size={15} className="text-accent" />
            <span className="card-title !text-[14px]">Workshop bridge</span>
          </div>
          <div className="card-inset p-3.5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-[12.5px] font-semibold text-ink">Local bridge server</div>
                <div className="mt-0.5 text-[11.5px] leading-relaxed text-dim">
                  Lets the Tampermonkey userscript (and the rewritten Subscribe button) send workshop items straight to
                  NachtKit. Listens on 127.0.0.1 only.
                </div>
              </div>
              <Toggle checked={bridgeEnabled} onCheckedChange={setBridgeEnabled} label="Local bridge server" />
            </div>
            <div className="mt-3 flex items-end gap-3">
              <label className="field-label w-[160px]">
                <span>Port</span>
                <input
                  className="input input-mono"
                  value={bridgePort}
                  onChange={(event) => setBridgePort(event.target.value.replace(/[^\d]/g, ""))}
                  inputMode="numeric"
                  disabled={!bridgeEnabled}
                />
              </label>
              <div className="pb-2 text-[11.5px] text-dim">
                {state.bridge.running
                  ? `Running on 127.0.0.1:${state.bridge.port}`
                  : state.bridge.error
                    ? `Stopped: ${state.bridge.error}`
                    : "Stopped"}
              </div>
            </div>
          </div>
        </section>

        <div className="rounded-[12px] border border-line bg-bg-raised px-3.5 py-2.5 font-mono text-[10.5px] leading-relaxed text-dim">
          Data folder: {state.app.data_dir}
          {state.app.portable ? " (portable mode)" : ""}
          <br />
          Tools and backups: {state.app.storage_dir}
          <br />
          NachtKit {state.app.version} · local-only desktop app
        </div>
      </div>
    </Modal>
  );
}
