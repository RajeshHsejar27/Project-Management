import { create } from "zustand";
import { ClipboardSnapshot } from "../../shared/types";

interface Workspace {
  id: string;
  name: string;
  color: string;
}

interface AppState {
  theme: "light" | "dark" | "system";
  setTheme: (theme: "light" | "dark" | "system") => void;

  activeWorkspaceId: string | null;
  setActiveWorkspace: (id: string) => void;

  workspaces: Workspace[];
  setWorkspaces: (workspaces: Workspace[]) => void;
  addWorkspace: (workspace: Workspace) => void;
  removeWorkspace: (id: string) => void;
  renameWorkspace: (id: string, name: string) => void;

  // Open workspace tabs (persisted in session, not in DB)
  openWorkspaceIds: string[];
  openWorkspace: (id: string) => void;
  closeWorkspace: (id: string) => void;
  setOpenWorkspaceIds: (ids: string[]) => void;

  sidebarCollapsed: boolean;
  toggleSidebar: () => void;

  settings: Record<string, string>;
  setSetting: (key: string, value: string) => void;
  setSettings: (settings: Record<string, string>) => void;

  // Global clipboard for cross-workspace copy/paste of entities.
  // Lives here (not in a component ref) so it survives route changes.
  clipboard: ClipboardSnapshot | null;
  setClipboard: (clipboard: ClipboardSnapshot | null) => void;
}

export const useAppStore = create<AppState>((set) => ({
  theme: "system",
  setTheme: (theme) => {
    set({ theme });
    // Save to DB for persistence
    if (typeof window !== "undefined" && window.settingsAPI) {
      window.settingsAPI.set("theme", theme).catch(() => {});
    }
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
      document.documentElement.classList.remove("light");
    } else if (theme === "light") {
      document.documentElement.classList.remove("dark");
      document.documentElement.classList.add("light");
    } else {
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      if (prefersDark) document.documentElement.classList.add("dark");
      else document.documentElement.classList.remove("dark");
    }
  },

  activeWorkspaceId: null,
  setActiveWorkspace: (id) => {
    set({ activeWorkspaceId: id });
    window.workspaceAPI.setActive(id).catch(console.error);
  },

  workspaces: [],
  setWorkspaces: (workspaces) => set({ workspaces }),
  addWorkspace: (workspace) =>
    set((state) => {
      const newWorkspaces = [...state.workspaces, workspace];
      const newOpenIds = state.openWorkspaceIds.includes(workspace.id)
        ? state.openWorkspaceIds
        : [...state.openWorkspaceIds, workspace.id];
      return {
        workspaces: newWorkspaces,
        openWorkspaceIds: newOpenIds,
      };
    }),
  removeWorkspace: (id) =>
    set((state) => ({
      workspaces: state.workspaces.filter((w) => w.id !== id),
      openWorkspaceIds: state.openWorkspaceIds.filter((wid) => wid !== id),
      activeWorkspaceId: state.activeWorkspaceId === id
        ? state.workspaces.find((w) => w.id !== id)?.id || null
        : state.activeWorkspaceId,
    })),
  renameWorkspace: (id, name) =>
    set((state) => ({
      workspaces: state.workspaces.map((w) =>
        w.id === id ? { ...w, name } : w
      ),
    })),

  openWorkspaceIds: [],
  openWorkspace: (id) =>
    set((state) => ({
      openWorkspaceIds: state.openWorkspaceIds.includes(id)
        ? state.openWorkspaceIds
        : [...state.openWorkspaceIds, id],
    })),
  closeWorkspace: (id) =>
    set((state) => {
      const newOpenIds = state.openWorkspaceIds.filter((wid) => wid !== id);
      // If closing the active workspace, switch to another open one
      let newActiveId = state.activeWorkspaceId;
      if (state.activeWorkspaceId === id && newOpenIds.length > 0) {
        newActiveId = newOpenIds[newOpenIds.length - 1];
      }
      return {
        openWorkspaceIds: newOpenIds,
        activeWorkspaceId: newActiveId,
      };
    }),
  setOpenWorkspaceIds: (ids) => set({ openWorkspaceIds: ids }),

  sidebarCollapsed: false,
  toggleSidebar: () =>
    set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

  settings: {},
  setSetting: (key, value) =>
    set((state) => ({
      settings: { ...state.settings, [key]: value },
    })),
  setSettings: (settings) => set({ settings }),

  clipboard: null,
  setClipboard: (clipboard) => {
    set({ clipboard });
    // Persist clipboard so it survives navigation and app restarts.
    if (typeof window !== "undefined" && window.settingsAPI) {
      if (clipboard) {
        window.settingsAPI.set("clipboard", JSON.stringify(clipboard)).catch(() => {});
      } else {
        window.settingsAPI.set("clipboard", "").catch(() => {});
      }
    }
  },
}));
