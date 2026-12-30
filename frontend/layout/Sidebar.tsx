import React, { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Share2,
  List,
  Search,
  Trash2,
  Settings,
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
  MoreHorizontal,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { Workspace } from "../../shared/types";

const navItems = [
  { icon: LayoutDashboard, label: "Dashboard", path: "/" },
  { icon: Share2, label: "Graph", path: "/graph" },
  { icon: List, label: "All Cards", path: "/cards" },
  { icon: Search, label: "Search", path: "/search" },
  { icon: Trash2, label: "Trash", path: "/trash" },
];

const bottomItems = [
  { icon: Settings, label: "Settings", path: "/settings" },
];

export default function Sidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);

  const active = location.pathname;

  return (
    <div
      className={`flex flex-col h-full bg-slate-100 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 transition-all duration-200 ${
        collapsed ? "w-14" : "w-56"
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between h-12 px-3 border-b border-slate-200 dark:border-slate-800">
        {!collapsed && (
          <span className="font-semibold text-sm text-slate-700 dark:text-slate-200">
            PMG
          </span>
        )}
        <button
          onClick={toggleSidebar}
          className="p-1 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>

      {/* Nav */}
      <div className="flex-1 flex flex-col gap-1 p-2 overflow-y-auto scrollbar-thin">
        {navItems.map((item) => {
          const isActive = active === item.path;
          const Icon = item.icon;
          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className={`flex items-center gap-3 px-2 py-2 rounded-md text-sm transition-colors ${
                isActive
                  ? "pm-accent-bg-light text-[var(--pm-accent)] dark:text-[var(--pm-accent)]"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800"
              }`}
              title={collapsed ? item.label : undefined}
            >
              <Icon size={18} />
              {!collapsed && <span>{item.label}</span>}
            </button>
          );
        })}

        {/* Divider */}
        {!collapsed && (
          <div className="mt-4 mb-2 px-2 text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Workspaces
          </div>
        )}
        {collapsed && (
          <div className="mt-4 mb-2 mx-auto w-6 h-px bg-slate-300 dark:bg-slate-700" />
        )}

        <WorkspaceList />
      </div>

      {/* Bottom */}
      <div className="p-2 border-t border-slate-200 dark:border-slate-800">
        {bottomItems.map((item) => {
          const isActive = active === item.path;
          const Icon = item.icon;
          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className={`flex items-center gap-3 px-2 py-2 rounded-md text-sm transition-colors ${
                isActive
                  ? "pm-accent-bg-light text-[var(--pm-accent)] dark:text-[var(--pm-accent)]"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800"
              }`}
              title={collapsed ? item.label : undefined}
            >
              <Icon size={18} />
              {!collapsed && <span>{item.label}</span>}
            </button>
          );
        })}
        <div className="mt-2 px-2 text-[10px] text-slate-400 text-center">
          {!collapsed && "v1.0.0"}
        </div>
      </div>
    </div>
  );
}

function WorkspaceList() {
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const workspaces = useAppStore((s) => s.workspaces);
  const setWorkspaces = useAppStore((s) => s.setWorkspaces);
  const activeWorkspaceId = useAppStore((s) => s.activeWorkspaceId);
  const setActiveWorkspace = useAppStore((s) => s.setActiveWorkspace);
  const addWorkspace = useAppStore((s) => s.addWorkspace);
  const removeWorkspace = useAppStore((s) => s.removeWorkspace);
  const renameWorkspace = useAppStore((s) => s.renameWorkspace);
  const openWorkspace = useAppStore((s) => s.openWorkspace);

  const [newName, setNewName] = useState("");
  const [showInput, setShowInput] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  const navigate = useNavigate();

  // Load workspaces into store on mount
  useEffect(() => {
    let cancelled = false;
    window.workspaceAPI.list().then((ws) => {
      if (cancelled || !ws) return;
      const list = ws as any[];
      if (list.length > 0) {
        setWorkspaces(list);
        const state = useAppStore.getState();
        if (!state.activeWorkspaceId) {
          window.workspaceAPI.getActive().then((activeId) => {
            if (!cancelled) setActiveWorkspace(activeId || list[0].id);
          }).catch(() => {
            if (!cancelled) setActiveWorkspace(list[0].id);
          });
        }
      }
    }).catch(console.error);
    return () => { cancelled = true; };
  }, []);

  const handleAdd = async () => {
    if (!newName.trim()) return;
    const ws = await window.workspaceAPI.create(newName.trim());
    addWorkspace(ws);
    setActiveWorkspace(ws.id);
    setNewName("");
    setShowInput(false);
    navigate("/graph");
  };

  const handleDelete = async (id: string) => {
    const confirmed = window.confirm(
      "⚠ PERMANENT DELETION\n\n" +
      "Deleting this workspace will permanently remove:\n" +
      "  • All cards inside this workspace\n" +
      "  • All key-value rows inside those cards\n" +
      "  • All relationships connected to those cards\n\n" +
      "This CANNOT be undone.\n\n" +
      "Tip: Export your data first (Settings → Data & Storage → Export All Data) to keep a backup.\n\n" +
      "Are you sure you want to delete this workspace?"
    );
    if (!confirmed) return;
    try {
      await window.workspaceAPI.delete(id);
      removeWorkspace(id);
      setMenuOpenId(null);
    } catch (err) {
      console.error("Failed to delete workspace:", err);
      alert("Failed to delete workspace. See console for details.");
    }
  };

  const startRename = (ws: Workspace) => {
    setRenamingId(ws.id);
    setRenameValue(ws.name);
    setMenuOpenId(null);
  };

  const commitRename = async (id: string) => {
    if (!renameValue.trim() || renameValue.trim() === workspaces.find(w => w.id === id)?.name) {
      setRenamingId(null);
      return;
    }
    await window.workspaceAPI.update(id, renameValue.trim());
    renameWorkspace(id, renameValue.trim());
    setRenamingId(null);
  };

  return (
    <div className="flex flex-col gap-1">
      {workspaces.map((ws) => {
        const isActive = ws.id === activeWorkspaceId;
        const isRenaming = renamingId === ws.id;
        const isMenuOpen = menuOpenId === ws.id;
        return (
          <div
            key={ws.id}
            className={`group flex items-center gap-2 px-2 py-1.5 rounded-md text-sm transition-colors ${
              isActive
                ? "pm-accent-bg-light text-[var(--pm-accent)] dark:text-[var(--pm-accent)]"
                : "text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800"
            }`}
            title={collapsed ? ws.name : undefined}
          >
            <button
              onClick={() => {
                setActiveWorkspace(ws.id);
                openWorkspace(ws.id);
                navigate("/graph");
              }}
              className="flex items-center gap-2 flex-1 min-w-0"
            >
              <span
                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                style={{ backgroundColor: ws.color || "#7c3aed" }}
              />
              {!collapsed && (
                <span
                  className="flex-1 truncate text-left"
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    startRename(ws);
                  }}
                >{ws.name}</span>
              )}
            </button>
            {!collapsed && !isRenaming && (
              <div className="relative">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpenId(isMenuOpen ? null : ws.id);
                  }}
                  className="p-0.5 rounded hover:bg-slate-300 dark:hover:bg-slate-700 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <MoreHorizontal size={12} />
                </button>
                {isMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setMenuOpenId(null)}
                    />
                    <div className="absolute right-0 top-full mt-1 z-50 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl p-1 min-w-[120px]">
                      <button
                        onClick={() => startRename(ws)}
                        className="w-full text-left px-2 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded transition-colors"
                      >
                        Rename
                      </button>
                      <button
                        onClick={() => handleDelete(ws.id)}
                        className="w-full text-left px-2 py-1.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded transition-colors"
                      >
                        Delete…
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
            {isRenaming && !collapsed && (
              <input
                autoFocus
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitRename(ws.id);
                  if (e.key === "Escape") setRenamingId(null);
                }}
                onBlur={() => commitRename(ws.id)}
                className="flex-1 bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-1.5 py-0.5 text-xs outline-none focus:border-violet-500"
              />
            )}
          </div>
        );
      })}

      {showInput ? (
        <div className="flex items-center gap-1 px-2">
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleAdd();
              if (e.key === "Escape") {
                setShowInput(false);
                setNewName("");
              }
            }}
            onBlur={() => {
              if (newName.trim()) handleAdd();
              else setShowInput(false);
            }}
            className="flex-1 bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 text-xs outline-none focus:border-violet-500"
            placeholder="New workspace..."
          />
        </div>
      ) : (
        <button
          onClick={() => setShowInput(true)}
          className="flex items-center gap-2 px-2 py-1.5 rounded-md text-sm text-slate-500 dark:text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
          title={collapsed ? "New Workspace" : undefined}
        >
          <Plus size={16} />
          {!collapsed && <span>New Workspace</span>}
        </button>
      )}
    </div>
  );
}
