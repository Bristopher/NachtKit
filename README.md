# NachtKit

A friendly desktop launcher for **Call of Duty: Black Ops III** on Windows. Keep Workshop maps and mods on one PC without subscribing, protect your lobbies with T7Patch or T7X, share one invite code with friends, and calm BO3's stutter with one-click tuning.

[Download the latest release](https://github.com/Bristopher/NachtKit/releases/latest) · [Report an issue](https://github.com/Bristopher/NachtKit/issues)

![NachtKit Play screen](assets/screenshots/play.png)

## Download and run

1. Open the [Releases page](https://github.com/Bristopher/NachtKit/releases/latest) and download `NachtKit-<version>-win64.zip`.
2. Extract the zip anywhere you like, for example `D:\Games\NachtKit`, and double-click **NachtKit.exe**. There is no installer, no Python, and no command line needed.
3. The first time it opens, the **Setup wizard** appears. Choose your preset, press **Do everything**, and you are ready to launch Black Ops III.
4. Want shortcuts? Leave **Desktop shortcut** and **Start Menu entry** ticked in the wizard, or turn them on later in **Settings > Shortcuts**.

Requirements: Windows 10 or 11, Steam, and Call of Duty: Black Ops III installed (Steam lists about 100 GB, so pick a drive with room). WebView2 is built into Windows 11 and present with Edge on Windows 10.

### Updating NachtKit

- When a newer GitHub release exists, NachtKit shows a notice on startup and an orange dot on the version pill in the top bar.
- Open **Settings > Support and updates > Check now**, then press **Update to ...**. NachtKit downloads the release, replaces its own files and restarts automatically. Your settings, mods and shortcuts stay.
- You can also download the latest zip from [Releases](https://github.com/Bristopher/NachtKit/releases/latest) and extract it over the old folder. Starting the new exe refreshes your existing shortcuts automatically.
- Shortcuts use one fixed file per location (`NachtKit.lnk`), so updates and re-enables never pile up duplicates in the Start Menu or Desktop.
- Releases use date-time versions such as `2026.12.24_22.52` (`yyyy.MM.dd_HH.mm`). The current version appears in the top bar, beside Settings, in Settings and in the exe's file properties.

## What NachtKit can do

### Play

One launch button for three modes:

- **T7Patch**: starts the maintained community security patch first, then launches BO3 through Steam.
- **T7X client**: optional Alterware client with its own servers and server browser.
- **Vanilla**: plain Steam launch for offline play or troubleshooting.

The pre-flight list on the right shows whether T7Patch, your session settings, tuning, CPU affinity and the `d3dcompiler_46.dll` fix are in place, with one-click buttons to fix what is missing. **Setup wizard** walks a new PC through everything; **Repair setup** re-applies tuning, renames the DLL again after a Steam file check, rewrites the T7Patch config and restarts the workshop bridge.

### Library

![Library Downloader](assets/screenshots/library.png)

- **Local library**: maps and mods installed in BO3's own `usermaps` and `mods` folders, with search, filters, sorting, list and grid views. Every item can be **disabled** (moved to a hidden `.nachtkit-disabled` folder without deleting it) or **rolled back** to the previous version saved before an update.
- **Workshop cleanup**: import items Steam already downloaded into local folders, see how much space they take, remove leftovers, and follow the unsubscribe steps. Steam subscriptions follow your account to every PC; local folders do not.
- **Downloader**: paste a Workshop link or ID, a **collection link**, or **several links at once**. NachtKit resolves collections and batches, lists what is missing and downloads everything through Valve's official SteamCMD, with no subscription. It then installs each map or mod into the right local folder and tracks its workshop ID for update checks.
- **Built-in Workshop browser** (optional, off until enabled in the wizard or Settings): opens Steam Workshop in its own window with a **Download with NachtKit** bar on item and collection pages, so no browser extension is required. You can also paste an item or collection URL into the box and open it directly.
- **Workshop button**: for people who prefer their normal browser, a Tampermonkey userscript adds a Download locally button and remaps the native Subscribe button to NachtKit's local bridge.
- **Check for updates** compares Steam timestamps for tracked items and updates them in place, keeping the previous copy for rollback.

### Play together

![Play together](assets/screenshots/friends.png)

**Create an invite pack** with your network password, Friends only and auto-install-off flags, tuning and launch preset, and the workshop IDs of the maps and mods you are playing. Send it as a code, a plain invite message for someone who does not have NachtKit yet, or a `.nachtkit` file.

On the friend's PC: paste the code or open the file, press **Review pack**, then **Apply pack**. NachtKit sets their protection and tuning, applies the launch options, and downloads any missing maps or mods in one job. No subscriptions, no manual copying.

### Tuning

![Tuning screen](assets/screenshots/tuning.png)

Built around the known BO3 stutter fixes:

- **Presets**: Auto (from the detected threads and refresh rate), Laptop (120 FPS cap, 8-thread affinity) and Desktop (117 FPS cap, 16-thread affinity). Picking one only fills the form; nothing is written until **Apply tuning**.
- **Game tuning** writes `players\config.ini` after saving a timestamped backup beside it and in NachtKit's backups folder: FPS cap, V-Sync, display mode (fullscreen, borderless, windowed), WorkerThreads, SmoothFramerate, MaxFrameLatency, SerializeRender and hidden graphics options.
- **CPU affinity** pins `BlackOps3.exe` to a chosen set of logical cores as soon as it appears at launch.
- **Windows and DirectX fixes** apply immediately and can be toggled back: rename `d3dcompiler_46.dll` to `.nachtkit-bak`, disable fullscreen optimisations, disable Xbox Game Bar capture.
- **Overlays** has a checklist of known overlay processes to close before launch (Discord, Overwolf helpers, OBS, Game Bar, NVIDIA overlays, RTSS, MSI Afterburner).
- **Restore backup** rolls `config.ini` back to the last NachtKit snapshot.

### Protect

- **T7Patch**: one-click install or update of the maintained community fork from GitHub, with player name, generated network password, Friends only and workshop auto-install off. T7Patch starts before BO3 and blocks known remote-code-execution and remote-crash exploits.
- **Safety checklist** shows what is protected and what needs attention at a glance.
- **T7X client**: optional install and update from Alterware for people who want its community servers instead of Steam matchmaking.
- **Safety guide**: the in-app **Guide** tab explains the RCE history, private-lobby rules, the stutter playbook, T7X, the config reference, troubleshooting and sources.

### Settings and support

- Dark and light themes, comfortable or compact density, animations on or off.
- Browse buttons for the Black Ops III game folder and for a separate downloads and tools folder (SteamCMD, T7Patch, T7X cache, backups, diagnostics).
- **Shortcuts** for Desktop and Start Menu, **portable mode** that keeps data in `NachtKit-data` next to the app, and **Copy diagnostics** / **Save support bundle** with passwords and userscript redacted.
- **GitHub release updates**: set the repository (`owner/repo`, default `Bristopher/NachtKit`), check now, read release notes, open the release page, or self-update the packaged exe.

## Safety notes

- Steam Workshop subscriptions are account-wide. NachtKit never edits subscriptions; it installs local copies and shows the unsubscribe steps. Unsubscribing in Steam affects every PC on that account.
- T7Patch is installed from the maintained `Scroptss/T7Patch` releases. Keep it updated when BO3 updates.
- Keep workshop auto-install off. Host-forced workshop mod loading was the known workshop RCE path.
- Use a network password and Friends only for private games. Public matchmaking is a calculated risk even with known RCEs patched.
- Never run BO3 as administrator, and only install maps or mods from authors you trust.
- Overlay shutdown only targets NachtKit's known overlay allowlist. Destructive actions (delete local item, delete workshop leftovers, restore backup) ask for confirmation first and cannot touch paths outside the game, workshop and NachtKit folders.

## Credits and sources

- T7Patch: [Scroptss/T7Patch](https://github.com/Scroptss/T7Patch) (original by Serious: [shiversoftdev/t7patch](https://github.com/shiversoftdev/t7patch))
- T7X and tool help: [Alterware docs](https://alterware.dev/docs) and [Alterware forum](https://forum.alterware.dev)
- BO3 config and stutter reference: [PCGamingWiki](https://pcgamingwiki.com/wiki/Call_of_Duty:_Black_Ops_III) and the Steam community guide `id=557798243`
- Safety discussion: [Steam community thread on the February 2026 update and RCE state](https://steamcommunity.com/app/311210/discussions/0/766311130382675650)
- SteamCMD: Valve's official Steam Console Client, downloaded from `steamcdn-a.akamaihd.net`
- Interface built with React, Vite, Tailwind CSS, Radix UI, lucide icons, sonner, Fontsource fonts and pywebview.

## For developers

Building from source, tests, packaging and releasing are covered in [DEVELOPING.md](DEVELOPING.md).

## License

MIT
