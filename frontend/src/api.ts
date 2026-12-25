import { mockCall } from "./mock";

export type PageId = "play" | "library" | "friends" | "tuning" | "protect" | "guide";
export type LaunchMode = "t7patch" | "t7x" | "vanilla";
export type DisplayMode = "windowed" | "fullscreen" | "borderless";

export interface TuningConfig {
  fps_cap_enabled: boolean;
  fps_cap: number;
  vsync: boolean;
  display_mode: DisplayMode;
  worker_threads: number;
  smooth_framerate: boolean;
  max_frame_latency: number;
  serialize_render: boolean;
  restrict_graphics_options: boolean;
}

export interface T7PatchConfig {
  playername: string;
  isfriendsonly: boolean;
  autoinstallmods: boolean;
  networkpassword: string;
}

export interface LaunchOptions {
  pin_affinity: boolean;
  affinity_mask: string;
  kill_overlays: boolean;
  kill_processes: string[];
}

export interface Settings {
  game_dir: string;
  steamcmd_dir: string;
  t7patch_dir: string;
  storage_dir: string;
  theme: "dark" | "light";
  density: "comfortable" | "compact";
  motion: boolean;
  bridge_enabled: boolean;
  bridge_port: number;
  launch_mode: LaunchMode;
  onboarding_done: boolean;
  workshop_browser_enabled: boolean;
  update_repo: string;
  update_manifest_url: string;
  launch: LaunchOptions;
  tuning: TuningConfig;
  t7patch: T7PatchConfig;
  sidebar_collapsed?: boolean;
  [key: string]: unknown;
}

export interface LibraryDiskInfo {
  path: string;
  exists: boolean;
  has_bo3: boolean;
  free_gb: number | null;
}

export interface GameInfo {
  installed: boolean;
  has_exe: boolean;
  game_dir: string | null;
  override: string;
  exe_path: string | null;
  config_path: string | null;
  usermaps_dir: string | null;
  mods_dir: string | null;
  build_id: string | null;
  size_on_disk: number | null;
  workshop_dir: string | null;
  workshop_acf: string | null;
  workshop_acf_ids: string[];
  steam_root: string | null;
  libraries: string[];
  library_details?: LibraryDiskInfo[];
  disk_free_gb?: number | null;
  disk_required_gb?: number;
  disk_space_warn?: boolean;
  config_exists: boolean;
}

export interface TrackedEntry {
  id?: string;
  title?: string;
  kind?: string;
  relative_path?: string;
  target?: string;
  size_bytes?: number;
  file_count?: number;
  time_updated?: number;
  file_size?: number;
  installed_at?: string;
  source?: string;
  update_available?: boolean;
  remote_time_updated?: number;
  last_checked?: string;
  unavailable?: boolean;
}

export interface LibraryItem {
  kind: "map" | "mod";
  folder: string;
  name: string;
  title: string;
  relative_path: string;
  path: string;
  enabled: boolean;
  size_bytes: number;
  file_count: number;
  modified: string | null;
  tracked: TrackedEntry | null;
  item_id: string | null;
  update_available: boolean;
  rollback_available: boolean;
}

export interface LibraryState {
  maps: LibraryItem[];
  mods: LibraryItem[];
  total_items: number;
  total_bytes: number;
  tracked_count: number;
  updates_available: number;
}

export interface WorkshopItem {
  item_id: string;
  path: string;
  size_bytes: number;
  file_count: number;
  modified: string | null;
  kind: "map" | "mod" | "unknown";
  name: string;
  relative_path: string | null;
  error: string | null;
}

export interface WorkshopDetailsItem {
  id: string;
  result: number;
  title: string;
  file_size: number;
  time_updated: number;
  time_created: number;
  preview_url: string;
  creator: string;
  consumer_app_id: number;
  banned: boolean;
  visibility: number;
  description: string;
  tracked?: TrackedEntry | null;
  installed?: boolean;
}

export type WorkshopLookupResult =
  | { kind: "item"; item: WorkshopDetailsItem; tracked: TrackedEntry | null }
  | {
      kind: "collection";
      collection: {
        id: string;
        title: string;
        description: string;
        items: WorkshopDetailsItem[];
        child_count: number;
      };
    }
  | { kind: "batch"; items: WorkshopDetailsItem[] };

export interface FriendPackItem {
  id: string;
  title: string;
  kind: string;
}

export interface FriendPack {
  version: number;
  host: string;
  created_at: string;
  items: FriendPackItem[];
  t7patch?: T7PatchConfig;
  tuning?: TuningConfig;
  launch?: LaunchOptions;
  launch_mode?: LaunchMode;
}

export interface FriendPackPreviewItem extends FriendPackItem {
  installed: boolean;
  size_bytes: number;
}

export interface FriendPackPreview {
  pack: FriendPack;
  items: FriendPackPreviewItem[];
  missing_ids: string[];
  installed_count: number;
  missing_count: number;
}

export interface AppUpdateInfo {
  configured: boolean;
  source?: string;
  repo?: string;
  current_version: string;
  latest_version?: string;
  update_available: boolean;
  url?: string;
  notes?: string;
  checked_at?: string;
  message?: string;
  release_name?: string;
  published_at?: string | null;
  asset_name?: string | null;
  asset_size?: number;
}

export interface ShortcutStatus {
  desktop: boolean;
  start_menu: boolean;
  paths: { desktop: string; start_menu: string };
}

export interface WorkshopFolder {
  items: WorkshopItem[];
  total_bytes: number;
  count: number;
  acf_ids: string[];
  has_dir: boolean;
}

export interface T7PatchRelease {
  tag: string;
  version: string;
  name: string;
  published_at: string | null;
  html_url: string;
  notes: string;
  asset_name: string;
  asset_size: number;
  download_url: string;
}

export interface T7PatchInfo {
  installed: boolean;
  dir: string | null;
  exe_path: string | null;
  version: string | null;
  tag: string | null;
  config: T7PatchConfig;
  latest: T7PatchRelease | null;
  checked_at: string | null;
  update_available: boolean;
}

export interface T7XRemote {
  url: string;
  size: number;
  last_modified: string;
  etag: string;
}

export interface T7XInfo {
  installed: boolean;
  exe_path: string | null;
  downloaded_at: string | null;
  last_modified: string | null;
  etag: string | null;
  source_url: string;
  update_available: boolean;
  remote: T7XRemote | null;
}

export interface TweakState {
  config_exists: boolean;
  tuning: TuningConfig;
  d3dcompiler: { state: string; dll_path: string | null; backup_path: string | null };
  fullscreen_opt: { disabled: boolean; targets: { path: string; exists: boolean; disabled: boolean }[] };
  game_bar: { disabled: boolean; app_capture: number | null; game_dvr: number | null };
  backups: string[];
}

export interface OverlayProcess {
  process: string;
  name: string;
  hint: string;
  running: boolean;
}

export interface SystemInfo {
  hostname: string;
  cpu_name: string;
  cores: number;
  threads: number;
  ram_gb: number;
  gpu_name: string;
  gpu_driver: string;
  gpu_vram_bytes: number;
  refresh_hz: number;
  os: string;
  is_laptop: boolean;
  model: string;
  overlays_running: OverlayProcess[];
}

export interface Preset {
  id: string;
  label: string;
  subtitle: string;
  tuning: TuningConfig;
  affinity_mask: string;
}

export interface BridgeInfo {
  enabled: boolean;
  running: boolean;
  port: number | null;
  requested_port: number;
  error: string | null;
  base_url: string | null;
  install_url: string | null;
  script_url: string | null;
}

export interface JobSnapshot {
  id: string;
  kind: string;
  title: string;
  meta: Record<string, unknown>;
  state: "queued" | "running" | "done" | "error";
  progress: number | null;
  message: string;
  logs: string[];
  result: unknown;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface ActivityEntry {
  id: number;
  at: string;
  kind: string;
  text: string;
  level: "info" | "success" | "warn" | "error" | string;
}

export interface AppState {
  app: {
    name: string;
    version: string;
    data_dir: string;
    storage_dir: string;
    portable: boolean;
    frozen: boolean;
    hostname: string | null;
    shortcuts: ShortcutStatus;
    userscript_source: string | null;
  };
  app_update?: AppUpdateInfo | null;
  settings: Settings;
  game: GameInfo;
  library: LibraryState;
  workshop: WorkshopFolder;
  t7patch: T7PatchInfo;
  t7x: T7XInfo;
  tweaks: TweakState;
  system: SystemInfo;
  known_overlays: OverlayProcess[];
  presets: Preset[];
  bridge: BridgeInfo;
  job: { current: JobSnapshot | null; queued: number };
  activity: ActivityEntry[];
  running: { game_running: boolean; t7x_running: boolean; t7patch_running: boolean };
}

declare global {
  interface Window {
    pywebview?: { api: Record<string, (...args: unknown[]) => Promise<unknown>> };
  }
}

let bridge: Record<string, (...args: unknown[]) => Promise<unknown>> | null = null;
let mode: "bridge" | "mock" = "mock";

function bridgeReady(): boolean {
  const api = window.pywebview?.api;
  return Boolean(api && Object.keys(api).length > 0);
}

export async function initApi(): Promise<"bridge" | "mock"> {
  // pywebview defines window.pywebview.api = {} immediately and fills in the methods
  // when pywebviewready fires, so an empty object is not a usable bridge yet.
  if (!bridgeReady()) {
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      window.addEventListener("pywebviewready", finish, { once: true });
      const started = Date.now();
      const hasPywebview = Boolean(window.pywebview);
      const timeout = hasPywebview ? 20000 : 650;
      const timer = window.setInterval(() => {
        if (bridgeReady() || Date.now() - started > timeout) {
          window.clearInterval(timer);
          finish();
        }
      }, 50);
    });
  }
  if (bridgeReady() && window.pywebview?.api) {
    bridge = window.pywebview.api;
    mode = "bridge";
  } else if (window.pywebview) {
    throw new Error("The desktop bridge opened but never exposed its API. Restart NachtKit.");
  } else {
    mode = "mock";
  }
  return mode;
}

export function apiMode(): "bridge" | "mock" {
  return mode;
}

export async function call<T = unknown>(name: string, ...args: unknown[]): Promise<T> {
  if (bridge && mode === "bridge") {
    const fn = bridge[name];
    if (!fn) throw new Error(`Backend method ${name} is not available`);
    const response = await fn(...args);
    if (response && typeof response === "object" && "ok" in (response as Record<string, unknown>)) {
      const wrapped = response as { ok: boolean; data?: T; error?: string };
      if (!wrapped.ok) throw new Error(wrapped.error || "Unknown backend error");
      return wrapped.data as T;
    }
    return response as T;
  }
  return mockCall<T>(name, args);
}
