import React, { useEffect, useState } from "react";
import {
  Moon, Sun, Monitor, Type, Grid3x3, Palette,
  Save, Database, Keyboard, AlertTriangle,
  Download, Upload, Info, RotateCcw, Trash2,
} from "lucide-react";
import Sidebar from "../layout/Sidebar";
import { useAppStore } from "../store/useAppStore";

const accentColors = [
  { color: "#7c3aed", name: "Violet" },
  { color: "#3b82f6", name: "Blue" },
  { color: "#06b6d4", name: "Cyan" },
  { color: "#22c55e", name: "Green" },
  { color: "#eab308", name: "Yellow" },
  { color: "#f97316", name: "Orange" },
  { color: "#ef4444", name: "Red" },
  { color: "#ec4899", name: "Pink" },
];

export default function SettingsView() {
  const [folder,setFolder] = useState("");
  useEffect(()=>{void window.profileAPI.path().then(setFolder)},[]);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const zSettings = useAppStore((s) => s.settings);
  const zSetSetting = useAppStore((s) => s.setSetting);
  const [settings, setLocalSettings] = useState<Record<string, string>>({});
  const [savedFlash, setSavedFlash] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const all = await window.settingsAPI.getAll();
      const map: Record<string, string> = {};
      (all as any[]).forEach((s) => (map[s.key] = s.value));
      setLocalSettings(map);
      useAppStore.getState().setSettings(map);
    }
    load();
  }, []);

  const updateSetting = async (key: string, value: string) => {
    setLocalSettings((prev) => ({ ...prev, [key]: value }));
    try {
      await window.settingsAPI.set(key, value);
    } catch (error) {
      alert("Could not save setting. " + String(error));
      return;
    }
    zSetSetting(key, value);
    setSavedFlash(key);
    setTimeout(() => setSavedFlash(null), 600);
  };

  const [activeTab, setActiveTab] = useState("appearance");

  const tabs = [
    { id: "appearance", label: "Appearance", icon: Palette },
    { id: "graph", label: "Graph Editor", icon: Grid3x3 },
    { id: "cards", label: "Cards & Rows", icon: Type },
    { id: "data", label: "Data & Storage", icon: Database },
    { id: "backup", label: "Storage & backup", icon: Save },
    { id: "shortcuts", label: "Shortcuts", icon: Keyboard },
    { id: "advanced", label: "Advanced", icon: AlertTriangle },
  ];

  return (
    <div className="flex w-full h-full">
      <Sidebar />
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Settings</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Customize your experience and application preferences.
          </p>
        </div>

        <div className="flex-1 flex overflow-hidden">
          {/* Settings Sidebar */}
          <div className="w-56 border-r border-slate-200 dark:border-slate-800 p-3 flex flex-col gap-1 overflow-y-auto">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                    activeTab === tab.id
                      ? "pm-accent-bg-light text-[var(--pm-accent)] dark:text-[var(--pm-accent)]"
                      : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <Icon size={16} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Settings Content */}
          <div className="flex-1 overflow-y-auto p-6">
            {activeTab === "appearance" && (
              <div className="max-w-2xl space-y-6">
                <Section
                  title="Theme"
                  info="Choose how the app looks. Dark uses a dark color scheme, Light uses a light scheme, and System follows your OS preference."
                >
                  <div className="flex gap-3">
                    <ThemeButton
                      active={theme === "dark"}
                      onClick={() => setTheme("dark")}
                      icon={<Moon size={18} />}
                      label="Dark"
                    />
                    <ThemeButton
                      active={theme === "light"}
                      onClick={() => setTheme("light")}
                      icon={<Sun size={18} />}
                      label="Light"
                    />
                    <ThemeButton
                      active={theme === "system"}
                      onClick={() => setTheme("system")}
                      icon={<Monitor size={18} />}
                      label="System"
                    />
                  </div>
                </Section>

                <Section
                  title="Accent Color"
                  info="Sets the primary color used for buttons, active states, highlights, and interactive elements throughout the app."
                >
                  <div className="flex flex-wrap gap-3">
                    {accentColors.map(({ color, name }) => (
                      <button
                        key={color}
                        onClick={() => updateSetting("accent_color", color)}
                        className={`group relative w-10 h-10 rounded-full border-2 transition-all hover:scale-110 ${
                          (settings["accent_color"] || "#7c3aed") === color
                            ? "border-slate-900 dark:border-white scale-110"
                            : "border-transparent"
                        }`}
                        style={{ backgroundColor: color }}
                        title={name}
                      >
                        {(settings["accent_color"] || "#7c3aed") === color && (
                          <span className="absolute inset-0 flex items-center justify-center text-white text-xs font-bold">✓</span>
                        )}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 text-xs text-slate-400">
                    Current: {accentColors.find((a) => a.color === (settings["accent_color"] || "#7c3aed"))?.name || "Custom"}
                    {savedFlash === "accent_color" && (
                      <span className="ml-2 text-emerald-500 font-medium">Saved!</span>
                    )}
                  </div>
                </Section>
              </div>
            )}

            {activeTab === "graph" && (
              <div className="max-w-2xl space-y-6">
                <Section
                  title="Grid"
                  info="When enabled, cards snap to a grid when dragged, making alignment easier. Grid size controls the spacing between snap points."
                >
                  <ToggleSetting
                    label="Snap to Grid"
                    info="Cards will align to grid lines when you drag them. Makes tidy layouts easier."
                    value={settings["snap_to_grid"] === "true"}
                    onChange={(v) => updateSetting("snap_to_grid", v ? "true" : "false")}
                    saved={savedFlash === "snap_to_grid"}
                  />
                  <div className="flex items-center gap-4 mt-3">
                    <label className="text-sm text-slate-600 dark:text-slate-400">Default Grid Size</label>
                    <input
                      type="number"
                      min={5}
                      max={100}
                      value={settings["grid_size"] ?? "20"}
                      onChange={(e) => updateSetting("grid_size", e.target.value)}
                      className="w-20 px-2 py-1 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded text-slate-900 dark:text-slate-100 outline-none focus:border-violet-500"
                    />
                    <span className="text-xs text-slate-400">pixels between grid lines</span>
                  </div>
                </Section>

                <Section
                  title="Navigation"
                  info="Controls how you move around the graph canvas and what visual aids are shown."
                >
                  <ToggleSetting
                    label="Show Mini Map"
                    info="A small overview map in the bottom-right corner showing your entire graph and current viewport."
                    value={settings["show_minimap"] !== "false"}
                    onChange={(v) => updateSetting("show_minimap", v ? "true" : "false")}
                    saved={savedFlash === "show_minimap"}
                  />
                  <ToggleSetting
                    label="Enable Smooth Animations"
                    info="Adds smooth transitions when zooming, panning, and connecting nodes. Turn off for better performance on slower machines."
                    value={settings["smooth_animations"] !== "false"}
                    onChange={(v) => updateSetting("smooth_animations", v ? "true" : "false")}
                    saved={savedFlash === "smooth_animations"}
                  />
                </Section>

                <Section
                  title="Connection Style"
                  info="How lines between cards look. Smooth uses curved bezier lines. Step uses right-angled lines. Straight is a direct line."
                >
                  <select
                    value={settings["connection_style"] || "smooth"}
                    onChange={(e) => updateSetting("connection_style", e.target.value)}
                    className="px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded text-slate-900 dark:text-slate-100 outline-none focus:border-violet-500"
                  >
                    <option value="smooth">Smooth — curved bezier lines between cards</option>
                    <option value="step">Step — right-angled lines like a circuit diagram</option>
                    <option value="straight">Straight — direct straight lines</option>
                  </select>
                  {savedFlash === "connection_style" && (
                    <div className="mt-2 text-xs text-emerald-500 font-medium">Saved!</div>
                  )}
                </Section>
              </div>
            )}

            {activeTab === "cards" && (
              <div className="max-w-2xl space-y-6">
                <Section
                  title="Row Settings"
                  info="Controls how key-value rows behave inside each card."
                >
                  <div className="flex items-center gap-4">
                    <label className="text-sm text-slate-600 dark:text-slate-400">Auto-fit row limit</label>
                    <input
                      type="number"
                      min={1} value={settings["max_rows"] ?? "20"}
                      onChange={(e) => updateSetting("max_rows", e.target.value)}
                      className="w-20 px-2 py-1 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded text-slate-900 dark:text-slate-100 outline-none focus:border-violet-500"
                    />
                    <span className="text-xs text-slate-400">rows before scrolling</span>
                  </div>
                  <div className="flex items-center gap-4 mt-3">
                    <label className="text-sm text-slate-600 dark:text-slate-400">Default Row Key Placeholder</label>
                    <input
                      type="text"
                      value={settings["row_placeholder"] ?? "Key"}
                      onChange={(e) => updateSetting("row_placeholder", e.target.value)}
                      className="w-40 px-2 py-1 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded text-slate-900 dark:text-slate-100 outline-none focus:border-violet-500"
                    />
                  </div>
                </Section>
              </div>
            )}

            {activeTab === "data" && (
              <div className="max-w-2xl space-y-6">
                <Section
                  title="Data Management"
                  info="Your data is stored in a local SQLite database. It never leaves your computer. Use these tools to move data in and out."
                >
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    All data is stored locally in an SQLite database file in your user data folder. No data is ever sent to any server.
                  </p>
                  <div className="flex gap-3 mt-4">
                    <button
                      onClick={() => window.dataAPI.exportCards()}
                      className="flex items-center gap-2 px-4 py-2 text-sm bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
                    >
                      <Download size={16} /> Export All Data
                    </button>
                    <button
                      onClick={() => {
                        const input = document.createElement("input");
                        input.type = "file";
                        input.accept = ".xlsx";
                        input.onchange = async (e: any) => {
                          const file = e.target.files[0];
                          if (file) {
                            try {
                              const arrayBuffer = await file.arrayBuffer();
                              const uint8Array = new Uint8Array(arrayBuffer);
                              const fileData = Array.from(uint8Array);
                              const result = await window.dataAPI.importCards(fileData);
                              alert(`Import complete!\n\nWorkspaces: ${result.workspaces || 0}\nCards: ${result.entities || 0}\nRows: ${result.rows || 0}\nRelationships: ${result.relationships || 0}\nSkipped sheets: ${result.skipped}`);
                            } catch (err) {
                              alert("Import failed: " + String(err));
                            }
                          }
                        };
                        input.click();
                      }}
                      className="flex items-center gap-2 px-4 py-2 text-sm bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
                    >
                      <Upload size={16} /> Import Data
                    </button>
                  </div>
                </Section>
              </div>
            )}

            {activeTab === "backup" && (
              <div className="max-w-2xl space-y-6">
                <Section title="App data folder" info="PMG uses this folder for all workspaces, settings, backups and browser storage.">
                  <p className="break-all text-sm font-mono mb-2">{folder}</p>
                  <p className="text-sm mb-3">Choose an empty private folder. PMG will restart, copy and verify your data, then use the new location. The old copy stays in place. Keep the drive connected. Masked values are stored in plain text in the database and backups.</p>
                  <button className="pm-accent-bg rounded px-3 py-2 text-sm text-white" onClick={()=>window.profileAPI.move().catch(error=>alert(error.message))}>Change folder and restart</button>
                </Section>
                <Section
                  title="Backups"
                  info="Backups are complete copies of your entire database. Restoring replaces your current data with the backup."
                >
                  <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4 mb-4">
                    <div className="flex items-start gap-2">
                      <Info size={16} className="text-blue-600 dark:text-blue-400 mt-0.5 flex-shrink-0" />
                      <div className="text-sm text-blue-700 dark:text-blue-300">
                        <p className="font-medium mb-1">What gets backed up?</p>
                        <p>Everything — all workspaces, entities (cards), key-value rows, relationships, and app settings. PMG keeps the latest 24 hourly backups while running. Manual backups are kept until you remove them.</p>
                      </div>
                    </div>
                  </div>

                  <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-4 mb-4">
                    <div className="flex items-start gap-2">
                      <RotateCcw size={16} className="text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
                      <div className="text-sm text-amber-700 dark:text-amber-300">
                        <p className="font-medium mb-1">How does restore work?</p>
                        <p>Restoring replaces your current database with the backup file. Any changes made since the backup will be lost. The app will reload automatically after restore to load the recovered data.</p>
                      </div>
                    </div>
                  </div>

                  <BackupManager />
                </Section>
              </div>
            )}

            {activeTab === "shortcuts" && (
              <div className="max-w-2xl space-y-6">
                <Section
                  title="Keyboard Shortcuts"
                  info="Global shortcuts that work anywhere in the app. Shortcuts only work when you are not typing in a text field."
                >
                  <ShortcutTable />
                </Section>
              </div>
            )}

            {activeTab === "advanced" && (
              <div className="max-w-2xl space-y-6">
                <Section
                  title="Danger Zone"
                  info="These actions are destructive and cannot be undone. Use with caution."
                >
                  <div className="p-4 border border-red-200 dark:border-red-900/50 rounded-lg bg-red-50 dark:bg-red-900/10">
                    <p className="text-sm text-red-700 dark:text-red-400 mb-3">
                      Resetting will clear all your preferences (theme, accent color, grid settings, etc.) back to defaults. Your cards and data are not affected.
                    </p>
                    <button
                      onClick={() => {
                        if (window.confirm("Reset ALL settings to defaults? This cannot be undone.")) {
                          // Reset logic
                        }
                      }}
                      className="px-4 py-2 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors"
                    >
                      Reset All Settings
                    </button>
                  </div>
                </Section>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({ title, info, children }: { title: string; info?: string; children: React.ReactNode }) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      {info && (
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4 leading-relaxed">{info}</p>
      )}
      {!info && <div className="mb-4" />}
      {children}
    </div>
  );
}

function ThemeButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm border transition-colors ${
        active
          ? "pm-accent-bg text-white pm-accent-border"
          : "bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function ToggleSetting({
  label,
  info,
  value,
  onChange,
  saved,
}: {
  label: string;
  info?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  saved?: boolean;
}) {
  return (
    <div className="py-2">
      <div className="flex items-center justify-between">
        <div>
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{label}</span>
          {saved && <span className="ml-2 text-xs text-emerald-500 font-medium">Saved!</span>}
        </div>
        <button
          onClick={() => onChange(!value)}
          className={`relative w-11 h-6 rounded-full transition-colors ${
            value ? "pm-accent-bg" : "bg-slate-300 dark:bg-slate-600"
          }`}
        >
          <span
            className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-transform ${
              value ? "translate-x-5" : "translate-x-0"
            }`}
          />
        </button>
      </div>
      {info && (
        <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">{info}</p>
      )}
    </div>
  );
}

function ShortcutTable() {
  const shortcuts = [
    { key: "Ctrl + N", action: "New Entity" },
    { key: "Ctrl + Shift + N", action: "New Workspace" },
    { key: "Ctrl + Z", action: "Undo" },
    { key: "Ctrl + Y / Ctrl + Shift + Z", action: "Redo" },
    { key: "Delete", action: "Delete Selected" },
    { key: "Ctrl + A", action: "Select All" },
    { key: "Space + Drag", action: "Pan Canvas (when enabled)" },
    { key: "Ctrl + F", action: "Search" },
  ];

  return (
    <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 dark:bg-slate-800">
          <tr>
            <th className="px-4 py-2 text-left text-slate-600 dark:text-slate-400 font-medium">Shortcut</th>
            <th className="px-4 py-2 text-left text-slate-600 dark:text-slate-400 font-medium">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
          {shortcuts.map((s) => (
            <tr key={s.key}>
              <td className="px-4 py-2 font-mono text-slate-700 dark:text-slate-300">{s.key}</td>
              <td className="px-4 py-2 text-slate-600 dark:text-slate-400">{s.action}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BackupManager() {
  const [backups, setBackups] = useState<string[]>([]);

  useEffect(() => {
    loadBackups();
  }, []);

  async function loadBackups() {
    const list = await window.backupAPI.list();
    setBackups(list);
  }

  async function handleRestore(filename: string) {
    if (!window.confirm(`Restore from backup: ${filename}?\n\nThis will replace your current data with the backup. The app will reload.`)) return;
    try {await window.backupAPI.restore(filename);} catch(error){alert(String(error)); return;}
    alert("Backup restored. The app will reload.");
    window.location.reload();
  }

  return (
    <div className="space-y-2">
      <button className="text-violet-500 text-sm" onClick={()=>window.backupAPI.create().then(loadBackups).catch(e=>alert(e.message))}>Back up now</button>
      {backups.length === 0 && (
        <p className="text-sm text-slate-400">No backups available yet. Backups are created automatically.</p>
      )}
      {backups.map((b) => (
        <div
          key={b}
          className="flex items-center justify-between px-3 py-2 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700"
        >
          <span className="text-sm text-slate-700 dark:text-slate-300 font-mono">{b}</span>
          <button
            onClick={() => handleRestore(b)}
            className="px-3 py-1 text-xs pm-accent-bg hover:brightness-110 text-white rounded transition-colors"
          >
            Restore
          </button>
        </div>
      ))}
    </div>
  );
}
