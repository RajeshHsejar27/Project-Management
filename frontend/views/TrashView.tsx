import React, { useEffect, useState } from "react";
import { Undo2, Trash2, AlertTriangle } from "lucide-react";
import Sidebar from "../layout/Sidebar";

export default function TrashView() {
  const [trashItems, setTrashItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadTrash();
  }, []);

  async function loadTrash() {
    setLoading(true);
    try {
      const items = await window.trashAPI.list();
      setTrashItems(items || []);
    } catch (err) {
      console.error("Failed to load trash:", err);
    } finally {
      setLoading(false);
    }
  }

  async function handleRestore(itemId: string) {
    if (!window.confirm("Restore this item?")) return;
    try {
      await window.trashAPI.restore(itemId);
      setTrashItems((prev) => prev.filter((item) => item.id !== itemId));
    } catch (err) {
      console.error("Failed to restore:", err);
      alert("Failed to restore item.");
    }
  }

  async function handleDeleteForever(itemId: string) {
    if (!window.confirm("Delete this item permanently? This cannot be undone.")) return;
    try {
      await window.trashAPI.delete(itemId);
      setTrashItems((prev) => prev.filter((item) => item.id !== itemId));
    } catch (err) {
      console.error("Failed to delete:", err);
    }
  }

  async function handleEmptyTrash() {
    if (!window.confirm("Empty trash? All items will be permanently deleted.")) return;
    try {
      await window.trashAPI.empty();
      setTrashItems([]);
    } catch (err) {
      console.error("Failed to empty trash:", err);
    }
  }

  function getItemName(item: any): string {
    try {
      const data = JSON.parse(item.item_data);
      return data.entity?.name || "Unknown Item";
    } catch {
      return "Unknown Item";
    }
  }

  function getItemType(item: any): string {
    try {
      const data = JSON.parse(item.item_data);
      return data.entity?.type || item.item_type;
    } catch {
      return item.item_type;
    }
  }

  function getItemColor(item: any): string {
    try {
      const data = JSON.parse(item.item_data);
      return data.entity?.color || "#64748b";
    } catch {
      return "#64748b";
    }
  }

  return (
    <div className="flex w-full h-full">
      <Sidebar />
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Trash</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Deleted items stay here for 30 days before auto-purging.
            </p>
          </div>
          {trashItems.length > 0 && (
            <button
              onClick={handleEmptyTrash}
              className="flex items-center gap-2 px-4 py-2 text-sm bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/30 rounded-lg transition-colors"
            >
              <AlertTriangle size={16} />
              Empty Trash
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="text-center text-slate-400 py-20">Loading...</div>
          ) : trashItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-400">
              <Trash2 size={48} className="mb-4 opacity-50" />
              <p className="text-lg">Trash is empty</p>
              <p className="text-sm mt-1">Deleted items will appear here for 30 days.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {trashItems.map((item) => (
                <div
                  key={item.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm"
                >
                  <div className="flex items-center gap-2 mb-2">
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: getItemColor(item) }}
                    />
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {getItemName(item)}
                    </div>
                  </div>
                  <div className="text-[10px] uppercase text-slate-400 mb-1">
                    {getItemType(item)}
                  </div>
                  <div className="text-xs text-slate-400">
                    Deleted {new Date(item.deleted_at).toLocaleDateString()}
                  </div>
                  <div className="flex items-center gap-2 mt-3">
                    <button
                      onClick={() => handleRestore(item.id)}
                      className="flex items-center gap-1 px-3 py-1.5 text-xs pm-accent-bg-light text-[var(--pm-accent)] rounded hover:brightness-95 transition-colors"
                    >
                      <Undo2 size={12} /> Restore
                    </button>
                    <button
                      onClick={() => handleDeleteForever(item.id)}
                      className="flex items-center gap-1 px-3 py-1.5 text-xs bg-red-50 dark:bg-red-900/20 text-red-600 rounded hover:bg-red-100 transition-colors"
                    >
                      <Trash2 size={12} /> Delete Forever
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
