import React from "react";
import { Plus, X } from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { useNavigate } from "react-router-dom";

export default function WorkspaceTabs() {
  const workspaces = useAppStore((s) => s.workspaces);
  const openWorkspaceIds = useAppStore((s) => s.openWorkspaceIds);
  const activeWorkspaceId = useAppStore((s) => s.activeWorkspaceId);
  const setActiveWorkspace = useAppStore((s) => s.setActiveWorkspace);
  const closeWorkspace = useAppStore((s) => s.closeWorkspace);
  const openWorkspace = useAppStore((s) => s.openWorkspace);
  const addWorkspace = useAppStore((s) => s.addWorkspace);
  const navigate = useNavigate();

  // Only show tabs for open workspaces
  const openWorkspaces = workspaces.filter((ws) => openWorkspaceIds.includes(ws.id));

  const handleAdd = async () => {
    const name = window.prompt("Workspace name:");
    if (!name || !name.trim()) return;
    const ws = await window.workspaceAPI.create(name.trim());
    addWorkspace(ws);
    setActiveWorkspace(ws.id);
  };

  const handleClose = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    closeWorkspace(id);
  };

  const handleTabClick = (id: string) => {
    setActiveWorkspace(id);
    openWorkspace(id);
  };

  // If no tabs are open but workspaces exist, auto-open the active one
  React.useEffect(() => {
    if (openWorkspaces.length === 0 && workspaces.length > 0 && activeWorkspaceId) {
      openWorkspace(activeWorkspaceId);
    }
  }, [openWorkspaces.length, workspaces.length, activeWorkspaceId]);

  return (
    <div className="flex items-center h-9 px-2 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 gap-1">
      {openWorkspaces.map((ws) => {
        const isActive = ws.id === activeWorkspaceId;
        return (
          <div
            key={ws.id}
            onClick={() => handleTabClick(ws.id)}
            className={`group flex items-center gap-2 px-3 py-1 rounded-t-md text-xs cursor-pointer border-t border-l border-r transition-all ${
              isActive
                ? "bg-slate-50 dark:bg-slate-950 text-[var(--pm-accent)] dark:text-[var(--pm-accent)] border-slate-200 dark:border-slate-700"
                : "bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-transparent hover:bg-slate-300 dark:hover:bg-slate-700"
            }`}
          >
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: ws.color || "#7c3aed" }}
            />
            <span className="max-w-[120px] truncate">{ws.name}</span>
            <button
              onClick={(e) => handleClose(e, ws.id)}
              className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-slate-300 dark:hover:bg-slate-700 transition-opacity"
              title="Close tab"
            >
              <X size={10} />
            </button>
          </div>
        );
      })}
      <button
        onClick={handleAdd}
        className="flex items-center justify-center w-6 h-6 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 transition-colors"
        title="New Workspace"
      >
        <Plus size={14} />
      </button>
    </div>
  );
}
