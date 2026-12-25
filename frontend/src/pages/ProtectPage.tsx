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
  LockKeyhole,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  Users,
  Wand2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { call, type T7PatchConfig } from "../api";
import { Badge, Skeleton, Spinner, Toggle } from "../components/ui";
import { formatBytes, formatDate, formatShortDate, relativeTime } from "../lib/format";
import type { PageCtx } from "./types";

function ChecklistRow({
  ok,
  warn,
  children,
}: {
  ok: boolean;
  warn?: boolean;
  children: ReactNode;
}) {
  const color = ok ? "text-good" : warn ? "text-warn" : "text-bad";
  const bg = ok ? "bg-[var(--green-soft)]" : warn ? "bg-[var(--yellow-soft)]" : "bg-[var(--red-soft)]";
  return (
    <div className="flex items-start gap-2.5 py-2">
      <span className={`mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-md ${bg} ${color}`}>
        {ok ? <Check size={12} strokeWidth={3} /> : <X size={12} strokeWidth={3} />}
      </span>
      <span className="text-[12.5px] leading-relaxed text-ink-soft">{children}</span>
    </div>
  );
}

function generatePassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const byte of bytes) out += alphabet[byte % alphabet.length];
  return `nacht-${out.slice(0, 4)}-${out.slice(4)}`;
}

export function ProtectPage({ ctx }: { ctx: PageCtx }) {
  const { state, refreshState, runJob, navigate, remote, refreshRemote } = ctx;
  const { t7patch, t7x, game, settings } = state;
  const job = state.job.current;
  const jobActive = Boolean(job && (job.state === "running" || job.state === "queued"));
  const t7patchJob = jobActive && job?.kind === "t7patch_install";
  const t7xJob = jobActive && job?.kind === "t7x_install";

  const [cfg, setCfg] = useState<T7PatchConfig>(t7patch.config);
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);

  const cfgKey = JSON.stringify(t7patch.config);
  useEffect(() => {
    setCfg(JSON.parse(cfgKey) as T7PatchConfig);
  }, [cfgKey]);

  const dirty = JSON.stringify(cfg) !== cfgKey;
  const latest = t7patch.latest;
  const latestLoading = remote.t7patch === "loading";
  const latestError = remote.t7patch === "error" && !latest;
  const remoteT7x = t7x.remote;
  const t7xLoading = remote.t7x === "loading";

  const updateConfig = <K extends keyof T7PatchConfig>(key: K, value: T7PatchConfig[K]) => {
    setCfg((prev) => ({ ...prev, [key]: value }));
  };

  const saveConfig = async () => {
    setSaving(true);
    try {
      const result = await call<{ written: boolean }>("save_t7patch_config", cfg);
      toast.success("T7Patch config saved", {
        description: result.written
          ? "Written to settings.json and t7patch.conf in the T7Patch folder. T7Patch reads it on next launch."
          : "Saved here; it will be written into the T7Patch folder when you install the patch.",
      });
      await refreshState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save T7Patch config");
    } finally {
      setSaving(false);
    }
  };

  const installPatch = async () => {
    await runJob("t7patch_install", {});
  };

  const installClient = async () => {
    await runJob("t7x_install", {});
  };

  const copyPassword = async () => {
    if (!cfg.networkpassword) return;
    try {
      await navigator.clipboard.writeText(cfg.networkpassword);
      toast.success("Network password copied");
    } catch {
      toast.error("Clipboard is not available; select and copy it manually");
    }
  };

  const openUrl = (url: string) => {
    void call("open_url", url).catch((error) => toast.error(String(error)));
  };

  const checklist = useMemo(
    () => [
      {
        ok: t7patch.installed && !t7patch.update_available,
        warn: t7patch.installed && t7patch.update_available,
        text: t7patch.installed
          ? t7patch.update_available && latest
            ? `T7Patch v${t7patch.version} is installed; v${latest.version} is out and recommended.`
            : `T7Patch v${t7patch.version} (maintained fork) is installed.`
          : "T7Patch is not installed yet.",
      },
      {
        ok: Boolean(t7patch.config.networkpassword),
        text: t7patch.config.networkpassword
          ? "A network password is set, so only friends with the same password can connect."
          : "No network password: anyone who can reach your lobby can talk to the game.",
      },
      {
        ok: t7patch.config.isfriendsonly,
        text: t7patch.config.isfriendsonly
          ? "Friends only is on in the T7Patch config."
          : "Friends only is off; turn it on unless you are deliberately playing public matchmaking.",
      },
      {
        ok: !t7patch.config.autoinstallmods,
        text: t7patch.config.autoinstallmods
          ? "Workshop auto-install is ON. A host can push a mod into your game - turn it off."
          : "Workshop auto-install is off, blocking host-forced workshop mods.",
      },
      {
        ok: settings.launch_mode === "t7patch" || settings.launch_mode === "t7x",
        warn: settings.launch_mode === "t7x",
        text:
          settings.launch_mode === "t7patch"
            ? "Play is set to launch through T7Patch."
            : settings.launch_mode === "t7x"
              ? "Play is set to launch the T7X client, which skips Steam matchmaking."
              : "Play is set to vanilla Steam launch - fine offline, not protected online.",
      },
      {
        ok: true,
        text: "BO3 runs as a standard user; never launch it as administrator. Only install maps or mods you trust.",
      },
    ],
    [t7patch, latest, settings.launch_mode],
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Protect</h1>
          <p className="mt-2 max-w-[690px] text-[13.5px] leading-relaxed text-muted">
            Install T7Patch to patch known Black Ops III remote code execution and crash vulnerabilities. Use a network
            password, Friends only mode, and keep workshop auto-install off.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate("guide")}>
            <ShieldAlert size={13} /> Safety guide
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        <div className="flex flex-col gap-4 xl:col-span-7">
          <section className="card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 flex-none place-items-center rounded-[13px] border border-[var(--accent-line)] bg-[var(--accent-soft)] text-accent">
                  <ShieldCheck size={21} />
                </span>
                <div>
                  <div className="eyebrow mb-1">Recommended protection</div>
                  <h2 className="card-title flex flex-wrap items-center gap-2">
                    T7Patch
                    {t7patch.installed ? (
                      t7patch.update_available ? (
                        <Badge tone="warn">v{t7patch.version} → v{latest?.version || "new"}</Badge>
                      ) : (
                        <Badge tone="good">v{t7patch.version} installed</Badge>
                      )
                    ) : (
                      <Badge tone="bad">Not installed</Badge>
                    )}
                  </h2>
                </div>
              </div>
              {latest ? (
                <div className="text-right">
                  <div className="eyebrow">Latest release</div>
                  <div className="mt-1 text-[12px] font-semibold text-ink-soft">
                    v{latest.version} · {formatShortDate(latest.published_at)}
                  </div>
                </div>
              ) : null}
            </div>

            <p className="mt-3 max-w-[640px] text-[12.5px] leading-relaxed text-muted">
              A community patch for BO3 on Windows that hooks into the game and applies a long list of exploit, crash and FPS
              fixes. The original shiversoftdev build stopped at 2.04 and breaks on the February and September 2026 game
              updates; NachtKit installs the maintained <strong className="text-ink-soft">Scroptss fork</strong>.
            </p>

            {latest ? (
              <div className="mt-3 rounded-xl border border-line bg-bg-raised px-3.5 py-2.5">
                <div className="eyebrow mb-1">What&apos;s new in v{latest.version}</div>
                <div className="text-[12px] leading-relaxed text-muted">
                  {latest.notes
                    ? latest.notes.replace(/[#*_`]/g, "").slice(0, 260)
                    : "See the release notes on GitHub for the full changelog."}
                </div>
              </div>
            ) : latestLoading ? (
              <div className="mt-3 flex flex-col gap-2 rounded-xl border border-line bg-bg-raised px-3.5 py-3">
                <Skeleton className="h-3 w-32" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-[70%]" />
              </div>
            ) : latestError ? (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--red-soft)] bg-[var(--red-soft)] px-3.5 py-2.5 text-[12px] text-bad">
                <CircleAlert size={14} /> Could not reach GitHub for the latest release.
                <button type="button" className="btn btn-ghost btn-sm ml-auto" onClick={() => void refreshRemote()}>
                  <RefreshCw size={12} /> Retry
                </button>
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-primary" onClick={() => void installPatch()} disabled={t7patchJob}>
                {t7patchJob ? <Spinner size={14} /> : <DownloadCloud size={14} />}
                {t7patchJob
                  ? "Installing..."
                  : !t7patch.installed
                    ? `Install T7Patch${latest ? ` v${latest.version}` : ""}`
                    : t7patch.update_available
                      ? `Update to v${latest?.version || "latest"}`
                      : "Reinstall latest T7Patch"}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => void refreshRemote()} disabled={latestLoading}>
                {latestLoading ? <Spinner size={14} /> : <RefreshCw size={14} />}
                Check for updates
              </button>
              {latest ? (
                <button type="button" className="btn btn-ghost" onClick={() => openUrl(latest.html_url)}>
                  <ExternalLink size={14} /> Release page
                </button>
              ) : null}
              {t7patch.installed && t7patch.dir ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => void call("open_path", t7patch.dir).catch((error) => toast.error(String(error)))}
                >
                  <FolderOpen size={14} /> Open folder
                </button>
              ) : null}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10.5px] text-dim">
              {t7patch.installed ? <span>Installed at {t7patch.dir}</span> : <span>Extracted to NachtKit&apos;s tools folder on install</span>}
              {t7patch.checked_at ? <span>last checked {relativeTime(t7patch.checked_at)}</span> : null}
            </div>
          </section>

          <section className="card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="eyebrow mb-1">T7Patch config</div>
                <h2 className="card-title">Session protection</h2>
              </div>
              <Badge tone={dirty ? "warn" : "muted"}>{dirty ? "Unsaved changes" : "Saved"}</Badge>
            </div>
            <p className="mt-1.5 max-w-[620px] text-[12px] leading-relaxed text-muted">
              Written to <span className="mono text-[11px]">settings.json</span> and{" "}
              <span className="mono text-[11px]">t7patch.conf</span> in the T7Patch folder, and applied again every time
              NachtKit launches it.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="field-label">
                <span>Player name (15 characters max)</span>
                <input
                  className="input"
                  maxLength={15}
                  value={cfg.playername}
                  onChange={(event) => updateConfig("playername", event.target.value)}
                  placeholder="Name shown in lobbies"
                  spellCheck={false}
                />
              </label>
              <div className="field-label">
                <span>Network password</span>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <KeyRound size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
                    <input
                      className="input input-mono !pl-8 !pr-9"
                      type={showPassword ? "text" : "password"}
                      value={cfg.networkpassword}
                      onChange={(event) => updateConfig("networkpassword", event.target.value.slice(0, 1023))}
                      placeholder="Shared secret with friends"
                      spellCheck={false}
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      className="absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-dim transition-colors hover:text-ink"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={showPassword ? "Hide network password" : "Show network password"}
                    >
                      {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm !h-[38px]"
                    onClick={() => updateConfig("networkpassword", generatePassword())}
                  >
                    <Wand2 size={13} /> Generate
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm !h-[38px] !px-2.5"
                    onClick={() => void copyPassword()}
                    disabled={!cfg.networkpassword}
                    aria-label="Copy network password"
                  >
                    <Copy size={13} />
                  </button>
                </div>
              </div>
            </div>
            <div className="mt-1.5 text-[11.5px] leading-relaxed text-dim">
              Only players who type the exact same password can connect to you. Share it with friends another way. Clear the
              field if you want normal public matchmaking (and accept the extra risk that comes with random lobbies).
            </div>

            <div className="mt-3 flex flex-col gap-1">
              <div className="toggle-row">
                <div className="flex items-start gap-3">
                  <Users size={16} className="mt-0.5 flex-none text-muted" />
                  <div>
                    <div className="text-[13px] font-semibold text-ink">Friends only</div>
                    <div className="mt-0.5 text-[11.5px] leading-relaxed text-muted">
                      Only Steam friends on your list can send connection requests to the game.
                    </div>
                  </div>
                </div>
                <Toggle checked={cfg.isfriendsonly} onCheckedChange={(value) => updateConfig("isfriendsonly", value)} label="Friends only" />
              </div>
              <div className="toggle-row">
                <div className="flex items-start gap-3">
                  <LockKeyhole size={16} className={`mt-0.5 flex-none ${cfg.autoinstallmods ? "text-bad" : "text-muted"}`} />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold text-ink">Allow workshop auto-install</span>
                      {cfg.autoinstallmods ? <Badge tone="bad">Unsafe</Badge> : <Badge tone="good">Off · recommended</Badge>}
                    </div>
                    <div className="mt-0.5 text-[11.5px] leading-relaxed text-muted">
                      When off, a host selecting a workshop map or mod can no longer make your game download and load it. That
                      was the known workshop RCE path. Keep this off.
                    </div>
                  </div>
                </div>
                <Toggle
                  checked={cfg.autoinstallmods}
                  onCheckedChange={(value) => updateConfig("autoinstallmods", value)}
                  label="Allow workshop auto-install"
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <div className="text-[11.5px] text-dim">
                {dirty
                  ? "Changes are not applied until you save."
                  : t7patch.installed
                    ? "Saved and ready for the next launch."
                    : "Saved here; installed into T7Patch when you install it."}
              </div>
              <div className="flex items-center gap-2">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCfg(t7patch.config)} disabled={!dirty || saving}>
                  Reset
                </button>
                <button type="button" className="btn btn-primary" onClick={() => void saveConfig()} disabled={!dirty || saving}>
                  {saving ? <Spinner size={14} /> : <Check size={14} />}
                  Save patch config
                </button>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 flex-none place-items-center rounded-[13px] border border-[var(--teal-soft)] bg-[var(--teal-soft)] text-teal">
                  <Globe2 size={21} />
                </span>
                <div>
                  <div className="eyebrow mb-1">Optional · community servers</div>
                  <h2 className="card-title flex flex-wrap items-center gap-2">
                    T7X client
                    {t7x.installed ? (
                      t7x.update_available ? (
                        <Badge tone="warn">Update available</Badge>
                      ) : (
                        <Badge tone="good">Installed</Badge>
                      )
                    ) : (
                      <Badge tone="muted">Not installed</Badge>
                    )}
                  </h2>
                </div>
              </div>
              <div className="text-right">
                <div className="eyebrow">Source</div>
                <div className="mt-1 font-mono text-[11px] text-ink-soft">master.bo3.eu/t7x</div>
              </div>
            </div>

            <p className="mt-3 max-w-[640px] text-[12.5px] leading-relaxed text-muted">
              Alterware&apos;s standalone Black Ops III client. It drops <span className="mono text-[11px]">t7x.exe</span> in
              your BO3 folder, has its own server browser and dedicated servers, and does not use Steam matchmaking. Its
              servers are a different scene from Steam lobbies, which is both the fun and a smaller exploit surface. It also
              updates itself; NachtKit downloads the current copy straight from Alterware and keeps a backup.
            </p>

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="card-inset px-3.5 py-2.5">
                <div className="eyebrow mb-1">Current build on Alterware</div>
                {remoteT7x ? (
                  <div className="text-[12px] text-ink-soft">
                    {formatBytes(remoteT7x.size, 1)} ·{" "}
                    {remoteT7x.last_modified ? formatDate(new Date(remoteT7x.last_modified).toISOString(), false) : "date unknown"}
                  </div>
                ) : t7xLoading ? (
                  <Skeleton className="h-4 w-28" />
                ) : (
                  <div className="text-[12px] text-dim">Not checked yet</div>
                )}
              </div>
              <div className="card-inset px-3.5 py-2.5">
                <div className="eyebrow mb-1">Installed in BO3 folder</div>
                <div className="text-[12px] text-ink-soft">
                  {t7x.installed ? (
                    <span className="break-all font-mono text-[10.5px]">{t7x.exe_path}</span>
                  ) : (
                    "No t7x.exe yet"
                  )}
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-primary" onClick={() => void installClient()} disabled={t7xJob || !game.installed}>
                {t7xJob ? <Spinner size={14} /> : <DownloadCloud size={14} />}
                {t7xJob ? "Installing..." : t7x.installed ? (t7x.update_available ? "Update T7X client" : "Reinstall T7X client") : "Install T7X client"}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => void refreshRemote()} disabled={remote.t7x === "loading"}>
                {remote.t7x === "loading" ? <Spinner size={14} /> : <RefreshCw size={14} />}
                Check latest
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => openUrl("https://alterware.dev/docs")}>
                <ExternalLink size={14} /> Alterware docs
              </button>
            </div>
            {!game.installed ? (
              <div className="mt-2.5 text-[11.5px] text-warn">Install BO3 first: T7X has to sit beside BlackOps3.exe.</div>
            ) : null}
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-line bg-bg-raised px-3.5 py-2.5 text-[11.5px] leading-relaxed text-muted">
              <Sparkles size={13} className="mt-0.5 flex-none text-teal" />
              <span>
                Use T7X from the Play page by switching Launch mode to T7X client. NachtKit downloads t7x.exe directly, not
                the Alterware launcher (Alterware recommends against the launcher for T7X).
              </span>
            </div>
          </section>
        </div>

        <div className="flex flex-col gap-4 xl:col-span-5">
          <section className="card">
            <div className="mb-2 flex items-start justify-between gap-3">
              <div>
                <div className="eyebrow mb-1">Readiness</div>
                <h2 className="card-title">Safety checklist</h2>
              </div>
              <Badge tone={checklist.every((item) => item.ok) ? "good" : "warn"}>
                {checklist.filter((item) => item.ok).length}/{checklist.length} good
              </Badge>
            </div>
            <div className="flex flex-col divide-y divide-line">
              {checklist.map((item, index) => (
                <ChecklistRow key={index} ok={item.ok} warn={item.warn}>
                  {item.text}
                </ChecklistRow>
              ))}
            </div>
            <button type="button" className="btn btn-secondary btn-sm mt-3" onClick={() => navigate("guide")}>
              <ShieldAlert size={13} /> Open the safety guide
            </button>
          </section>

          <section className="card border-[color-mix(in_srgb,var(--yellow)_30%,var(--line))]">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-[var(--yellow-soft)] text-warn">
                <TriangleAlert size={17} />
              </span>
              <div>
                <div className="eyebrow mb-1">Risk note</div>
                <h2 className="card-title !text-[15px]">Exploit risk</h2>
                <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                  Black Ops III is a 2015 game with a small active security community. T7Patch patches the known RCEs and
                  crashes, and Treyarch&apos;s 2026 updates fixed some too, but community write-ups say other vectors remain
                  undisclosed. A password-protected private lobby is the safe way to play; public matchmaking is a calculated
                  risk. T7Patch v3.10+ also spoofs your IP and v3.12 blocks unknown Steam P2P requests.
                </p>
                <button type="button" className="btn btn-ghost btn-sm mt-2 !px-2" onClick={() => navigate("guide")}>
                  Open the guide
                </button>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="eyebrow mb-1">From GitHub</div>
            <h2 className="card-title">T7Patch release notes</h2>
            {latest ? (
              <div className="mt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-[15px] font-semibold text-ink">{latest.name}</span>
                  <Badge tone="accent">{latest.tag}</Badge>
                </div>
                <div className="mt-1 font-mono text-[10.5px] text-dim">
                  published {formatDate(latest.published_at, true)} ({relativeTime(latest.published_at)})
                </div>
                <div className="mt-2.5 whitespace-pre-line text-[12px] leading-relaxed text-muted">
                  {latest.notes ? latest.notes.slice(0, 700) : "No release notes were included."}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openUrl(latest.html_url)}>
                    <ExternalLink size={13} /> Open on GitHub
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => openUrl("https://github.com/Scroptss/T7Patch")}>
                    Repository
                  </button>
                </div>
              </div>
            ) : latestLoading ? (
              <div className="mt-3 flex flex-col gap-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-3 w-40" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-[85%]" />
              </div>
            ) : (
              <div className="mt-2 text-[12px] leading-relaxed text-muted">
                Release notes load from GitHub when the machine is online.{" "}
                <button type="button" className="text-accent underline-offset-2 hover:underline" onClick={() => void refreshRemote()}>
                  Try again
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
