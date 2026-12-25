import type { AppState, PageId } from "../api";

export type LibraryTab = "library" | "cleanup" | "downloader" | "bridge";

export interface RemoteStatus {
  t7patch: "idle" | "loading" | "ok" | "error";
  t7x: "idle" | "loading" | "ok" | "error";
}

export interface PageCtx {
  state: AppState;
  refreshState: () => Promise<void>;
  runJob: (kind: string, payload?: Record<string, unknown>) => Promise<boolean>;
  navigate: (page: PageId, tab?: string) => void;
  openSettings: () => void;
  openPalette: () => void;
  openWizard: () => void;
  remote: RemoteStatus;
  refreshRemote: () => Promise<void>;
  libraryTab: LibraryTab;
  setLibraryTab: (tab: LibraryTab) => void;
}
