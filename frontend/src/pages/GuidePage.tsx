import {
  BookOpen,
  CircleAlert,
  Compass,
  ExternalLink,
  Gauge,
  Globe2,
  LifeBuoy,
  Library,
  Rocket,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { call } from "../api";
import { Badge, Kbd } from "../components/ui";
import type { PageCtx } from "./types";

interface GuideSection {
  id: string;
  title: string;
  short: string;
  icon: ReactNode;
  content: ReactNode;
}

function LinkButton({ url, children }: { url: string; children: ReactNode }) {
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 font-semibold text-accent hover:underline"
      onClick={() => void call("open_url", url).catch((error) => toast.error(String(error)))}
    >
      {children}
      <ExternalLink size={12} />
    </button>
  );
}

function Callout({
  tone = "accent",
  icon,
  title,
  children,
}: {
  tone?: "accent" | "warn" | "good" | "teal";
  icon?: ReactNode;
  title: string;
  children: ReactNode;
}) {
  const toneClass = {
    accent: "border-[var(--accent-line)] bg-[var(--accent-soft)] text-accent",
    warn: "border-[color-mix(in_srgb,var(--yellow)_35%,var(--line))] bg-[var(--yellow-soft)] text-warn",
    good: "border-[color-mix(in_srgb,var(--green)_35%,var(--line))] bg-[var(--green-soft)] text-good",
    teal: "border-[color-mix(in_srgb,var(--teal)_35%,var(--line))] bg-[var(--teal-soft)] text-teal",
  }[tone];
  return (
    <div className={`mt-3 flex items-start gap-3 rounded-2xl border px-4 py-3.5 ${toneClass}`}>
      <span className="mt-0.5 flex-none">{icon || <Sparkles size={16} />}</span>
      <div className="min-w-0">
        <div className="text-[12.5px] font-semibold text-ink">{title}</div>
        <div className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">{children}</div>
      </div>
    </div>
  );
}

export function GuidePage({ ctx }: { ctx: PageCtx }) {
  const [active, setActive] = useState("quick-start");

  const scrollTo = (id: string) => {
    setActive(id);
    document.getElementById(`guide-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const sections: GuideSection[] = [
    {
      id: "quick-start",
      title: "Quick start",
      short: "The five-minute setup",
      icon: <Rocket size={15} />,
      content: (
        <>
          <p>
            Everything here lives on the machine running NachtKit. The first time you set up BO3 on a PC, do it in this order:
          </p>
          <ol className="mt-3 flex list-decimal flex-col gap-2 pl-5 text-[13px] leading-relaxed text-muted">
            <li>
              <strong className="text-ink-soft">Install Black Ops III to a drive with room.</strong> Steam lists 100 GB, so pick
              a Steam library or drive with plenty of free space if C: is small. Launch the game once so it writes{" "}
              <Kbd>players\config.ini</Kbd>, then close it.
            </li>
            <li>
              <strong className="text-ink-soft">Protect: install T7Patch and set your session.</strong> Open Protect, install
              the latest maintained T7Patch, then set a player name, a network password, keep Friends only on and{" "}
              <em>Allow workshop auto-install</em> off. Save the patch config.
            </li>
            <li>
              <strong className="text-ink-soft">Tuning: pick your preset and apply.</strong> Choose Auto, the Laptop preset or
              the Desktop preset, flip on the d3dcompiler rename, fullscreen optimisations and Game Bar capture, then press
              Apply tuning.
            </li>
            <li>
              <strong className="text-ink-soft">Library: bring in maps and mods.</strong> Import what is already in the
              Workshop folder, or paste a Workshop link in Downloader to install it without subscribing.
            </li>
            <li>
              <strong className="text-ink-soft">Play: launch with T7Patch.</strong> Pick T7Patch as the launch mode and hit the
              big button. NachtKit closes selected overlays, starts T7Patch first, then asks Steam to launch BO3 and pins CPU
              affinity once the game process appears.
            </li>
          </ol>
          <Callout tone="teal" title="Shortcuts" icon={<Compass size={16} />}>
            <Kbd>Ctrl+K</Kbd> opens the command palette for jumping to pages or launching actions. <Kbd>Esc</Kbd> closes any
            popup, panel, or dialog.
          </Callout>
        </>
      ),
    },
    {
      id: "workshop",
      title: "Workshop without subscriptions",
      short: "Local library, SteamCMD, userscript",
      icon: <Library size={15} />,
      content: (
        <>
          <p>
            Steam Workshop subscriptions belong to your <strong className="text-ink-soft">account</strong>, not to one PC. If
            you subscribe on your desktop, every PC with BO3 installed downloads it. NachtKit does not try to hack around
            that: it moves the mods you want into BO3&apos;s own local folders and stops using subscriptions for them.
          </p>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">Where local content goes</h4>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="card-inset p-3">
              <div className="eyebrow mb-1">Custom maps</div>
              <div className="font-mono text-[11px] leading-relaxed text-muted">
                usermaps\&lt;zm_name&gt;\zone\&lt;zm_name&gt;.ff
                <br />
                <span className="text-dim">the rest of the map item stays beside it</span>
              </div>
            </div>
            <div className="card-inset p-3">
              <div className="eyebrow mb-1">Mods</div>
              <div className="font-mono text-[11px] leading-relaxed text-muted">
                mods\&lt;mod name&gt;\
                <br />
                <span className="text-dim">mod.json plus zone folders, copied intact</span>
              </div>
            </div>
          </div>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">Moving your current collection off subscriptions</h4>
          <ul>
            <li>
              On the main PC, import each workshop item into <Kbd>mods</Kbd> or <Kbd>usermaps</Kbd> from the Workshop cleanup
              tab. Keep the workshop copy until you have checked the game loads it.
            </li>
            <li>
              In Steam, unsubscribe from the BO3 items you no longer want syncing to other machines. Your local copies stay.
              Remember that unsubscribing affects every PC on the account.
            </li>
            <li>
              Delete the workshop leftovers from the cleanup tab, or let Steam remove them after it notices the unsubscribe.
              Deleting <Kbd>appworkshop_311210.acf</Kbd> or the content folder alone does not stick; Steam re-downloads while
              the subscription exists.
            </li>
            <li>
              Any item you both import and delete is tracked by workshop ID, so <strong className="text-ink-soft">Check for updates</strong>{" "}
              on the Library header can tell you when the author published a new version and update it in place.
            </li>
          </ul>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">Downloader: no subscription at all</h4>
          <p>
            Paste a BO3 Workshop URL or ID into the Downloader. A collection link works too, and you can paste several links at
            once on separate lines; NachtKit resolves the collection or batch, shows which items are missing, and downloads
            them anonymously with Valve&apos;s official SteamCMD command (<Kbd>workshop_download_item 311210 &lt;id&gt;</Kbd>).
            Each item is copied into your local library and SteamCMD&apos;s temporary copy is cleared. Nothing is added to your
            subscriptions, so your other PC never downloads it. The optional built-in Workshop browser in the same tab can also
            open a pasted item or collection URL directly.
          </p>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">The Workshop Subscribe button, rewritten</h4>
          <p>
            The <strong className="text-ink-soft">Workshop button</strong> tab installs a Tampermonkey userscript. On any BO3
            workshop item page it adds a <em>Download locally</em> button and intercepts the native Subscribe button, sending
            the item ID to NachtKit&apos;s local bridge instead of subscribing. NachtKit must be open to catch the click; a
            queue job starts, downloads the item with SteamCMD, and installs it locally. Turn the remap off any time from the
            Tampermonkey menu if you actually want a Steam subscription.
          </p>
          <Callout tone="warn" title="SteamCMD first run" icon={<CircleAlert size={16} />}>
            SteamCMD updates itself on first launch and can sit quietly for a minute or two with no progress bar. The job panel
            shows every line it prints. Collections and non-item URLs cannot be installed as a single workshop entry: pick an
            individual map or mod.
          </Callout>
        </>
      ),
    },
    {
      id: "safety",
      title: "Safety and the RCE problem",
      short: "What is actually patched, and how to play safely",
      icon: <ShieldCheck size={15} />,
      content: (
        <>
          <p>
            Black Ops III is an old game with an active attacker scene. In 2025 and early 2026 the worst exploits were{" "}
            <strong className="text-ink-soft">remote code execution (RCE)</strong>: a malicious host or lobby member could
            make your game run their code. One well-known path was the Workshop system itself: a host selects a mod, the game
            force-downloaded it into a client that never subscribed, and a bundled DLL ran inside the game process.
          </p>
          <p className="mt-2">
            Treyarch&apos;s February 2026 update fixed some of this, then a September 2026 update changed the executable again
            and broke older community patches. Community write-ups on the February update still warn that other RCE vectors
            were not patched. Treat public matchmaking as risky and treat private lobbies as the normal way to play.
          </p>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">What T7Patch does for you</h4>
          <ul>
            <li>Patches the known BO3 RCEs and many remote crash exploits.</li>
            <li>Blocks host-forced workshop auto-install when <em>Allow workshop auto-install</em> is off (it is off by default).</li>
            <li>Optionally requires a shared network password and friends-only connections.</li>
            <li>Spoofs your IP so lobbies cannot read it (v3.10 and later) and blocks unknown Steam P2P requests that could leak it (v3.12).</li>
            <li>Includes the performance fix for the post-2026 frame-rate issue and raises process priority.</li>
          </ul>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">Rules that keep you out of trouble</h4>
          <ul>
            <li>
              <strong className="text-ink-soft">Solo, custom maps, and private games with friends:</strong> set a network
              password and keep Friends only on. Only people using the same password can connect.
            </li>
            <li>
              <strong className="text-ink-soft">Public matchmaking:</strong> you must clear the network password for normal
              matchmaking. T7Patch still patches known RCEs, but crashes and IP exposure remain possible and undisclosed
              vectors are a real risk. Do not join random lobbies or accept random invites.
            </li>
            <li>
              <strong className="text-ink-soft">Never run BO3 as administrator.</strong> It runs as a standard user, which limits
              what any exploit could reach. Do not set the game or Steam to always run elevated.
            </li>
            <li>
              <strong className="text-ink-soft">Only install maps and mods from authors you trust.</strong> Custom content runs
              code inside the game; a malicious mod does not need an RCE.
            </li>
            <li>
              <strong className="text-ink-soft">Keep the patch current.</strong> Use the Scroptss/T7Patch fork; the old
              shiversoftdev 2.04 build from March 2025 does not work on the February or September 2026 executables.
            </li>
            <li>
              <strong className="text-ink-soft">Download only from official sources.</strong> T7Patch comes from the GitHub
              releases, T7X from <span className="mono text-[11px]">master.bo3.eu/t7x/t7x.exe</span>, SteamCMD from Valve.
            </li>
          </ul>
          <Callout tone="accent" title="T7X instead of Steam matchmaking" icon={<Globe2 size={16} />}>
            T7X is Alterware&apos;s standalone client with its own server browser and dedicated servers. It does not use Steam
            matchmaking at all, which is why its servers are fun and why the Steam lobby exploit surface disappears. It is still
            a community client: use the same password and friends discipline.
          </Callout>
        </>
      ),
    },
    {
      id: "stutter",
      title: "Stutter playbook",
      short: "Why BO3 hitches and the order to fix it",
      icon: <Gauge size={15} />,
      content: (
        <>
          <p>
            Modern hardware does not struggle with Black Ops III&apos;s rendering load; the engine struggles with modern
            hardware. Its job scheduler spreads work across too many cores, frame pacing wobbles when uncapped, an old
            DirectX shader compiler DLL ships in the game folder, and Windows fullscreen optimisations and overlays add hooks
            and stalls. Fix them in this order:
          </p>
          <ol className="mt-3 flex list-decimal flex-col gap-2 pl-5 text-[13px] leading-relaxed text-muted">
            <li>
              <strong className="text-ink-soft">Run T7Patch.</strong> It includes the Steam FPS fix and raises the game&apos;s
              process priority.
            </li>
            <li>
              <strong className="text-ink-soft">Cap FPS and turn V-Sync off.</strong> NachtKit presets use 120 FPS on a
              high-refresh display and 117 FPS on a 119 Hz display. If you still see spikes, try 60 or 90.
            </li>
            <li>
              <strong className="text-ink-soft">Pin CPU affinity.</strong> On a 24-thread hybrid CPU use <Kbd>0xFF</Kbd> (first
              8 logical threads, i.e. four P-cores); on a 20-thread desktop CPU use <Kbd>0xFFFF</Kbd>. NachtKit sets this on{" "}
              <Kbd>BlackOps3.exe</Kbd> when it appears; it is not a permanent Windows setting, so the launcher must be the thing
              that starts the game.
            </li>
            <li>
              <strong className="text-ink-soft">Use WorkerThreads 2 and frame pacing defaults.</strong> SmoothFramerate off,
              MaxFrameLatency 0, SerializeRender off unless CPU spikes persist. SerializeRender trades a few FPS for steadier
              frame times when nothing else stops the spikes.
            </li>
            <li>
              <strong className="text-ink-soft">Rename d3dcompiler_46.dll.</strong> The old DLL in the game folder blocks
              Windows&apos; newer DirectX shader compiler. The Tuning toggle renames it to <Kbd>.nachtkit-bak</Kbd>; Steam
              &quot;Verify integrity&quot; restores the original, so re-toggle after verifying.
            </li>
            <li>
              <strong className="text-ink-soft">Disable fullscreen optimisations and Xbox Game Bar capture.</strong> Both are one
              toggle in Tuning. They stop Windows layering its own fullscreen and recorder hooks over the game.
            </li>
            <li>
              <strong className="text-ink-soft">Close overlays.</strong> Overwolf&apos;s OBS plugin is a known fatal crash while
              T7Patch loads; Discord&apos;s overlay, RTSS and NVIDIA Share all hook the renderer. Tick the processes to close in
              Tuning and keep Close overlays before launch on in Play.
            </li>
          </ol>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">If it still hitches</h4>
          <ul>
            <li>
              Try <strong className="text-ink-soft">Borderless</strong> instead of Fullscreen (or the reverse) to see which
              mode your Windows build prefers. Fullscreen is lower latency; borderless alt-tabs cleanly.
            </li>
            <li>
              On RTX 5000-series laptops, if you see blur or haze over the image, PCGamingWiki notes an RTX 5000-series issue:
              cap FPS, set NVIDIA texture filtering to <em>Clamp</em>, avoid V-Sync/G-Sync glitches, and update (or roll back)
              the GPU driver.
            </li>
            <li>
              In <Kbd>config.ini</Kbd>, <Kbd>VideoMemory = "1"</Kbd> and <Kbd>StreamMinResident = "0"</Kbd> can reduce texture
              streaming stalls if the card has headroom; test one at a time.
            </li>
            <li>
              Make sure the laptop is plugged in, Windows is using the NVIDIA GPU for BO3 (not the integrated Intel graphics),
              and the first couple of minutes are done building shader caches.
            </li>
            <li>
              If something regresses, Tuning has <strong className="text-ink-soft">Reset</strong> and <strong className="text-ink-soft">Restore backup</strong>.
              Every apply copies <Kbd>config.ini</Kbd> beside itself first.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "t7x",
      title: "T7X by Alterware",
      short: "The community client and its servers",
      icon: <Globe2 size={15} />,
      content: (
        <>
          <p>
            T7X is a standalone Black Ops III client from Alterware. NachtKit downloads the current{" "}
            <Kbd>t7x.exe</Kbd> directly from <LinkButton url="https://alterware.dev/docs">alterware.dev</LinkButton> into
            your BO3 folder, backing up any previous copy as <Kbd>t7x.exe.bak-&lt;stamp&gt;</Kbd>. Select{" "}
            <strong className="text-ink-soft">T7X client</strong> as the launch mode on the Play page and hit launch.
          </p>
          <ul>
            <li>It brings its own server browser and dedicated servers, separate from Steam matchmaking.</li>
            <li>It skips Steam&apos;s lobby system, so Steam lobby exploits do not apply; use a network password and stay out of random servers if you want the same private-room discipline.</li>
            <li>The client updates itself when it starts; the Check latest button compares the download server&apos;s ETag against what you installed.</li>
            <li>Alterware recommends downloading <Kbd>t7x.exe</Kbd> directly rather than using the Alterware launcher for T7X. NachtKit follows that.</li>
            <li>T7Patch is only for the Steam game. You use one or the other per launch, not both at once.</li>
          </ul>
          <Callout tone="teal" title="Which should I use?" icon={<Sparkles size={16} />}>
            For solo campaign, Zombies and custom maps on the official Steam game, launch with T7Patch. For Alterware&apos;s
            multiplayer servers, launch T7X. Both share the same local library, tuning and overlay cleanup.
          </Callout>
        </>
      ),
    },
    {
      id: "friends",
      title: "Friends, extras and support",
      short: "Invite packs, setup wizard, browser and diagnostics",
      icon: <Users size={15} />,
      content: (
        <>
          <h4 className="mt-1 font-display text-[14px] font-semibold text-ink">Setup wizard</h4>
          <p>
            On a fresh PC NachtKit opens a setup wizard the first time it starts. It finds Black Ops III across your Steam
            libraries (or lets you browse to the game folder), generates a network password, installs T7Patch, applies the
            detected hardware preset, flips the safe Windows fixes, and asks which optional extras you want before turning them
            on. Press <strong className="text-ink-soft">Do everything</strong> to run it in one go, or{" "}
            <strong className="text-ink-soft">I&apos;ll do it later</strong>; you can reopen it any time from Play, Settings or
            the command palette.
          </p>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">Friend packs</h4>
          <p>
            <strong className="text-ink-soft">Play together</strong> builds an invite pack from your session: network password,
            Friends only and auto-install-off flags, tuning and launch preset, and the workshop IDs of your local maps and mods.
            Copy the code, copy the plain invite message for someone without NachtKit, or save a{" "}
            <Kbd>.nachtkit</Kbd> file. On the friend&apos;s PC, paste the code (or open the file), press Review pack to see what
            changes, then Apply pack. NachtKit sets their T7Patch config, applies the tuning and launch options, and queues the
            missing workshop items through SteamCMD so everyone ends up with the same maps.
          </p>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">Built-in Workshop browser</h4>
          <p>
            An optional extra, off by default until you accept it in the wizard or Settings. It opens Steam Workshop in its own
            window with a <strong className="text-ink-soft">Download with NachtKit</strong> bar on item and collection pages, so
            friends do not need Tampermonkey. You can also paste a workshop link into Library &gt; Downloader: single items,
            collection links and several links pasted at once are supported. Leaving the browser off keeps the app light; the
            Tampermonkey userscript remains the option for your normal browser.
          </p>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">Library quality of life</h4>
          <ul>
            <li>
              <strong className="text-ink-soft">Disable / enable</strong> moves a local map or mod into{" "}
              <Kbd>.nachtkit-disabled</Kbd> without deleting it, so the game stops listing it but it stays on disk.
            </li>
            <li>
              <strong className="text-ink-soft">Roll back</strong> swaps a tracked item back to the previous version saved when
              you updated it; the replaced copy becomes the new rollback, so you can swap back again.
            </li>
            <li>
              <strong className="text-ink-soft">Repair setup</strong> on Play re-applies tuning, renames d3dcompiler_46.dll
              after a Steam file verify, rewrites the T7Patch config and restarts the bridge.
            </li>
          </ul>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">Locations, portable mode and support</h4>
          <ul>
            <li>
              Settings has Browse buttons for the game folder and a separate downloads and tools folder (SteamCMD, T7Patch,
              T7X cache, backups), so a small C: drive does not have to hold them.
            </li>
            <li>
              <strong className="text-ink-soft">Enable portable mode</strong> copies settings and tools into{" "}
              <Kbd>NachtKit-data</Kbd> next to the app and writes a <Kbd>portable.txt</Kbd> marker; restart NachtKit afterwards.
              Or run the exe with <Kbd>--portable</Kbd>.
            </li>
            <li>
              <strong className="text-ink-soft">Copy diagnostics</strong> or <strong className="text-ink-soft">Save support bundle</strong>{" "}
              in Settings produces a machine and app report with the network password and userscript removed. Send it when
              something breaks.
            </li>
            <li>
              <strong className="text-ink-soft">NachtKit updates</strong> check an optional HTTPS JSON manifest URL (version,
              url, notes) entered in Settings; when unset, the version button simply reports the current build.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "reference",
      title: "Tuning reference",
      short: "What each config.ini key and toggle changes",
      icon: <BookOpen size={15} />,
      content: (
        <>
          <h4 className="font-display text-[14px] font-semibold text-ink">players\config.ini keys written by Apply tuning</h4>
          <div className="mt-2 overflow-hidden rounded-xl border border-line">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead className="bg-bg-raised text-[10.5px] uppercase tracking-[0.1em] text-dim">
                <tr>
                  <th className="px-3 py-2 font-semibold">Key</th>
                  <th className="px-3 py-2 font-semibold">NachtKit setting</th>
                  <th className="px-3 py-2 font-semibold">Effect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-muted">
                <tr>
                  <td className="px-3 py-2 font-mono text-[11px] text-ink-soft">MaxFPS</td>
                  <td className="px-3 py-2">FPS cap (0 = uncapped)</td>
                  <td className="px-3 py-2">Hard frame-rate cap; keeps frame times stable</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-mono text-[11px] text-ink-soft">Vsync</td>
                  <td className="px-3 py-2">V-Sync</td>
                  <td className="px-3 py-2">0 or 1; off lets the cap control pacing</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-mono text-[11px] text-ink-soft">FullScreenMode</td>
                  <td className="px-3 py-2">Display mode</td>
                  <td className="px-3 py-2">0 windowed, 1 fullscreen, 2 borderless fullscreen window</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-mono text-[11px] text-ink-soft">WorkerThreads</td>
                  <td className="px-3 py-2">Worker threads 2-4</td>
                  <td className="px-3 py-2">Job queue thread count; 2 avoids oversubscribing many-core CPUs</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-mono text-[11px] text-ink-soft">SmoothFramerate</td>
                  <td className="px-3 py-2">Frame rate smoothing</td>
                  <td className="px-3 py-2">1 can add input lag and drops; recommended 0</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-mono text-[11px] text-ink-soft">MaxFrameLatency</td>
                  <td className="px-3 py-2">Max frame latency 0-4</td>
                  <td className="px-3 py-2">Pre-rendered frames; 0 is lowest input lag</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-mono text-[11px] text-ink-soft">SerializeRender</td>
                  <td className="px-3 py-2">Serialize render</td>
                  <td className="px-3 py-2">0 off, 2 serialises render work for steadier frame times</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-mono text-[11px] text-ink-soft">RestrictGraphicsOptions</td>
                  <td className="px-3 py-2">Restrict graphics options</td>
                  <td className="px-3 py-2">1 hides demanding options; 0 unlocks all graphics settings</td>
                </tr>
              </tbody>
            </table>
          </div>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">System toggles (apply immediately)</h4>
          <ul>
            <li>
              <strong className="text-ink-soft">Rename d3dcompiler_46.dll</strong> swaps the bundled shader compiler for
              Windows&apos; current one via a rename to <Kbd>.nachtkit-bak</Kbd>, reversible with the same switch.
            </li>
            <li>
              <strong className="text-ink-soft">Disable fullscreen optimisations</strong> writes{" "}
              <Kbd>~ DISABLEDXMAXIMIZEDWINDOWEDMODE</Kbd> into the current user&apos;s compatibility layer entry for{" "}
              <Kbd>BlackOps3.exe</Kbd> and <Kbd>t7x.exe</Kbd>.
            </li>
            <li>
              <strong className="text-ink-soft">Disable Xbox Game Bar capture</strong> sets Windows Game DVR capture off for
              the current user.
            </li>
            <li>
              <strong className="text-ink-soft">CPU affinity</strong> calls <Kbd>SetProcessAffinityMask</Kbd> on the game
              process when it appears. It only lasts for that session; closing the game clears it.
            </li>
            <li>
              <strong className="text-ink-soft">Overlay list</strong> only kills processes from NachtKit&apos;s known overlay
              list (Discord, Overwolf helpers, OBS, Game Bar, NVIDIA Share/Overlay, RTSS, MSI Afterburner). Anything else is
              ignored.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "troubleshooting",
      title: "Troubleshooting",
      short: "Common snags and quick fixes",
      icon: <LifeBuoy size={15} />,
      content: (
        <>
          <h4 className="font-display text-[14px] font-semibold text-ink">BO3 is installed but NachtKit says it was not found</h4>
          <p>
            Steam can hold libraries on other drives. NachtKit reads every library in{" "}
            <Kbd>libraryfolders.vdf</Kbd>. If the install is in an unusual folder, paste its path into{" "}
            <strong className="text-ink-soft">Settings &gt; Game folder override</strong> and rescan.
          </p>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">Apply tuning is disabled</h4>
          <p>
            <Kbd>players\config.ini</Kbd> is created when Black Ops III first launches. Start the game once through Steam,
            close it, then return to Tuning. Game-folder toggles like d3dcompiler still need the game folder to exist but do
            not need config.ini.
          </p>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">T7Patch stopped attaching after a BO3 update</h4>
          <p>
            Game updates change <Kbd>BlackOps3.exe</Kbd> and break the patch offsets. Open Protect and press{" "}
            <strong className="text-ink-soft">Check for updates</strong>; install the newer fork release once it is out. Do not
            mix the old 2.04 build with a 2026 executable.
          </p>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">The workshop button says NachtKit is offline</h4>
          <p>
            NachtKit must be running for the userscript to reach the bridge. Check the sidebar&apos;s{" "}
            <strong className="text-ink-soft">Workshop bridge</strong> indicator or the Workshop button tab. If the port is in
            use, pick another port in Settings and reinstall the userscript from the new URL. The script also needs Tampermonkey&apos;s{" "}
            <Kbd>@connect 127.0.0.1</Kbd> permission, which the bundled script already requests.
          </p>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">SteamCMD fails or hangs</h4>
          <p>
            First run downloads and updates SteamCMD itself and can take a minute. If it fails, check the job log: a removed
            or private workshop item cannot be downloaded, and a collection ID is not a downloadable mod. Steam &quot;Verify
            integrity&quot; does not repair SteamCMD; NachtKit can re-download it if you clear{" "}
            <Kbd>AppData\Local\NachtKit\tools\steamcmd</Kbd>.
          </p>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">An imported item shows Unrecognized</h4>
          <p>
            NachtKit looks for <Kbd>mod.json</Kbd> for mods, or a <Kbd>zone</Kbd> folder / <Kbd>zm_*.ff</Kbd> /{" "}
            <Kbd>mp_*.ff</Kbd> files for custom maps. Workshop collections, sound packs with none of those, and Wallpaper
            Engine style uploads are not something BO3 can load from a mod folder.
          </p>
          <h4 className="mt-4 font-display text-[14px] font-semibold text-ink">The game overwrote my tuning changes</h4>
          <p>
            BO3 writes <Kbd>config.ini</Kbd> when you change settings in its menus. Re-apply the tuning or use{" "}
            <strong className="text-ink-soft">Restore backup</strong> in Tuning to bring back the last NachtKit snapshot.
          </p>
        </>
      ),
    },
    {
      id: "sources",
      title: "Sources and credits",
      short: "Where the facts and tools come from",
      icon: <ShieldCheck size={15} />,
      content: (
        <>
          <ul>
            <li>
              <LinkButton url="https://github.com/Scroptss/T7Patch">Scroptss/T7Patch</LinkButton> - maintained T7Patch fork
              (v3.13, December 2026), source and release notes.{" "}
              <LinkButton url="https://github.com/shiversoftdev/t7patch">shiversoftdev/t7patch</LinkButton> - original by
              Serious, last release 2.04.
            </li>
            <li>
              <LinkButton url="https://alterware.dev/docs">Alterware documentation</LinkButton> and{" "}
              <LinkButton url="https://forum.alterware.dev">Alterware forum</LinkButton> - T7X downloads, installation notes and
              server guidance.
            </li>
            <li>
              <LinkButton url="https://pcgamingwiki.com/wiki/Call_of_Duty:_Black_Ops_III">PCGamingWiki: Black Ops III</LinkButton>{" "}
              - config key values, stutter and RTX 5000 notes, launch options.
            </li>
            <li>
              <LinkButton url="https://steamcommunity.com/app/311210/discussions/0/766311130382675650">
                Steam discussion: February 2026 update and the current state of RCE vulnerabilities
              </LinkButton>{" "}
              - community summary of what remains unpatched.
            </li>
            <li>
              <LinkButton url="https://steamcommunity.com/sharedfiles/filedetails/?id=557798243">
                Steam guide: Black Ops III General, Settings &amp; MORE
              </LinkButton>{" "}
              - config.ini explanations and frame cap advice.
            </li>
            <li>
              <LinkButton url="https://steamcommunity.com/sharedfiles/filedetails/?id=3611902518">
                Steam guide: T7 safety patch and local mods
              </LinkButton>{" "}
              - local mods/usermaps folder workflow.
            </li>
            <li>
              <LinkButton url="https://docs.cbservers.xyz/guides/custom-maps-bo3">CBServers: installing custom maps</LinkButton> -
              SteamCMD workshop download and usermaps layout.
            </li>
          </ul>
          <Callout tone="warn" title="Facts go stale" icon={<CircleAlert size={16} />}>
            T7Patch and T7X are community projects; versions and exploit coverage change after BO3 updates. The Protect page
            checks GitHub and Alterware for current releases, and the Guide is reviewed alongside NachtKit releases.
          </Callout>
        </>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="page-title">Guide</h1>
        <p className="mt-2 max-w-[700px] text-[13.5px] leading-relaxed text-muted">
          Settings reference and troubleshooting for NachtKit, Workshop content, T7Patch, T7X, and Black Ops III stability.
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        <aside className="xl:sticky xl:top-0 xl:col-span-3">
          <div className="card !p-3">
            <div className="eyebrow mb-2 px-2 pt-1">Contents</div>
            <nav className="flex flex-col gap-0.5" aria-label="Guide sections">
              {sections.map((section) => (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => scrollTo(section.id)}
                  className={`flex items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    active === section.id ? "bg-panel2 text-ink" : "text-muted hover:bg-bg-raised hover:text-ink"
                  }`}
                >
                  <span className={`mt-0.5 ${active === section.id ? "text-accent" : "text-dim"}`}>{section.icon}</span>
                  <span className="min-w-0">
                    <span className="block text-[12.5px] font-semibold leading-tight">{section.title}</span>
                    <span className="mt-0.5 block text-[10.5px] leading-snug text-dim">{section.short}</span>
                  </span>
                </button>
              ))}
            </nav>
            <div className="mt-2 rounded-xl border border-line bg-bg-raised px-3 py-2.5 text-[11px] leading-relaxed text-dim">
              Looking for a control? Press <Kbd>Ctrl+K</Kbd> on any page and type the setting name.
            </div>
          </div>
        </aside>

        <div className="flex flex-col gap-4 xl:col-span-9">
          {sections.map((section) => (
            <section key={section.id} id={`guide-${section.id}`} className="card guide-section">
              <div className="mb-2 flex items-center justify-between gap-3">
                <h3 className="!mb-0 flex items-center gap-2.5">
                  <span className="grid h-8 w-8 place-items-center rounded-[10px] border border-line bg-bg-raised text-accent">
                    {section.icon}
                  </span>
                  {section.title}
                </h3>
                <Badge tone="muted">{String(sections.indexOf(section) + 1).padStart(2, "0")}</Badge>
              </div>
              {section.content}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
