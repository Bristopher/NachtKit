import { Command, Moon, Search, Settings2, Sun, Activity } from "lucide-react";
import type { AppState } from "../api";
import { Kbd, Tip } from "./ui";

export function TopBar({
  state,
  onOpenPalette,
  onOpenSettings,
  onToggleTheme,
}: {
  state: AppState;
  onOpenPalette: () => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
}) {
  const isDark = state.settings.theme === "dark";
  const gameRunning = state.running.game_running || state.running.t7x_running;
  const updateAvailable = Boolean(state.app_update?.update_available);
  return (
    <header className="flex h-[54px] flex-none items-center justify-between gap-4 border-b border-line bg-bg/65 px-6 backdrop-blur-md">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="grid h-6 w-6 place-items-center rounded-lg border border-line bg-panel text-muted">
          <Activity size={12} />
        </span>
        <span className="mono text-[11px] uppercase tracking-[0.13em] text-muted">
          {state.app.hostname || "This PC"}
        </span>
        <span className="text-dim">/</span>
        <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-muted">
          <span
            className={`h-1.5 w-1.5 rounded-full ${gameRunning ? "bg-good" : state.game.installed ? "bg-teal" : "bg-yellow"}`}
          />
          {gameRunning
            ? "Black Ops III running"
            : state.game.installed
              ? `BO3 installed${state.game.build_id ? ` · build ${state.game.build_id}` : ""}`
              : "BO3 not found on this PC"}
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenPalette}
          className="press flex h-8 items-center gap-2 rounded-[10px] border border-line bg-bg-raised px-2.5 text-[12px] text-muted transition-colors hover:border-line2 hover:text-ink"
          aria-label="Open command palette"
        >
          <Search size={13} />
          <span className="hidden sm:inline">Jump to...</span>
          <span className="ml-1 hidden items-center gap-0.5 sm:flex">
            <Kbd>
              <Command size={9} className="mr-0.5" />
              K
            </Kbd>
          </span>
        </button>
        <Tip
          label={
            updateAvailable
              ? `NachtKit ${state.app.version}: update ${state.app_update?.latest_version || ""} available. Click to open Settings.`
              : `NachtKit ${state.app.version}. Click to open Settings.`
          }
        >
          <button
            type="button"
            onClick={onOpenSettings}
            className="press flex h-8 items-center gap-1.5 rounded-[10px] border border-line bg-bg-raised px-2.5 font-mono text-[10.5px] text-muted transition-colors hover:border-line2 hover:text-ink"
            aria-label={`NachtKit version ${state.app.version}`}
          >
            <span className={updateAvailable ? "text-accent" : ""}>{state.app.version}</span>
            {updateAvailable ? <span className="h-1.5 w-1.5 rounded-full bg-accent" /> : null}
          </button>
        </Tip>
        <Tip label={isDark ? "Switch to light theme" : "Switch to dark theme"}>
          <button type="button" className="btn btn-ghost btn-icon" aria-label="Toggle theme" onClick={onToggleTheme}>
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </Tip>
        <Tip label="Settings">
          <button type="button" className="btn btn-ghost btn-icon" aria-label="Settings" onClick={onOpenSettings}>
            <Settings2 size={16} />
          </button>
        </Tip>
      </div>
    </header>
  );
}
