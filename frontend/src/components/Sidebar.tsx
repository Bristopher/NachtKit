import {
  BookOpen,
  Library,
  PanelLeftClose,
  PanelLeftOpen,
  Rocket,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Wifi,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import type { AppState, PageId } from "../api";
import { Tip } from "./ui";

const NAV: { id: PageId; label: string; icon: LucideIcon; hint: string }[] = [
  { id: "play", label: "Play", icon: Rocket, hint: "Launch, pre-flight checks and status" },
  { id: "library", label: "Library", icon: Library, hint: "Local maps, mods, workshop cleanup and downloads" },
  { id: "friends", label: "Play together", icon: Users, hint: "Share an invite pack with friends" },
  { id: "tuning", label: "Tuning", icon: SlidersHorizontal, hint: "Stutter fixes, display, affinity and overlays" },
  { id: "protect", label: "Protect", icon: ShieldCheck, hint: "T7Patch, T7X and multiplayer safety" },
  { id: "guide", label: "Guide", icon: BookOpen, hint: "How it all works and what stays safe" },
];

export function Sidebar({
  page,
  onNavigate,
  state,
  collapsed,
  onToggleCollapse,
  onOpenSettings,
}: {
  page: PageId;
  onNavigate: (page: PageId) => void;
  state: AppState;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenSettings: () => void;
}) {
  const libraryCount = state.library.total_items;
  const protectDot = state.t7patch.update_available || state.t7x.update_available || !state.t7patch.installed;
  const bridge = state.bridge;

  return (
    <aside className="sidebar" data-collapsed={collapsed}>
      <div className={`flex items-center gap-3 px-1 pb-5 ${collapsed ? "justify-center" : ""}`}>
        <div className="brand-mark" aria-hidden="true">
          N
        </div>
        {!collapsed ? (
          <div className="min-w-0">
            <div className="font-display text-[17px] font-bold leading-none tracking-[-0.04em] text-ink">
              NachtKit
            </div>
            <div className="eyebrow mt-1.5 !text-[9px] !tracking-[0.17em]">BO3 launcher</div>
          </div>
        ) : null}
      </div>

      <div className={`eyebrow mb-2 px-2 ${collapsed ? "text-center !text-[8px]" : ""}`}>
        {collapsed ? "•••" : "Workspace"}
      </div>
      <nav className="flex flex-col gap-1.5" aria-label="Main navigation">
        {NAV.map((item) => {
          const Icon = item.icon;
          const button = (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${collapsed ? "justify-center !px-0" : ""}`}
              data-active={page === item.id}
              aria-current={page === item.id ? "page" : undefined}
              aria-label={item.label}
              onClick={() => onNavigate(item.id)}
            >
              <Icon size={18} strokeWidth={2} className="nav-icon" />
              {!collapsed ? <span>{item.label}</span> : null}
              {!collapsed && item.id === "library" && libraryCount > 0 ? (
                <span className="nav-count">{libraryCount}</span>
              ) : null}
              {item.id === "protect" && protectDot ? (
                <span
                  className={`h-1.5 w-1.5 rounded-full bg-accent ${collapsed ? "absolute right-2 top-2" : "ml-auto"}`}
                />
              ) : null}
            </button>
          );
          return collapsed ? (
            <Tip key={item.id} label={`${item.label}: ${item.hint}`} side="right">
              {button}
            </Tip>
          ) : (
            button
          );
        })}
      </nav>

      <div className="flex-1" />

      {!collapsed ? (
        <div className="mb-3 rounded-[14px] border border-line bg-bg-raised px-3 py-2.5">
          <div className="flex items-center gap-2">
            {bridge.running ? (
              <Wifi size={13} className="text-good" />
            ) : (
              <WifiOff size={13} className="text-dim" />
            )}
            <span className="text-[11.5px] font-semibold text-ink-soft">Workshop bridge</span>
            <span
              className={`ml-auto h-1.5 w-1.5 rounded-full ${bridge.running ? "bg-good" : "bg-dim"}`}
              aria-hidden="true"
            />
          </div>
          <div className="mt-1 font-mono text-[10.5px] text-dim">
            {bridge.running ? `Listening on :${bridge.port}` : bridge.error ? "Port blocked" : "Off in Settings"}
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        {collapsed ? (
          <Tip label="Settings" side="right">
            <button type="button" className="nav-item justify-center !px-0" aria-label="Settings" onClick={onOpenSettings}>
              <Settings size={18} />
            </button>
          </Tip>
        ) : (
          <button type="button" className="nav-item" onClick={onOpenSettings}>
            <Settings size={18} className="nav-icon" />
            <span>Settings</span>
            <span className="ml-auto font-mono text-[9.5px] text-dim">{state.app.version}</span>
          </button>
        )}
        {collapsed ? (
          <Tip label="Expand sidebar" side="right">
            <button
              type="button"
              className="nav-item justify-center !px-0"
              aria-label="Expand sidebar"
              onClick={onToggleCollapse}
            >
              <PanelLeftOpen size={18} />
            </button>
          </Tip>
        ) : (
          <button type="button" className="nav-item" onClick={onToggleCollapse}>
            <PanelLeftClose size={18} className="nav-icon" />
            <span>Collapse sidebar</span>
          </button>
        )}
      </div>
    </aside>
  );
}
