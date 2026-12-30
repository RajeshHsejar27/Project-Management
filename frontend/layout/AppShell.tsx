import React, { useEffect } from "react";
import { useAppStore } from "../store/useAppStore";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const theme = useAppStore((s) => s.theme);
  const accentColor = useAppStore((s) => s.settings["accent_color"] || "#7c3aed");

  useEffect(() => {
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
  }, [theme]);

  // Load settings and workspaces from database on app startup
  useEffect(() => {
    async function init() {
      try {
        // Load settings
        const all = await window.settingsAPI.getAll();
        const map: Record<string, string> = {};
        (all as any[]).forEach((s) => (map[s.key] = s.value));
        useAppStore.getState().setSettings(map);

        // Apply persisted theme if it exists
        if (map["theme"] && ["light", "dark", "system"].includes(map["theme"])) {
          useAppStore.getState().setTheme(map["theme"] as any);
        }

        // Load workspaces globally so sidebar always shows them
        const ws = await window.workspaceAPI.list();
        useAppStore.getState().setWorkspaces(ws as any[]);

        // Rehydrate the global clipboard (persisted across sessions)
        const savedClipboard = map["clipboard"];
        if (savedClipboard) {
          try {
            const parsed = JSON.parse(savedClipboard);
            if (parsed && Array.isArray(parsed.nodes)) {
              useAppStore.getState().setClipboard(parsed);
            }
          } catch (err) {
            console.error("Failed to restore clipboard:", err);
          }
        }

        // Set active workspace if none set
        const state = useAppStore.getState();
        if (!state.activeWorkspaceId && ws.length > 0) {
          const active = await window.workspaceAPI.getActive();
          state.setActiveWorkspace(active || ws[0].id);
        }
      } catch (err) {
        console.error("Failed to initialize app:", err);
      }
    }
    init();
  }, []);

  // Inject dynamic accent color CSS classes
  useEffect(() => {
    let style = document.getElementById("pm-accent-style") as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement("style");
      style.id = "pm-accent-style";
      document.head.appendChild(style);
    }
    const hexToRgba = (hex: string, alpha: number) => {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    };
    style.textContent = `
      .pm-accent-bg { background-color: ${accentColor} !important; }
      .pm-accent-bg-hover:hover { background-color: ${accentColor} !important; }
      .pm-accent-text { color: ${accentColor} !important; }
      .pm-accent-border { border-color: ${accentColor} !important; }
      .pm-accent-bg-light { background-color: ${hexToRgba(accentColor, 0.15)} !important; }
      .pm-accent-bg-light-hover:hover { background-color: ${hexToRgba(accentColor, 0.15)} !important; }
      .pm-accent-ring:focus { outline-color: ${accentColor} !important; box-shadow: 0 0 0 2px ${hexToRgba(accentColor, 0.3)} !important; }
    `;
  }, [accentColor]);

  return (
    <div className="flex w-screen h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {children}
    </div>
  );
}
