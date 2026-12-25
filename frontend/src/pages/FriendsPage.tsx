import {
  Check,
  CircleAlert,
  Copy,
  Download,
  FileDown,
  FileUp,
  KeyRound,
  PackageCheck,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { call, type FriendPack, type FriendPackPreview } from "../api";
import { Badge, EmptyState, Skeleton, Spinner, Toggle } from "../components/ui";
import { formatBytes, formatDate, relativeTime } from "../lib/format";
import type { PageCtx } from "./types";

function CheckBox({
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
      className={`grid h-[18px] w-[18px] flex-none place-items-center rounded-[6px] border transition-colors press ${
        checked ? "border-accent bg-accent text-[var(--accent-ink)]" : "border-line2 bg-bg-raised hover:border-muted"
      }`}
    >
      <Check size={11} strokeWidth={3} className={checked ? "opacity-100" : "opacity-0"} />
    </button>
  );
}

interface CreatedPack {
  code: string;
  pack: FriendPack;
  invite_text: string;
  item_count: number;
}

interface AppliedPack {
  pack: FriendPack;
  steps: string[];
  warnings: string[];
  missing_ids: string[];
  job_id: string | null;
}

export function FriendsPage({ ctx }: { ctx: PageCtx }) {
  const { state, refreshState, navigate } = ctx;
  const { library, t7patch, settings, system } = state;
  const availableItems = useMemo(
    () => [...library.maps, ...library.mods].filter((item) => item.item_id && item.enabled),
    [library],
  );
  const availableKey = availableItems.map((item) => item.item_id).join(",");

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [includePassword, setIncludePassword] = useState(true);
  const [includeTuning, setIncludeTuning] = useState(true);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedPack | null>(null);
  const [savingFile, setSavingFile] = useState(false);

  const [code, setCode] = useState("");
  const [previewBusy, setPreviewBusy] = useState(false);
  const [preview, setPreview] = useState<FriendPackPreview | null>(null);
  const [applyBusy, setApplyBusy] = useState(false);
  const [applyResult, setApplyResult] = useState<AppliedPack | null>(null);
  const [downloadMissing, setDownloadMissing] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const ids = availableItems.map((item) => item.item_id as string);
    setSelected((prev) => {
      if (prev.size === 0) return new Set(ids);
      const valid = new Set(ids);
      return new Set([...prev].filter((id) => valid.has(id)));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableKey]);

  const passwordSet = Boolean(t7patch.config.networkpassword);
  const allSelected = availableItems.length > 0 && selected.size === availableItems.length;

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Clipboard is not available; select the text and copy it manually");
    }
  };

  const createPack = async () => {
    setCreating(true);
    setApplyResult(null);
    try {
      const result = await call<CreatedPack>("create_friend_pack", {
        include_password: includePassword,
        include_tuning: includeTuning,
        item_ids: [...selected],
      });
      setCreated(result);
      toast.success("Invite pack ready", {
        description: `${result.item_count} item(s) · password ${includePassword && passwordSet ? "included" : "not included"}`,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the pack");
    } finally {
      setCreating(false);
    }
  };

  const savePackFile = async () => {
    if (!created) return;
    setSavingFile(true);
    try {
      const result = await call<{ saved: boolean; path: string | null }>(
        "save_external_file",
        `nachtkit-pack-${(created.pack.host || "host").replace(/[^A-Za-z0-9_-]+/g, "-")}.nachtkit`,
        `${created.code}\n`,
      );
      if (result.saved) toast.success("Pack file saved", { description: result.path || undefined });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the pack file");
    } finally {
      setSavingFile(false);
    }
  };

  const reviewPack = async (input?: string) => {
    const value = (input ?? code).trim();
    if (!value) {
      toast.error("Paste a friend pack code or choose a .nachtkit file first");
      return;
    }
    setPreviewBusy(true);
    setApplyResult(null);
    try {
      const result = await call<FriendPackPreview>("preview_friend_pack", value);
      setPreview(result);
      setCode(value);
    } catch (error) {
      setPreview(null);
      toast.error(error instanceof Error ? error.message : "That pack could not be read");
    } finally {
      setPreviewBusy(false);
    }
  };

  const applyPack = async () => {
    if (!preview) return;
    setApplyBusy(true);
    try {
      const result = await call<AppliedPack>("apply_friend_pack", code.trim(), downloadMissing);
      setApplyResult(result);
      const queued = result.missing_ids.length;
      toast.success(`Pack from ${result.pack.host} applied`, {
        description: queued && downloadMissing ? `${queued} missing item(s) are downloading in the job panel` : "Everything was already installed",
      });
      await refreshState();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not apply the pack");
    } finally {
      setApplyBusy(false);
    }
  };

  const onFilePicked = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      setCode(text.trim());
      await reviewPack(text.trim());
    } catch {
      toast.error("Could not read that file");
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="page-title">Play together</h1>
        <p className="mt-2 max-w-[720px] text-[13.5px] leading-relaxed text-muted">
          Share your network password, tuning, and custom map list in one invite pack. Your friend applies it once to match
          your session and downloads any missing items without subscribing.
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        <section className="card xl:col-span-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="eyebrow mb-1">Host</div>
              <h2 className="card-title">Create an invite pack</h2>
            </div>
            <span className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--accent-line)] bg-[var(--accent-soft)] text-accent">
              <Send size={18} />
            </span>
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
            Pick what travels with the invite. The code contains only settings and workshop item IDs, never files or paths.
          </p>

          <div className="mt-3 flex flex-col gap-1 rounded-xl border border-line bg-bg-raised px-2 py-1">
            <div className="toggle-row !px-2 !py-2">
              <div className="flex items-start gap-2.5">
                <KeyRound size={15} className="mt-0.5 flex-none text-accent" />
                <div>
                  <div className="text-[12.5px] font-semibold text-ink">Include network password</div>
                  <div className="mt-0.5 text-[11px] leading-relaxed text-muted">
                    {passwordSet
                      ? "Friend's T7Patch gets the same password, Friends only and auto-install off."
                      : "No network password is set yet. Set one on Protect first so the pack can include it."}
                  </div>
                </div>
              </div>
              <Toggle checked={includePassword} onCheckedChange={setIncludePassword} label="Include network password" />
            </div>
            <div className="toggle-row !px-2 !py-2">
              <div className="flex items-start gap-2.5">
                <SlidersHorizontal size={15} className="mt-0.5 flex-none text-accent" />
                <div>
                  <div className="text-[12.5px] font-semibold text-ink">Include tuning and launch preset</div>
                  <div className="mt-0.5 text-[11px] leading-relaxed text-muted">
                    FPS cap, display mode, worker threads, CPU affinity mask, launch mode and overlay-close preference.
                  </div>
                </div>
              </div>
              <Toggle checked={includeTuning} onCheckedChange={setIncludeTuning} label="Include tuning and launch preset" />
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <div>
              <div className="eyebrow">Items to send</div>
              <div className="mt-0.5 text-[11px] text-dim">Local items with a workshop ID (disabled items skipped)</div>
            </div>
            {availableItems.length > 0 ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSelected(allSelected ? new Set() : new Set(availableItems.map((i) => i.item_id as string)))}
              >
                {allSelected ? "Clear all" : `Select all (${availableItems.length})`}
              </button>
            ) : null}
          </div>

          {availableItems.length === 0 ? (
            <div className="mt-2 rounded-xl border border-dashed border-line px-3 py-4 text-[12px] leading-relaxed text-muted">
              No workshop-tracked local items yet. You can still send the password and tuning, or{" "}
              <button type="button" className="font-semibold text-accent hover:underline" onClick={() => navigate("library", "downloader")}>
                download some items first
              </button>
              .
            </div>
          ) : (
            <div className="mt-2 flex max-h-[230px] flex-col gap-1.5 overflow-y-auto pr-1">
              {availableItems.map((item) => {
                const id = item.item_id as string;
                const checked = selected.has(id);
                return (
                  <div
                    key={id}
                    role="checkbox"
                    aria-checked={checked}
                    aria-label={`Select ${item.title}`}
                    tabIndex={0}
                    onClick={() =>
                      setSelected((prev) => {
                        const next = new Set(prev);
                        if (next.has(id)) next.delete(id);
                        else next.add(id);
                        return next;
                      })
                    }
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelected((prev) => {
                          const next = new Set(prev);
                          if (next.has(id)) next.delete(id);
                          else next.add(id);
                          return next;
                        });
                      }
                    }}
                    className="list-row !p-2.5 cursor-pointer text-left"
                  >
                    <span
                      className={`grid h-[18px] w-[18px] flex-none place-items-center rounded-[6px] border transition-colors ${
                        checked ? "border-accent bg-accent text-[var(--accent-ink)]" : "border-line2 bg-bg-raised"
                      }`}
                      aria-hidden="true"
                    >
                      <Check size={11} strokeWidth={3} className={checked ? "opacity-100" : "opacity-0"} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-semibold text-ink">{item.title}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-dim">
                        {id} · {formatBytes(item.size_bytes)}
                      </div>
                    </div>
                    <Badge tone={item.kind === "map" ? "teal" : "accent"}>{item.kind === "map" ? "Map" : "Mod"}</Badge>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-primary" onClick={() => void createPack()} disabled={creating}>
              {creating ? <Spinner size={14} /> : <Send size={14} />}
              {creating ? "Building..." : "Create invite pack"}
            </button>
            {!passwordSet ? (
              <button type="button" className="btn btn-secondary" onClick={() => navigate("protect")}>
                <ShieldCheck size={14} /> Set a network password
              </button>
            ) : null}
          </div>

          {created ? (
            <div className="mt-4 rounded-2xl border border-[var(--accent-line)] bg-[var(--accent-soft)] p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="accent">Pack ready</Badge>
                <span className="text-[11.5px] text-muted">
                  {created.item_count} item(s) · from {created.pack.host}
                  {created.pack.t7patch ? (created.pack.t7patch.networkpassword ? " · password included" : " · no password") : ""}
                </span>
              </div>
              <textarea
                readOnly
                className="input input-mono mt-2.5 h-[92px] resize-none !py-2 leading-relaxed"
                value={created.code}
                onFocus={(event) => event.currentTarget.select()}
                aria-label="Friend pack code"
              />
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void copy(created.code, "Pack code")}>
                  <Copy size={13} /> Copy code
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copy(created.invite_text, "Invite message")}>
                  <Users size={13} /> Copy plain invite
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void savePackFile()} disabled={savingFile}>
                  {savingFile ? <Spinner size={12} /> : <FileDown size={13} />}
                  Save .nachtkit file
                </button>
              </div>
              <div className="mt-2 text-[11px] leading-relaxed text-muted">
                Send the code or plain invite to your friend. The plain invite includes the one-line setup steps for someone
                who has not installed NachtKit yet.
              </div>
            </div>
          ) : null}
        </section>

        <section className="card xl:col-span-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="eyebrow mb-1">Friend</div>
              <h2 className="card-title">Have an invite code?</h2>
            </div>
            <span className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--teal-soft)] bg-[var(--teal-soft)] text-teal">
              <PackageCheck size={18} />
            </span>
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
            Paste the code your host sent, or open their <span className="mono text-[11px]">.nachtkit</span> file. Review
            what changes before anything is applied.
          </p>

          <div className="mt-3">
            <textarea
              className="input input-mono h-[104px] resize-none !py-2.5 leading-relaxed"
              placeholder="NK1-eyJ2ZXJzaW9uIjoxLCJob3N0Ijoi..."
              value={code}
              onChange={(event) => setCode(event.target.value)}
              aria-label="Friend pack code"
              spellCheck={false}
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-primary" onClick={() => void reviewPack()} disabled={previewBusy || !code.trim()}>
                {previewBusy ? <Spinner size={14} /> : <FileUp size={14} />}
                {previewBusy ? "Reading..." : "Review pack"}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => fileInputRef.current?.click()}>
                <Upload size={14} /> Open .nachtkit file
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".nachtkit,.json,.txt"
                className="hidden"
                onChange={(event) => {
                  void onFilePicked(event.target.files?.[0] || null);
                  event.target.value = "";
                }}
              />
              {code ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setCode("");
                    setPreview(null);
                    setApplyResult(null);
                  }}
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>

          {previewBusy && !preview ? (
            <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-line bg-bg-raised p-4">
              <Skeleton className="h-4 w-[45%]" />
              <Skeleton className="h-3 w-[65%]" />
              <Skeleton className="h-10 w-full !rounded-xl" />
              <Skeleton className="h-10 w-full !rounded-xl" />
            </div>
          ) : null}

          {preview ? (
            <div className="mt-4 rounded-2xl border border-line bg-bg-raised p-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="eyebrow mb-1">Invite from</div>
                  <div className="font-display text-[16px] font-semibold tracking-[-0.015em] text-ink">{preview.pack.host}</div>
                  <div className="mt-0.5 font-mono text-[10.5px] text-dim">{relativeTime(preview.pack.created_at)}</div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {preview.pack.t7patch?.networkpassword ? <Badge tone="good">Password included</Badge> : <Badge tone="warn">No password</Badge>}
                  {preview.pack.tuning ? <Badge tone="teal">Tuning included</Badge> : null}
                  {preview.missing_count > 0 ? (
                    <Badge tone="warn">{preview.missing_count} to download</Badge>
                  ) : (
                    <Badge tone="good">All items present</Badge>
                  )}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded-xl border border-line bg-panel px-3 py-2.5">
                  <div className="eyebrow mb-1 !text-[9.5px]">Protection</div>
                  <div className="text-[12px] leading-relaxed text-ink-soft">
                    {preview.pack.t7patch
                      ? preview.pack.t7patch.networkpassword
                        ? "Network password is set from the pack, Friends only on, auto-install off."
                        : "No password in the pack; your existing password stays, Friends only on, auto-install off."
                      : "No T7Patch config in the pack; Friends only on, auto-install off."}
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-panel px-3 py-2.5">
                  <div className="eyebrow mb-1 !text-[9.5px]">Tuning</div>
                  <div className="text-[12px] leading-relaxed text-ink-soft">
                    {preview.pack.tuning
                      ? `${preview.pack.tuning.fps_cap_enabled ? `${preview.pack.tuning.fps_cap} FPS cap` : "Uncapped"}, ${preview.pack.tuning.display_mode}, WorkerThreads ${preview.pack.tuning.worker_threads}${preview.pack.launch ? `, affinity ${preview.pack.launch.affinity_mask}` : ""}.`
                      : "No tuning values in the pack."}
                  </div>
                </div>
              </div>

              {preview.items.length > 0 ? (
                <div className="mt-3">
                  <div className="eyebrow mb-1.5">Items ({preview.items.length})</div>
                  <div className="flex max-h-[190px] flex-col gap-1.5 overflow-y-auto pr-1">
                    {preview.items.map((item) => (
                      <div key={item.id} className="flex items-center gap-2.5 rounded-lg border border-line bg-panel px-2.5 py-2">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] font-semibold text-ink">{item.title}</span>
                          <span className="mt-0.5 block font-mono text-[10px] text-dim">
                            {item.id}
                            {item.size_bytes ? ` · ${formatBytes(item.size_bytes)}` : ""}
                          </span>
                        </span>
                        {item.installed ? <Badge tone="good">Installed</Badge> : <Badge tone="warn">Will download</Badge>}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" className="btn btn-primary" onClick={() => void applyPack()} disabled={applyBusy}>
                  {applyBusy ? <Spinner size={14} /> : <Download size={14} />}
                  {applyBusy
                    ? "Applying..."
                    : preview.missing_count > 0 && downloadMissing
                      ? `Apply pack and download ${preview.missing_count} item${preview.missing_count === 1 ? "" : "s"}`
                      : "Apply pack"}
                </button>
                {preview.missing_count > 0 ? (
                  <label className="flex items-center gap-2 text-[11.5px] text-muted">
                    <CheckBox checked={downloadMissing} onChange={() => setDownloadMissing((value) => !value)} label="Download missing items" />
                    Download missing items with SteamCMD
                  </label>
                ) : null}
              </div>
              {preview.pack.launch ? (
                <div className="mt-2 text-[11px] leading-relaxed text-dim">
                  Launch mode: {preview.pack.launch_mode || "keep yours"} · CPU affinity {preview.pack.launch.affinity_mask} ·{" "}
                  {preview.pack.launch.kill_overlays ? "closes selected overlays on launch" : "overlays stay open"}.
                </div>
              ) : null}
            </div>
          ) : null}

          {applyResult ? (
            <div className="mt-3 rounded-2xl border border-[color-mix(in_srgb,var(--green)_35%,var(--line))] bg-[var(--green-soft)] p-3.5">
              <div className="flex items-center gap-2">
                <PackageCheck size={16} className="text-good" />
                <span className="text-[13px] font-semibold text-ink">Pack applied</span>
                {applyResult.job_id ? <Badge tone="accent">Downloading in job panel</Badge> : <Badge tone="good">Nothing to download</Badge>}
              </div>
              {applyResult.steps.length > 0 ? (
                <ul className="mt-2 flex flex-col gap-1 text-[12px] leading-relaxed text-ink-soft">
                  {applyResult.steps.map((step, index) => (
                    <li key={index} className="flex items-start gap-1.5">
                      <Check size={12} className="mt-0.5 flex-none text-good" />
                      {step}
                    </li>
                  ))}
                </ul>
              ) : null}
              {applyResult.warnings.length > 0 ? (
                <div className="mt-2 rounded-xl border border-[var(--yellow-soft)] bg-[var(--yellow-soft)] px-3 py-2 text-[11.5px] leading-relaxed text-ink-soft">
                  {applyResult.warnings.map((warning, index) => (
                    <div key={index} className="flex items-start gap-1.5">
                      <CircleAlert size={12} className="mt-0.5 flex-none text-warn" />
                      {warning}
                    </div>
                  ))}
                </div>
              ) : null}
              <div className="mt-2 text-[11px] leading-relaxed text-muted">
                Tuning is written to BO3&apos;s config.ini, protection goes to T7Patch, and missing items download into your
                local library. Launch with T7Patch when the job finishes.
              </div>
            </div>
          ) : null}
        </section>
      </div>

      <section className="card !py-3.5">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 text-[11.5px] text-muted">
          <span className="flex items-center gap-1.5">
            <ShieldCheck size={13} className="text-good" /> Password, Friends only and auto-install-off travel with the pack.
          </span>
          <span className="flex items-center gap-1.5">
            <Check size={13} className="text-good" /> Maps and mods download with SteamCMD, never through subscriptions.
          </span>
          <span className="flex items-center gap-1.5">
            <Check size={13} className="text-good" /> You can still change anything later in Tuning, Protect or Library.
          </span>
        </div>
      </section>
    </div>
  );
}
