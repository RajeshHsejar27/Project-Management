import React, { useState, useEffect, useRef, useMemo } from "react";
import type { NodeProps } from "reactflow";
import type { EntityRow } from "../../../shared/types";
import { NodeResizer, Handle, Position } from "reactflow";
import { GripVertical } from "lucide-react";
import { isDateKey, parseDateValue } from "../../utils/dateAlerts";
import { useAppStore } from "../../store/useAppStore";

interface CardData {
  label: string;
  type: string;
  color?: string;
  rows: EntityRow[];
  width: number | null;
  height: number | null;
  split: number;
  changeRows: (update: (rows: EntityRow[]) => EntityRow[]) => void;
  layout: (width: number | null, height: number | null, split: number) => void;
  checkpoint: () => void;
  onRenameLocal: (name: string) => void;
}
export default function EntityNode(props: NodeProps<CardData>) {
  const nodeId = props.id;
  const data = props.data;

  const cancelRename = useRef(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(data.label);
  // React Flow forwards node data on a later render. Keep the input's
  // synchronous value until that render acknowledges the edit.
  const [draft, setDraft] = useState<EntityRow | null>(null);
  const rows = draft
    ? data.rows.map((row) => (row.id === draft.id ? draft : row))
    : data.rows;
  useEffect(() => {
    if (!draft) return;
    const saved = data.rows.find((row) => row.id === draft.id);
    if (
      !saved ||
      (saved.row_key === draft.row_key && saved.row_value === draft.row_value)
    )
      setDraft(null);
  }, [data.rows, draft]);
  const [split, setSplit] = useState<number>(data.split);
  useEffect(() => setSplit(data.split), [data.split]);
  const [expanded, setExpanded] = useState("");
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setToday(new Date());
    const tomorrow = new Date();
    tomorrow.setHours(24, 0, 0, 0);
    const timer = setTimeout(
      refresh,
      Math.max(1, tomorrow.getTime() - Date.now()),
    );
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [today]);
  const [showRowManager, setShowRowManager] = useState(true);
  const [newRowKey, setNewRowKey] = useState("");
  const [newRowValue, setNewRowValue] = useState("");
  const [newRowSecret, setNewRowSecret] = useState(false);
  const [showSecret, setShowSecret] = useState<Record<string, boolean>>({});
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const dragRowRef = useRef<number | null>(null);
  const creating = useRef(false);
  const rowsScrollRef = useRef<HTMLDivElement>(null);
  const pending = useRef(new Map<string, EntityRow>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flush = React.useCallback(() => {
    clearTimeout(timer.current);
    for (const row of pending.current.values()) {
      void window.entityRowAPI
        .update(row.id, row.row_key, row.row_value, !!row.is_secret)
        .catch((e) => alert(e.message));
    }
    if (pending.current.size) data.checkpoint();
    pending.current.clear();
  }, []);
  useEffect(() => {
    window.addEventListener("beforeunload", flush);
    window.addEventListener("pmg-flush", flush);
    return () => {
      flush();
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("pmg-flush", flush);
    };
  }, [flush]);

  const zSettings = useAppStore((s) => s.settings);
  const maxRows = parseInt(zSettings["max_rows"] || "20", 10) || 20;

  useEffect(() => {
    setName(data.label);
  }, [data.label]);

  useEffect(() => {
    void loadRowVisibility();
  }, [nodeId]);

  async function loadRowVisibility() {
    try {
      const stored = await window.settingsAPI.get(
        `entity_rows_visible_${nodeId}`,
      );
      if (stored !== null) {
        setShowRowManager(stored !== "false");
      }
    } catch (err) {
      console.error("Failed to load row visibility:", err);
    }
  }

  async function toggleRowManager() {
    const next = !showRowManager;
    setShowRowManager(next);
    try {
      await window.settingsAPI.set(
        `entity_rows_visible_${nodeId}`,
        next ? "true" : "false",
      );
    } catch (err) {
      console.error("Failed to save row visibility:", err);
    }
  }

  async function saveRename() {
    if (cancelRename.current) return;
    if (!name || name.trim() === "") {
      setEditing(false);
      setName(data.label);
      return;
    }
    try {
      await window.entityAPI.rename(nodeId, name);
      data.checkpoint();
      data.onRenameLocal?.(name);
      setEditing(false);
    } catch (err) {
      alert("Rename failed. " + String(err));
      setEditing(false);
      setName(data.label);
    }
  }

  async function addRow() {
    if (!newRowKey.trim() && !newRowValue.trim()) return;
    if (creating.current) return;
    creating.current = true;
    try {
      const orderIndex = rows.length;
      const newRow = await window.entityRowAPI.create(
        nodeId,
        newRowKey.trim() || "Key",
        newRowValue,
        orderIndex,
        newRowSecret,
      );
      data.checkpoint();
      data.changeRows((current) => [...current, newRow]);
      requestAnimationFrame(() =>
        rowsScrollRef.current?.scrollTo(0, rowsScrollRef.current.scrollHeight),
      );
      setNewRowKey("");
      setNewRowValue("");
      setNewRowSecret(false);
    } catch (error) {
      alert(String(error));
    } finally {
      creating.current = false;
    }
  }

  function updateRow(
    rowId: string,
    key: string,
    value: string,
    secret: boolean,
  ) {
    const row = rows.find((row) => row.id === rowId);
    if (!row) return;
    const edit = { row_key: key, row_value: value, is_secret: Number(secret) };
    const next = { ...row, ...edit };
    setDraft(next);
    data.changeRows((current) =>
      current.map((item) => (item.id === rowId ? { ...item, ...edit } : item)),
    );
    pending.current.set(rowId, next);
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 250);
  }

  async function deleteRow(rowId: string) {
    flush();
    try {
      await window.entityRowAPI.delete(rowId);
      data.checkpoint();
      data.changeRows((current) => current.filter((row) => row.id !== rowId));
    } catch (e) {
      alert(String(e));
    }
  }

  async function reorderRows(next: EntityRow[]) {
    flush();
    try {
      await window.entityRowAPI.reorder(
        nodeId,
        next.map((row) => row.id),
      );
      data.checkpoint();
      data.changeRows((current) =>
        current
          .map((row) => ({
            ...row,
            order_index: next.findIndex((n) => n.id === row.id),
          }))
          .sort((a, b) => a.order_index - b.order_index),
      );
    } catch (e) {
      alert(String(e));
    }
  }

  /* ─── drag & drop ─── */
  function handleDragStart(index: number) {
    dragRowRef.current = index;
  }

  function handleDragOver(e: React.DragEvent, index: number) {
    e.preventDefault();
    setDragOverIndex(index);
  }

  function handleDrop(e: React.DragEvent, dropIndex: number) {
    e.preventDefault();
    setDragOverIndex(null);
    const fromIndex = dragRowRef.current;
    if (fromIndex === null || fromIndex === dropIndex) return;
    const updated = [...rows];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(dropIndex, 0, moved);
    reorderRows(updated);
  }

  function handleDragEnd() {
    dragRowRef.current = null;
    setDragOverIndex(null);
  }

  const headerColor = data.color || "#64748b";

  const dateAlert = useMemo(() => {
    const now = new Date(today);
    let earliest = Infinity;
    now.setHours(0, 0, 0, 0);
    for (const row of rows) {
      if (!row.is_secret && isDateKey(row.row_key)) {
        const date = parseDateValue(row.row_value);
        if (date) {
          const dateOnly = new Date(date);
          dateOnly.setHours(0, 0, 0, 0);
          const msPerDay = 1000 * 60 * 60 * 24;
          earliest = Math.min(
            earliest,
            Math.round((dateOnly.getTime() - now.getTime()) / msPerDay),
          );
        }
      }
    }
    return earliest <= 30
      ? {
          daysUntil: earliest,
          status:
            earliest < 0 ? "expired" : earliest <= 7 ? "urgent" : "warning",
        }
      : null;
  }, [rows, today]);

  const alertColors: Record<string, string> = {
    expired: "#ef4444",
    urgent: "#f97316",
    warning: "#3b82f6",
  };

  return (
    <div
      onDoubleClick={(e) => {
        if ((e.target as Element).closest(".react-flow__resize-control"))
          data.layout(null, null, split);
      }}
      className="bg-white dark:bg-slate-900 rounded-lg shadow-md border border-slate-200 dark:border-slate-700 flex flex-col w-full h-full min-w-[280px]"
      style={{ cursor: editing ? "text" : "grab" }}
    >
      <NodeResizer
        minWidth={280}
        minHeight={208}
        onResizeEnd={(_, size) => {
          void window.entityAPI.updatePosition(nodeId, size.x, size.y);
          data.layout(size.width, size.height, split);
        }}
        isVisible={props.selected}
        lineStyle={{ border: "1px solid #7c3aed" }}
        handleStyle={{ width: 8, height: 8, background: "#7c3aed" }}
      />

      {/* Connection handles */}
      <Handle
        type="target"
        position={Position.Left}
        className="!w-2 !h-2 !bg-slate-400 dark:!bg-slate-500"
      />
      <Handle
        type="source"
        position={Position.Right}
        className="!w-2 !h-2 !bg-slate-400 dark:!bg-slate-500"
      />

      {/* Header */}
      <div
        className="card-grip shrink-0 rounded-t-lg px-3 py-2 flex items-center gap-2"
        style={{ backgroundColor: headerColor + "20" }}
      >
        <span
          className="w-2.5 h-2.5 rounded-full flex-shrink-0"
          style={{ backgroundColor: headerColor }}
        />
        <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-medium">
          {data.type}
        </div>
        {dateAlert && (
          <div
            className="ml-auto px-1.5 py-0.5 rounded-full text-[9px] font-bold text-white flex-shrink-0"
            style={{
              backgroundColor: alertColors[dateAlert.status] || "#64748b",
            }}
            title={`${dateAlert.status}: ${dateAlert.daysUntil}d`}
          >
            {dateAlert.daysUntil < 0
              ? `${Math.abs(dateAlert.daysUntil)}d`
              : `${dateAlert.daysUntil}d`}
          </div>
        )}
      </div>

      {/* Title */}
      <div className="px-3 py-1">
        {editing ? (
          <input
            value={name}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onBlur={saveRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                cancelRename.current = true;
                setEditing(false);
                setName(data.label);
              }
            }}
            className="w-full font-semibold text-sm text-slate-900 dark:text-slate-100 bg-transparent outline-none border border-violet-300 dark:border-violet-700 rounded px-1"
          />
        ) : (
          <div
            onDoubleClick={() => {
              cancelRename.current = false;
              setEditing(true);
            }}
            className="card-grip truncate font-semibold text-sm text-slate-900 dark:text-slate-100 cursor-pointer select-none hover:text-violet-600 dark:hover:text-violet-400 transition-colors"
          >
            {data.label}
          </div>
        )}
      </div>

      {/* Row Manager Toggle */}
      <div className="nodrag shrink-0 px-3 py-1 flex items-center justify-between">
        <button
          title="Reset card dimensions"
          className="text-xs text-violet-500"
          onClick={() => data.layout(null, null, split)}
        >
          Auto-fit
        </button>
        <button
          onClick={toggleRowManager}
          className="text-xs text-slate-500 dark:text-slate-400 hover:text-violet-600 dark:hover:text-violet-400 transition-colors"
        >
          {showRowManager ? "Hide Rows" : "Show Rows"}
        </button>
      </div>

      {/* Row Manager Panel */}
      {showRowManager && (
        <div
          onBlur={flush}
          className="nodrag nowheel flex-auto flex flex-col min-h-0 px-3 pb-3 border-t border-slate-100 dark:border-slate-800"
        >
          {/* Add new row */}
          <div className="shrink-0 flex items-center gap-1 mt-2 mb-2">
            <input
              type="text"
              value={newRowKey}
              placeholder={zSettings.row_placeholder || "Key"}
              onChange={(e) => setNewRowKey(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addRow();
                }
              }}
              className="flex-1 min-w-0 px-2 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded text-slate-900 dark:text-slate-100 outline-none focus:border-violet-500"
            />
            <input
              type={newRowSecret ? "password" : "text"}
              value={newRowValue}
              placeholder="Value"
              onChange={(e) => setNewRowValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addRow();
                }
              }}
              className="flex-1 min-w-0 px-2 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded text-slate-900 dark:text-slate-100 outline-none focus:border-violet-500"
            />
            <button
              onClick={() => setNewRowSecret(!newRowSecret)}
              title={newRowSecret ? "Secret" : "Public"}
              className={`px-1.5 py-1 text-xs rounded border ${
                newRowSecret
                  ? "bg-amber-100 dark:bg-amber-900/30 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-400"
                  : "bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400"
              }`}
            >
              {newRowSecret ? "🔒" : "🔓"}
            </button>
            <button
              onClick={addRow}
              className="px-2 py-1 text-xs pm-accent-bg hover:brightness-110 text-white rounded transition-colors"
            >
              +
            </button>
          </div>

          {/* Existing rows with drag-to-reorder */}
          <div
            ref={rowsScrollRef}
            style={{
              maxHeight: data.height
                ? undefined
                : "min(55vh, " + Math.max(1, maxRows) * 26 + "px)",
            }}
            className="nowheel flex-auto min-h-0 overflow-y-auto overscroll-contain scrollbar-thin"
          >
            {rows.map((row, index) => (
              <div
                key={row.id}
                onDragOver={(e) => handleDragOver(e, index)}
                onDrop={(e) => handleDrop(e, index)}
                onDragEnd={handleDragEnd}
                className={`flex items-center gap-1 group rounded ${
                  dragOverIndex === index
                    ? "bg-violet-50 dark:bg-violet-900/20 border border-violet-200 dark:border-violet-800"
                    : ""
                }`}
              >
                <div
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", String(index));
                    handleDragStart(index);
                  }}
                  className="cursor-grab active:cursor-grabbing text-slate-300 dark:text-slate-600 px-0.5"
                >
                  <GripVertical size={12} />
                </div>
                <div
                  className="flex-1 min-w-0 grid items-center py-0.5"
                  style={{ gridTemplateColumns: split + "% 9px minmax(0,1fr)" }}
                >
                  <input
                    type="text"
                    value={row.row_key}
                    onChange={(e) =>
                      updateRow(
                        row.id,
                        e.target.value,
                        row.row_value,
                        row.is_secret === 1,
                      )
                    }
                    className="min-w-0 w-full px-1.5 py-0.5 text-[11px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-300 outline-none focus:border-violet-500"
                  />
                  <div
                    role="separator"
                    aria-label="Resize columns"
                    title="Drag to resize columns"
                    className="cursor-col-resize touch-none text-center text-slate-400 text-xs"
                    onPointerDown={(e) =>
                      e.currentTarget.setPointerCapture(e.pointerId)
                    }
                    onPointerMove={(e) => {
                      if (!e.currentTarget.hasPointerCapture(e.pointerId))
                        return;
                      const rect =
                        e.currentTarget.parentElement!.getBoundingClientRect();
                      setSplit(
                        Math.max(
                          22,
                          Math.min(
                            72,
                            Math.round(
                              ((e.clientX - rect.left) * 100) / rect.width,
                            ),
                          ),
                        ),
                      );
                    }}
                    onPointerUp={() =>
                      data.layout(data.width, data.height, split)
                    }
                  >
                    ⋮
                  </div>
                  {expanded === row.id && !row.is_secret ? (
                    <textarea
                      autoFocus
                      rows={4}
                      className="w-full min-w-0 text-xs bg-transparent border rounded p-1"
                      value={row.row_value ?? ""}
                      onChange={(e) =>
                        updateRow(row.id, row.row_key, e.target.value, false)
                      }
                      onBlur={() => setExpanded("")}
                    />
                  ) : (
                    <input
                      title={
                        row.is_secret
                          ? "Masked value"
                          : "Double-click to expand"
                      }
                      onDoubleClick={() =>
                        !row.is_secret && setExpanded(row.id)
                      }
                      type={
                        showSecret[row.id]
                          ? "text"
                          : row.is_secret === 1
                            ? "password"
                            : "text"
                      }
                      value={row.row_value ?? ""}
                      onChange={(e) =>
                        updateRow(
                          row.id,
                          row.row_key,
                          e.target.value,
                          row.is_secret === 1,
                        )
                      }
                      className="min-w-0 w-full px-1.5 py-0.5 text-[11px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-300 outline-none focus:border-violet-500"
                    />
                  )}
                </div>
                <button
                  onClick={() =>
                    setShowSecret((prev) => ({
                      ...prev,
                      [row.id]: !prev[row.id],
                    }))
                  }
                  className={`opacity-0 group-hover:opacity-100 px-1 py-0.5 text-[10px] rounded transition-opacity ${
                    row.is_secret === 1
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-slate-400 dark:text-slate-500"
                  }`}
                >
                  {row.is_secret === 1
                    ? showSecret[row.id]
                      ? "👁"
                      : "🔒"
                    : ""}
                </button>
                <button
                  title="Delete row"
                  onClick={() => deleteRow(row.id)}
                  className="opacity-0 group-hover:opacity-100 px-1 py-0.5 text-[10px] text-red-500 hover:text-red-600 transition-opacity"
                >
                  ×
                </button>
              </div>
            ))}
            {rows.length === 0 && (
              <div className="text-center text-[10px] text-slate-400 py-2">
                No rows yet. Add one above!
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
