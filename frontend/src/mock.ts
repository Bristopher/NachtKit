import type {
  ActivityEntry,
  AppState,
  JobSnapshot,
  LibraryItem,
  T7PatchRelease,
  TuningConfig,
  WorkshopDetailsItem,
  WorkshopItem,
} from "./api";
import pkg from "../package.json";

const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

function ago(minutes: number): string {
  const date = new Date(Date.now() - minutes * 60_000);
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function isoNow(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

const baseTuning: TuningConfig = {
  fps_cap_enabled: true,
  fps_cap: 120,
  vsync: false,
  display_mode: "fullscreen",
  worker_threads: 2,
  smooth_framerate: false,
  max_frame_latency: 0,
  serialize_render: false,
  restrict_graphics_options: false,
};

const HE: T7PatchRelease = {
  tag: "v.3.13",
  version: "3.13",
  name: "v3.13",
  published_at: "2026-12-22T06:41:37Z",
  html_url: "https://github.com/Scroptss/T7Patch/releases/tag/v.3.13",
  notes: "Fixes connection issues (#45, #46, #49).",
  asset_name: "t7patch_3.13.Windows.Only.zip",
  asset_size: 5_061_786,
  download_url: "https://github.com/Scroptss/T7Patch/releases/download/v.3.13/t7patch_3.13.Windows.Only.zip",
};

function makeMap(
  folder: string,
  title: string,
  size: number,
  files: number,
  modifiedAgo: number,
  tracked?: { id: string; update?: boolean; timeUpdated?: number },
): LibraryItem {
  return {
    kind: "map",
    folder,
    name: folder,
    title,
    relative_path: `usermaps/${folder}`,
    path: `F:\\SteamLibrary\\steamapps\\common\\Call of Duty Black Ops III\\usermaps\\${folder}`,
    enabled: true,
    size_bytes: size,
    file_count: files,
    modified: ago(modifiedAgo),
    tracked: tracked
      ? {
          id: tracked.id,
          title,
          kind: "map",
          relative_path: `usermaps/${folder}`,
          time_updated: tracked.timeUpdated ?? 1_766_000_000,
          update_available: Boolean(tracked.update),
          last_checked: ago(180),
        }
      : null,
    item_id: tracked?.id ?? null,
    update_available: Boolean(tracked?.update),
    rollback_available: false,
  };
}

function makeMod(
  folder: string,
  title: string,
  size: number,
  files: number,
  modifiedAgo: number,
  tracked?: { id: string; update?: boolean },
): LibraryItem {
  return {
    kind: "mod",
    folder,
    name: folder,
    title,
    relative_path: `mods/${folder}`,
    path: `F:\\SteamLibrary\\steamapps\\common\\Call of Duty Black Ops III\\mods\\${folder}`,
    enabled: true,
    size_bytes: size,
    file_count: files,
    modified: ago(modifiedAgo),
    tracked: tracked
      ? {
          id: tracked.id,
          title,
          kind: "mod",
          relative_path: `mods/${folder}`,
          time_updated: 1_766_000_000,
          update_available: Boolean(tracked.update),
          last_checked: ago(180),
        }
      : null,
    item_id: tracked?.id ?? null,
    update_available: Boolean(tracked?.update),
    rollback_available: false,
  };
}

const workshopItems: WorkshopItem[] = [
  {
    item_id: "1638465081",
    path: "F:\\SteamLibrary\\steamapps\\workshop\\content\\311210\\1638465081",
    size_bytes: 12.4 * MB,
    file_count: 8,
    modified: ago(1400),
    kind: "mod",
    name: "The Kermit Mod",
    relative_path: "mods/The Kermit Mod",
    error: null,
  },
  {
    item_id: "2926551695",
    path: "F:\\SteamLibrary\\steamapps\\workshop\\content\\311210\\2926551695",
    size_bytes: 1.82 * GB,
    file_count: 41,
    modified: ago(2800),
    kind: "map",
    name: "zm_rooftops",
    relative_path: "usermaps/zm_rooftops",
    error: null,
  },
  {
    item_id: "2112345678",
    path: "F:\\SteamLibrary\\steamapps\\workshop\\content\\311210\\2112345678",
    size_bytes: 438 * MB,
    file_count: 23,
    modified: ago(4200),
    kind: "map",
    name: "zm_moonbase",
    relative_path: "usermaps/zm_moonbase",
    error: null,
  },
];

function makeState(): AppState {
  const maps = [
    makeMap("zm_abandoned_lab", "Abandoned Laboratory", 1.42 * GB, 38, 5200, { id: "2718453910", update: true }),
    makeMap("zm_verruckt_reborn", "Verrückt: Reborn", 890 * MB, 29, 8400, { id: "2661204831" }),
    makeMap("zm_facility_115", "Facility 115", 1.15 * GB, 31, 12000),
  ];
  const mods = [
    makeMod("Cold War Arsenal", "Cold War Arsenal", 244 * MB, 89, 3000, { id: "2199384210", update: true }),
    makeMod("Perk Overhaul Plus", "Perk Overhaul Plus", 18.6 * MB, 16, 6500, { id: "2550112304" }),
    { ...makeMod("Reinhard Lighting", "Reinhard's Lighting", 7.4 * MB, 11, 15000), enabled: false },
  ];
  if (maps[1]) maps[1].rollback_available = true;
  const activity: ActivityEntry[] = [
    { id: 8, at: ago(3), kind: "tuning", text: "Applied BO3 tuning (4 changes); backup config.ini.bak-nachtkit-20261222-041230", level: "success" },
    { id: 7, at: ago(180), kind: "workshop", text: "Checked 4 tracked items: 2 updates available", level: "info" },
    { id: 6, at: ago(186), kind: "library", text: "Removed local item usermaps/zm_old_house (2.1 GB freed)", level: "info" },
    { id: 5, at: ago(1200), kind: "t7patch", text: "Saved T7Patch config (friends only on, auto-install mods off, password set)", level: "info" },
    { id: 4, at: ago(1500), kind: "launch", text: "Launched Black Ops III with T7Patch; closed 1 overlay", level: "success" },
  ];
  return {
    app: {
      name: "NachtKit",
      version: pkg.version,
      data_dir: "C:\\Users\\Player\\AppData\\Local\\NachtKit",
      storage_dir: "C:\\Users\\Player\\AppData\\Local\\NachtKit",
      portable: false,
      frozen: false,
      hostname: "DEMO-PC",
      shortcuts: {
        desktop: false,
        start_menu: false,
        paths: {
          desktop: "C:\\Users\\Player\\Desktop\\NachtKit.lnk",
          start_menu: "C:\\Users\\Player\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\NachtKit.lnk",
        },
      },
      userscript_source: null,
    },
    app_update: null,
    settings: {
      game_dir: "",
      steamcmd_dir: "",
      t7patch_dir: "C:\\Users\\Player\\AppData\\Local\\NachtKit\\tools\\t7patch\\v.3.13",
      storage_dir: "",
      theme: "dark",
      density: "comfortable",
      motion: true,
      bridge_enabled: true,
      bridge_port: 53115,
      launch_mode: "t7patch",
      onboarding_done: true,
      workshop_browser_enabled: true,
      update_repo: "Bristopher/NachtKit",
      update_manifest_url: "",
      launch: {
        pin_affinity: true,
        affinity_mask: "0xFF",
        kill_overlays: true,
        kill_processes: ["Discord.exe", "Overwolf.exe", "obs64.exe"],
      },
      tuning: baseTuning,
      t7patch: {
        playername: "Player",
        isfriendsonly: true,
        autoinstallmods: false,
        networkpassword: "115-nacht-kit",
      },
    },
    game: {
      installed: true,
      has_exe: true,
      override: "",
      game_dir: "F:\\SteamLibrary\\steamapps\\common\\Call of Duty Black Ops III",
      exe_path: "F:\\SteamLibrary\\steamapps\\common\\Call of Duty Black Ops III\\BlackOps3.exe",
      config_path: "F:\\SteamLibrary\\steamapps\\common\\Call of Duty Black Ops III\\players\\config.ini",
      usermaps_dir: "F:\\SteamLibrary\\steamapps\\common\\Call of Duty Black Ops III\\usermaps",
      mods_dir: "F:\\SteamLibrary\\steamapps\\common\\Call of Duty Black Ops III\\mods",
      build_id: "24784313",
      size_on_disk: 64_200_000_000,
      workshop_dir: "F:\\SteamLibrary\\steamapps\\workshop\\content\\311210",
      workshop_acf: "F:\\SteamLibrary\\steamapps\\workshop\\appworkshop_311210.acf",
      workshop_acf_ids: ["1638465081", "2926551695", "2112345678"],
      steam_root: "C:\\Program Files (x86)\\Steam",
      libraries: ["C:\\Program Files (x86)\\Steam", "F:\\SteamLibrary"],
      library_details: [
        { path: "C:\\Program Files (x86)\\Steam", exists: true, has_bo3: false, free_gb: 77.9 },
        { path: "F:\\SteamLibrary", exists: true, has_bo3: true, free_gb: 499.5 },
      ],
      disk_free_gb: 499.5,
      disk_required_gb: 100,
      disk_space_warn: false,
      config_exists: true,
    },
    library: {
      maps,
      mods,
      total_items: maps.length + mods.length,
      total_bytes: [...maps, ...mods].reduce((sum, item) => sum + item.size_bytes, 0),
      tracked_count: 4,
      updates_available: 2,
    },
    workshop: {
      items: workshopItems,
      total_bytes: workshopItems.reduce((sum, item) => sum + item.size_bytes, 0),
      count: workshopItems.length,
      acf_ids: workshopItems.map((item) => item.item_id),
      has_dir: true,
    },
    t7patch: {
      installed: true,
      dir: "C:\\Users\\Player\\AppData\\Local\\NachtKit\\tools\\t7patch\\v.3.13",
      exe_path: "C:\\Users\\Player\\AppData\\Local\\NachtKit\\tools\\t7patch\\v.3.13\\t7dwidm_protect.exe",
      version: "3.12",
      tag: "v.3.12",
      config: {
        playername: "Player",
        isfriendsonly: true,
        autoinstallmods: false,
        networkpassword: "115-nacht-kit",
      },
      latest: HE,
      checked_at: ago(12),
      update_available: true,
    },
    t7x: {
      installed: false,
      exe_path: null,
      downloaded_at: null,
      last_modified: null,
      etag: null,
      source_url: "https://master.bo3.eu/t7x/t7x.exe",
      update_available: false,
      remote: {
        url: "https://master.bo3.eu/t7x/t7x.exe",
        size: 2_815_488,
        last_modified: "Sun, 24 May 2026 14:34:04 GMT",
        etag: '"6a130c5c-2af600"',
      },
    },
    tweaks: {
      config_exists: true,
      tuning: baseTuning,
      d3dcompiler: {
        state: "present",
        dll_path: "F:\\SteamLibrary\\steamapps\\common\\Call of Duty Black Ops III\\d3dcompiler_46.dll",
        backup_path: "F:\\SteamLibrary\\steamapps\\common\\Call of Duty Black Ops III\\d3dcompiler_46.dll.nachtkit-bak",
      },
      fullscreen_opt: {
        disabled: true,
        targets: [
          { path: "F:\\SteamLibrary\\steamapps\\common\\Call of Duty Black Ops III\\BlackOps3.exe", exists: true, disabled: true },
          { path: "F:\\SteamLibrary\\steamapps\\common\\Call of Duty Black Ops III\\t7x.exe", exists: false, disabled: false },
        ],
      },
      game_bar: { disabled: false, app_capture: 1, game_dvr: 1 },
      backups: ["config.ini.bak-nachtkit-20261222-041230", "config.ini.bak-nachtkit-20261218-232241"],
    },
    system: {
      hostname: "DEMO-PC",
      cpu_name: "Example 24-Core CPU",
      cores: 24,
      threads: 24,
      ram_gb: 31.4,
      gpu_name: "NVIDIA GeForce RTX 4060 Laptop GPU",
      gpu_driver: "32.0.16.2101",
      gpu_vram_bytes: 0,
      refresh_hz: 240,
      os: "Microsoft Windows 11 Pro 26300",
      is_laptop: true,
      model: "Demo Laptop",
      overlays_running: [
        { process: "Discord.exe", name: "Discord", hint: "Closes the Discord app and its in-game overlay", running: true },
        { process: "Overwolf.exe", name: "Overwolf", hint: "Known to crash BO3 while T7Patch loads", running: true },
      ],
    },
    known_overlays: [
      { process: "Discord.exe", name: "Discord", hint: "Closes the Discord app and its in-game overlay", running: true },
      { process: "Overwolf.exe", name: "Overwolf", hint: "Known to crash BO3 while T7Patch loads", running: true },
      { process: "OverwolfBrowser.exe", name: "Overwolf Browser", hint: "Overwolf helper window", running: false },
      { process: "OverwolfHelper.exe", name: "Overwolf Helper", hint: "Overwolf helper process", running: false },
      { process: "obs64.exe", name: "OBS Studio", hint: "OBS hooks the game for capture and overlay", running: false },
      { process: "GameBar.exe", name: "Xbox Game Bar", hint: "Windows Game Bar overlay", running: false },
      { process: "NVIDIA Share.exe", name: "NVIDIA Share", hint: "NVIDIA overlay", running: false },
      { process: "RTSS.exe", name: "RTSS", hint: "RivaTuner Statistics Server on-screen display", running: false },
    ],
    presets: [
      { id: "auto", label: "Auto", subtitle: "Detected for this PC", tuning: { ...baseTuning, fps_cap: 120 }, affinity_mask: "0xFF" },
      {
        id: "laptop",
        label: "Laptop preset",
        subtitle: "120 FPS cap · 8-thread affinity · many-core CPUs",
        tuning: { ...baseTuning, fps_cap: 120 },
        affinity_mask: "0xFF",
      },
      {
        id: "desktop",
        label: "Desktop preset",
        subtitle: "117 FPS cap · 16-thread affinity · 120 Hz displays",
        tuning: { ...baseTuning, fps_cap: 117 },
        affinity_mask: "0xFFFF",
      },
    ],
    bridge: {
      enabled: true,
      running: true,
      port: 53115,
      requested_port: 53115,
      error: null,
      base_url: "http://127.0.0.1:53115",
      install_url: "http://127.0.0.1:53115/nachtkit-workshop.user.js",
      script_url: "http://127.0.0.1:53115/nachtkit-workshop.user.js",
    },
    job: { current: null, queued: 0 },
    activity,
    running: { game_running: false, t7x_running: false, t7patch_running: false },
  };
}

let state = makeState();
let mockJob: JobSnapshot | null = null;
let activitySeq = 20;

function mergeDeep<T extends Record<string, any>>(base: T, patch: Record<string, any>): T {
  const out: Record<string, any> = { ...base };
  for (const [key, value] of Object.entries(patch || {})) {
    if (value && typeof value === "object" && !Array.isArray(value) && base[key] && typeof base[key] === "object") {
      out[key] = mergeDeep(base[key], value);
    } else {
      out[key] = value;
    }
  }
  return out as T;
}

function addActivity(kind: string, text: string, level = "info") {
  activitySeq += 1;
  state.activity.unshift({ id: activitySeq, at: isoNow(), kind, text, level });
  state.activity = state.activity.slice(0, 20);
}

function recalcLibrary() {
  state.library.total_items = state.library.maps.length + state.library.mods.length;
  state.library.total_bytes = [...state.library.maps, ...state.library.mods].reduce((sum, i) => sum + i.size_bytes, 0);
  state.library.tracked_count = [...state.library.maps, ...state.library.mods].filter((i) => i.tracked).length;
  state.library.updates_available = [...state.library.maps, ...state.library.mods].filter((i) => i.update_available).length;
  state.workshop.count = state.workshop.items.length;
  state.workshop.total_bytes = state.workshop.items.reduce((sum, i) => sum + i.size_bytes, 0);
}

function snapshot() {
  return JSON.parse(JSON.stringify(state)) as AppState;
}

const fakeDetails = (id: string): WorkshopDetailsItem => ({
  id,
  result: 1,
  title: id === "1638465081" ? "The Kermit Mod" : id === "2926551695" ? "Zombies: Rooftops" : "Zombies: Facility 115",
  file_size: 1.3 * GB,
  time_updated: Math.floor(Date.now() / 1000) - 86_400,
  time_created: 1_700_000_000,
  preview_url: "",
  creator: "76561198000000000",
  consumer_app_id: 311210,
  banned: false,
  visibility: 0,
  description: "A custom Zombies map downloaded into the local library.",
});

function encodeMockPack(pack: unknown): string {
  return `NK1-${btoa(unescape(encodeURIComponent(JSON.stringify(pack)))).replace(/=+$/, "")}`;
}

function decodeMockPack(code: string): any {
  const raw = String(code || "").trim();
  if (raw.startsWith("NK1-")) {
    const body = raw.slice(4);
    const padded = body + "=".repeat((4 - (body.length % 4)) % 4);
    return JSON.parse(decodeURIComponent(escape(atob(padded))));
  }
  if (raw.startsWith("{")) return JSON.parse(raw);
  throw new Error("That does not look like a NachtKit friend pack code");
}

function startMockJob(kind: string, payload: Record<string, any>): { job_id: string } {
  const id = `mock-${Date.now()}`;
  const titles: Record<string, string> = {
    workshop_download: `Download ${fakeDetails(String(payload.item_id || payload.query || "")).title}`,
    workshop_download_batch: `Install ${(payload.ids || []).length} workshop item(s)`,
    workshop_import: `Import ${(payload.ids || []).length} workshop item(s) into the local library`,
    update_items: "Update local workshop items",
    t7patch_install: "Install the latest T7Patch",
    t7x_install: "Install the T7X client into the BO3 folder",
  };
  mockJob = {
    id,
    kind,
    title: titles[kind] || "Working",
    meta: payload,
    state: "running",
    progress: null,
    message: "Working",
    logs: ["Starting..."],
    result: null,
    error: null,
    created_at: isoNow(),
    started_at: isoNow(),
    finished_at: null,
  };
  window.setTimeout(() => {
    if (!mockJob || mockJob.id !== id) return;
    applyMockEffect(kind, payload);
    mockJob.state = "done";
    mockJob.progress = 100;
    mockJob.message = "Done";
    mockJob.finished_at = isoNow();
  }, 1300);
  return { job_id: id };
}

function applyMockEffect(kind: string, payload: Record<string, any>) {
  if (!mockJob) return;
  if (kind === "workshop_download") {
    const itemId = String(payload.item_id || payload.query || "").replace(/\D/g, "") || "999999999";
    const details = fakeDetails(itemId);
    const folder = `zm_downloaded_${itemId.slice(-4)}`;
    const item = makeMap(folder, details.title, details.file_size, 33, 0, { id: itemId });
    state.library.maps.unshift(item);
    addActivity("workshop", `Installed ${details.title} into usermaps/${folder}`, "success");
    mockJob.logs.push("Downloading via SteamCMD...", `Installed to usermaps/${folder} (map)`);
    mockJob.result = { item };
  } else if (kind === "workshop_download_batch") {
    const ids: string[] = payload.ids || [];
    for (const itemId of ids) {
      const details = fakeDetails(String(itemId));
      const folder = `zm_downloaded_${String(itemId).slice(-4)}`;
      state.library.maps.unshift(makeMap(folder, details.title, details.file_size, 33, 0, { id: String(itemId) }));
      mockJob.logs.push(`Installed ${details.title} into usermaps/${folder}`);
    }
    addActivity("workshop", `Installed ${ids.length} workshop item(s) into the local library`, "success");
    mockJob.result = { downloaded: ids };
  } else if (kind === "workshop_import") {
    const ids: string[] = payload.ids || [];
    for (const itemId of ids) {
      const found = state.workshop.items.find((i) => i.item_id === itemId);
      if (!found) continue;
      if (found.kind === "map") {
        state.library.maps.unshift(makeMap(found.name, found.name, found.size_bytes, found.file_count, 0, { id: itemId }));
      } else {
        state.library.mods.unshift(makeMod(found.name, found.name, found.size_bytes, found.file_count, 0, { id: itemId }));
      }
      if (payload.move) state.workshop.items = state.workshop.items.filter((i) => i.item_id !== itemId);
      mockJob.logs.push(`Imported ${itemId} as ${found.kind} '${found.name}'`);
    }
    addActivity("workshop", `Imported ${ids.length} workshop item(s) into the local library`, "success");
  } else if (kind === "update_items") {
    for (const item of [...state.library.maps, ...state.library.mods]) {
      if (item.tracked && item.update_available) {
        item.update_available = false;
        if (item.tracked) item.tracked.update_available = false;
      }
    }
    addActivity("workshop", "Updated local workshop items", "success");
    mockJob.logs.push("Replaced local folders with the latest workshop versions");
  } else if (kind === "t7patch_install") {
    state.t7patch.installed = true;
    state.t7patch.version = HE.version;
    state.t7patch.tag = HE.tag;
    state.t7patch.update_available = false;
    state.t7patch.dir = `C:\\Users\\Player\\AppData\\Local\\NachtKit\\tools\\t7patch\\${HE.tag}`;
    state.t7patch.exe_path = `${state.t7patch.dir}\\t7dwidm_protect.exe`;
    addActivity("t7patch", `Installed T7Patch ${HE.version}`, "success");
    mockJob.logs.push("Downloaded t7patch_3.13.Windows.Only.zip", `T7Patch ${HE.version} installed`);
  } else if (kind === "t7x_install") {
    state.t7x.installed = true;
    state.t7x.exe_path = `${state.game.game_dir}\\t7x.exe`;
    state.t7x.downloaded_at = isoNow();
    addActivity("t7patch", "Installed T7X client into the BO3 folder", "success");
    mockJob.logs.push("Downloaded T7X client from master.bo3.eu", "T7X installed to t7x.exe");
  }
  recalcLibrary();
}

export async function mockCall<T>(name: string, args: unknown[]): Promise<T> {
  const [a, b] = args as [any, any];
  switch (name) {
    case "get_local_state":
      recalcLibrary();
      return snapshot() as T;
    case "get_library":
      recalcLibrary();
      return JSON.parse(JSON.stringify(state.library)) as T;
    case "get_workshop_folder":
      recalcLibrary();
      return JSON.parse(JSON.stringify(state.workshop)) as T;
    case "get_workshop_details": {
      const ids: string[] = a || [];
      const out: Record<string, WorkshopDetailsItem> = {};
      for (const id of ids) out[id] = fakeDetails(id);
      return out as T;
    }
    case "workshop_lookup": {
      const text = String(a || "");
      const ids: string[] = [];
      const re = /[?&]id=(\d{5,})|(?<!\d)(\d{6,})(?!\d)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(text))) {
        const value = m[1] || m[2];
        if (value && !ids.includes(value)) ids.push(value);
      }
      if (ids.length === 0) throw new Error("That does not look like a Steam Workshop item ID or link");
      if (ids[0] === "810062470" && ids.length === 1) {
        const childIds = ["2948041413", "2247561783", "2891278196", "2910206016", "2272246143"];
        const childTitles = ["AMELIORAMA II", "ATLAHUA", "C-TOWN", "Der Riese Reimagined", "Zombies: Rooftops"];
        const items = childIds.map((cid, index) => ({
          ...fakeDetails(cid),
          title: childTitles[index],
          file_size: (index === 4 ? 1.8 : 0.7 + index * 0.2) * GB,
          installed: index === 4,
        }));
        return {
          kind: "collection",
          collection: {
            id: "810062470",
            title: "Call of Duty Black Ops III: Custom Zombies",
            description: "A handful of hand-picked custom Zombies maps.",
            items,
            child_count: items.length,
          },
        } as T;
      }
      if (ids.length > 1) {
        return { kind: "batch", items: ids.map((itemId) => ({ ...fakeDetails(itemId), installed: false })) } as T;
      }
      const item = { ...fakeDetails(ids[0]), installed: false };
      return { kind: "item", item, tracked: null } as T;
    }
    case "save_settings": {
      state.settings = mergeDeep(state.settings, a || {});
      return { settings: JSON.parse(JSON.stringify(state.settings)), bridge: state.bridge } as T;
    }
    case "apply_tuning": {
      const tuning = { ...baseTuning, ...(a || {}) } as TuningConfig;
      const changed: { key: string; old: string | null; new: string }[] = [];
      for (const key of Object.keys(tuning) as (keyof TuningConfig)[]) {
        if (state.tweaks.tuning[key] !== tuning[key]) {
          changed.push({ key, old: String(state.tweaks.tuning[key]), new: String(tuning[key]) });
        }
      }
      state.tweaks.tuning = tuning;
      state.settings.tuning = tuning;
      addActivity("tuning", `Applied BO3 tuning (${changed.length} change${changed.length === 1 ? "" : "s"})`, "success");
      return {
        changed,
        backup: "config.ini.bak-nachtkit-mock",
        tuning,
        config_path: state.game.config_path,
      } as T;
    }
    case "restore_config_backup":
      addActivity("tuning", "Restored config.ini from the latest backup", "info");
      return { restored: "config.ini.bak-nachtkit-20261222-041230", previous: null } as T;
    case "set_d3dcompiler": {
      state.tweaks.d3dcompiler.state = a ? "renamed" : "present";
      addActivity("tuning", a ? "Renamed d3dcompiler_46.dll to .nachtkit-bak" : "Restored d3dcompiler_46.dll", "info");
      return { ...state.tweaks.d3dcompiler } as T;
    }
    case "set_fullscreen_optimizations": {
      state.tweaks.fullscreen_opt.disabled = Boolean(a);
      state.tweaks.fullscreen_opt.targets = state.tweaks.fullscreen_opt.targets.map((t) => ({ ...t, disabled: Boolean(a) && t.exists }));
      addActivity("tuning", a ? "Disabled fullscreen optimisations for BO3" : "Re-enabled fullscreen optimisations for BO3", "info");
      return JSON.parse(JSON.stringify(state.tweaks.fullscreen_opt)) as T;
    }
    case "set_game_bar_disabled": {
      state.tweaks.game_bar.disabled = Boolean(a);
      state.tweaks.game_bar.app_capture = a ? 0 : 1;
      state.tweaks.game_bar.game_dvr = a ? 0 : 1;
      addActivity("tuning", a ? "Disabled Xbox Game Bar capture" : "Re-enabled Xbox Game Bar capture", "info");
      return { ...state.tweaks.game_bar } as T;
    }
    case "save_t7patch_config": {
      const clean = {
        playername: String(a?.playername || "").slice(0, 15),
        isfriendsonly: Boolean(a?.isfriendsonly),
        autoinstallmods: Boolean(a?.autoinstallmods),
        networkpassword: String(a?.networkpassword || ""),
      };
      state.t7patch.config = clean;
      state.settings.t7patch = clean;
      addActivity("t7patch", `Saved T7Patch config (friends only ${clean.isfriendsonly ? "on" : "off"}, auto-install mods ${clean.autoinstallmods ? "ON" : "off"})`, "info");
      return { config: clean, written: true, dir: state.t7patch.dir } as T;
    }
    case "start_job":
      return startMockJob(String(a), (b || {}) as Record<string, any>) as T;
    case "get_job":
      return { current: mockJob ? JSON.parse(JSON.stringify(mockJob)) : null, queued: 0 } as T;
    case "clear_job":
      if (mockJob && (mockJob.state === "done" || mockJob.state === "error")) mockJob = null;
      return { current: mockJob ? JSON.parse(JSON.stringify(mockJob)) : null, queued: 0 } as T;
    case "check_updates": {
      const updates = [...state.library.maps, ...state.library.mods]
        .filter((i) => i.update_available)
        .map((i) => ({ item_id: i.item_id, title: i.title, time_updated: 1_770_000_000, installed_time_updated: 1_766_000_000 }));
      addActivity("workshop", `Checked ${state.library.tracked_count} tracked items: ${updates.length} update(s) available`, "info");
      return { checked: state.library.tracked_count, updates, unavailable: [] } as T;
    }
    case "delete_local_item": {
      const rel = String(a);
      const enabled = b !== false;
      const all = [...state.library.maps, ...state.library.mods];
      const item = all.find((i) => i.relative_path === rel && i.enabled === enabled);
      state.library.maps = state.library.maps.filter((i) => !(i.relative_path === rel && i.enabled === enabled));
      state.library.mods = state.library.mods.filter((i) => !(i.relative_path === rel && i.enabled === enabled));
      recalcLibrary();
      addActivity("library", `Removed local item ${rel} (${((item?.size_bytes || 0) / GB).toFixed(2)} GB freed)`, "info");
      return { removed: rel, freed_bytes: item?.size_bytes || 0, removed_tracked: item?.item_id ? [item.item_id] : [] } as T;
    }
    case "toggle_library_item": {
      const rel = String(a);
      const enable = Boolean(b);
      const item = [...state.library.maps, ...state.library.mods].find((i) => i.relative_path === rel);
      if (!item) throw new Error("That local item was not found");
      item.enabled = enable;
      addActivity("library", `${enable ? "Enabled" : "Disabled"} local item ${rel}`, "info");
      return { relative_path: rel, enabled: enable, path: item.path } as T;
    }
    case "rollback_library_item": {
      const rel = String(a);
      const item = [...state.library.maps, ...state.library.mods].find((i) => i.relative_path === rel);
      if (!item) throw new Error("That local item was not found");
      item.update_available = true;
      item.rollback_available = true;
      if (item.tracked) item.tracked.update_available = true;
      addActivity("library", `Rolled back local item ${rel} to the previous saved version`, "success");
      return { relative_path: rel, enabled: true, path: item.path, rollback_available: true } as T;
    }
    case "create_friend_pack": {
      const options = (a || {}) as Record<string, any>;
      const selectedIds: string[] | undefined = Array.isArray(options.item_ids) ? options.item_ids.map(String) : undefined;
      const items = [...state.library.maps, ...state.library.mods]
        .filter((i) => i.item_id && i.enabled && (selectedIds ? selectedIds.includes(i.item_id) : true))
        .map((i) => ({ id: i.item_id as string, title: i.title, kind: i.kind }));
      const pack: Record<string, any> = {
        version: 1,
        host: state.system.hostname,
        created_at: isoNow(),
        items,
      };
      if (options.include_password !== false) pack.t7patch = { ...state.t7patch.config };
      if (options.include_tuning !== false) {
        pack.tuning = state.tweaks.tuning;
        pack.launch = state.settings.launch;
        pack.launch_mode = state.settings.launch_mode;
      }
      const code = encodeMockPack(pack);
      const password = pack.t7patch?.networkpassword || "";
      const lines = [
        `NachtKit invite from ${pack.host}`,
        "",
        "1. Install Call of Duty: Black Ops III from Steam if you haven't already.",
        "2. Open NachtKit, go to Play together, paste the code below and press Review pack.",
        "3. Press Apply pack. NachtKit sets your T7Patch session and downloads any missing items.",
        "",
        code,
        "",
        `Network password: ${password || "(ask the host)"}`,
      ];
      if (items.length) {
        lines.push(`Items (${items.length}):`);
        items.forEach((item) => lines.push(`  - ${item.title} (${item.id})`));
      }
      return { code, pack, invite_text: lines.join("\n"), item_count: items.length } as T;
    }
    case "preview_friend_pack": {
      const pack = decodeMockPack(String(a || ""));
      const localIds = new Set([...state.library.maps, ...state.library.mods].map((i) => i.item_id).filter(Boolean));
      const items = (pack.items || []).map((item: any) => ({
        ...item,
        installed: localIds.has(item.id),
        size_bytes: fakeDetails(String(item.id)).file_size,
      }));
      const missing = items.filter((i: any) => !i.installed).map((i: any) => i.id);
      return { pack, items, missing_ids: missing, installed_count: items.length - missing.length, missing_count: missing.length } as T;
    }
    case "apply_friend_pack": {
      const pack = decodeMockPack(String(a || ""));
      const steps: string[] = [];
      const warnings: string[] = [];
      if (pack.t7patch) {
        const clean = {
          ...state.t7patch.config,
          networkpassword: pack.t7patch.networkpassword || state.t7patch.config.networkpassword,
          isfriendsonly: true,
          autoinstallmods: false,
        };
        state.t7patch.config = clean;
        state.settings.t7patch = clean;
        steps.push("Set the network password from the pack", "Wrote T7Patch settings.json and t7patch.conf");
      }
      if (pack.tuning) {
        state.tweaks.tuning = { ...baseTuning, ...pack.tuning };
        state.settings.tuning = state.tweaks.tuning;
        steps.push("Applied tuning (3 config change(s))");
      }
      if (pack.launch) {
        state.settings.launch = { ...state.settings.launch, ...pack.launch };
        steps.push("Applied launch options (CPU affinity and overlay closing)");
      }
      if (pack.launch_mode) {
        state.settings.launch_mode = pack.launch_mode;
        steps.push(`Launch mode set to ${pack.launch_mode}`);
      }
      const localIds = new Set([...state.library.maps, ...state.library.mods].map((i) => i.item_id).filter(Boolean));
      const missing = (pack.items || []).filter((i: any) => !localIds.has(i.id)).map((i: any) => i.id);
      let jobId: string | null = null;
      if (b !== false && missing.length > 0) {
        jobId = startMockJob("workshop_download_batch", { ids: missing }).job_id;
        steps.push(`Queued ${missing.length} missing workshop item(s) for download`);
      }
      addActivity("friend_pack", `Applied friend pack from ${pack.host} (${missing.length} item(s) missing)`, "success");
      return { pack, steps, warnings, missing_ids: missing, job_id: jobId } as T;
    }
    case "choose_folder":
      return { path: state.game.installed ? state.game.game_dir : null } as T;
    case "save_external_file":
      return { saved: true, path: `C:\\Users\\Player\\Downloads\\${String(a)}` } as T;
    case "get_diagnostics":
      return { text: `NachtKit diagnostics\nGenerated: ${isoNow()}\nApp version: ${state.app.version}\nPassword: [redacted]\n` } as T;
    case "save_diagnostics":
      return { path: "C:\\Users\\Player\\AppData\\Local\\NachtKit\\diagnostics\\nachtkit-diagnostics.txt", text: "NachtKit diagnostics (mock)\n" } as T;
    case "repair_setup":
      addActivity("repair", "Repaired setup: Re-applied tuning; renamed d3dcompiler_46.dll; restarted bridge", "success");
      return {
        steps: ["Re-applied tuning (0 change(s))", "Renamed d3dcompiler_46.dll again", "Rewrote T7Patch settings.json and t7patch.conf", "Restarted the workshop bridge"],
        warnings: [],
      } as T;
    case "check_app_update": {
      const info = {
        configured: true,
        source: "github",
        repo: state.settings.update_repo,
        current_version: state.app.version,
        latest_version: state.app.version,
        update_available: false,
        url: `https://github.com/${state.settings.update_repo}/releases/latest`,
        notes: "",
        checked_at: isoNow(),
        asset_name: `NachtKit-${state.app.version}-win64.zip`,
        asset_size: 14_300_000,
      };
      state.app_update = info;
      return info as T;
    }
    case "prepare_app_update":
      return {
        ready: true,
        version: state.app.version,
        source_dir: "C:\\Users\\Player\\AppData\\Local\\NachtKit\\updates\\mock\\extracted",
        release_url: `https://github.com/${state.settings.update_repo}/releases/latest`,
        notes: "",
        asset_name: `NachtKit-${state.app.version}-win64.zip`,
      } as T;
    case "apply_app_update":
      return {
        applying: true,
        version: state.app.version,
        message: "NachtKit will close, replace its files and restart.",
      } as T;
    case "set_shortcuts": {
      const desktop = Boolean(a);
      const startMenu = Boolean(b);
      state.app.shortcuts = {
        ...state.app.shortcuts,
        desktop,
        start_menu: startMenu,
      };
      addActivity("shortcuts", `Shortcuts updated (${[desktop ? "Desktop" : "", startMenu ? "Start Menu" : ""].filter(Boolean).join(", ") || "removed"})`, "info");
      return {
        status: JSON.parse(JSON.stringify(state.app.shortcuts)),
        created: [],
        removed: [],
      } as T;
    }
    case "enable_portable_mode":
      return {
        already: false,
        marker: "F:\\...\\portable.txt",
        data_dir: "F:\\...\\NachtKit-data",
        message: "Portable mode enabled. Restart NachtKit; settings and tools now live in NachtKit-data next to the app.",
      } as T;
    case "open_steam_install":
      return { opened: "steam://install/311210" } as T;
    case "open_workshop_browser":
      return { opened: true, url: String(a || "https://steamcommunity.com/app/311210/workshop/") } as T;
    case "delete_workshop_items": {
      const ids: string[] = a || [];
      let freed = 0;
      const deleted: { item_id: string; freed_bytes: number }[] = [];
      for (const id of ids) {
        const item = state.workshop.items.find((i) => i.item_id === id);
        if (item) {
          freed += item.size_bytes;
          deleted.push({ item_id: id, freed_bytes: item.size_bytes });
        }
      }
      state.workshop.items = state.workshop.items.filter((i) => !ids.includes(i.item_id));
      recalcLibrary();
      addActivity("workshop", `Deleted ${deleted.length} workshop leftovers (${(freed / GB).toFixed(2)} GB freed)`, "info");
      return { deleted, freed_bytes: freed, count: deleted.length } as T;
    }
    case "check_t7patch_latest":
      state.t7patch.latest = HE;
      state.t7patch.checked_at = isoNow();
      state.t7patch.update_available = state.t7patch.installed && state.t7patch.version !== HE.version;
      return { latest: HE, installed: JSON.parse(JSON.stringify(state.t7patch)) } as T;
    case "check_t7x_remote":
      state.t7x.remote = { url: "https://master.bo3.eu/t7x/t7x.exe", size: 2_815_488, last_modified: "Sun, 24 May 2026 14:34:04 GMT", etag: '"6a130c5c-2af600"' };
      return { remote: state.t7x.remote, installed: JSON.parse(JSON.stringify(state.t7x)) } as T;
    case "launch": {
      const mode = a || state.settings.launch_mode;
      const label = mode === "t7x" ? "T7X client" : mode === "vanilla" ? "vanilla Black Ops III" : "Black Ops III with T7Patch";
      addActivity("launch", `Launched ${label}`, "success");
      return {
        mode,
        steps: [`Started ${label}`, "Affinity watcher armed at 0xFF"],
        killed: b?.kill_overlays ? ["Discord.exe", "Overwolf.exe"] : [],
        affinity_started: Boolean(b?.pin_affinity),
        affinity_mask: b?.affinity_mask || "0xFF",
        process_names: ["BlackOps3.exe"],
      } as T;
    }
    case "open_path":
      return { opened: String(a) } as T;
    case "open_url":
      return { opened: String(a) } as T;
    case "open_userscript_install":
      return { url: state.bridge.install_url } as T;
    case "save_userscript":
      return { path: "C:\\Users\\Player\\AppData\\Local\\NachtKit\\userscript\\nachtkit-workshop.user.js", port: 53115 } as T;
    case "get_userscript":
      return { script: "// NachtKit Workshop Bridge mock\n" } as T;
    default:
      throw new Error(`Mock method ${name} is not implemented`);
  }
}
