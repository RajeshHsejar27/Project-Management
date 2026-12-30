import React, { useEffect, useCallback, useMemo, useState, useRef } from "react";
import ReactFlow, {
  Background,
  Controls,
  Node,
  Edge,
  OnConnect,
  applyNodeChanges,
  applyEdgeChanges,
  SelectionMode,
  MiniMap,
  ReactFlowInstance,
  useReactFlow,
} from "reactflow";
import { X } from "lucide-react";
import "reactflow/dist/style.css";
import EntityNode from "./nodes/EntityNode";
import ContextMenu from "./components/ContextMenu";
import { Entity } from "../../shared/types";
import { useAppStore } from "../store/useAppStore";
import {
  buildClipboardSnapshot,
  pasteClipboardToWorkspace,
} from "../utils/cloneEntities";

/* ─── EdgeUpdater: lives inside ReactFlow to use useReactFlow hook ─── */
function EdgeUpdater({ edgeType, animated }: { edgeType: string; animated: boolean }) {
  const { setEdges, getEdges } = useReactFlow();
  const didRun = useRef(false);

  useEffect(() => {
    /* Only run once on mount to avoid cascading re-renders that break input focus */
    if (didRun.current) return;
    didRun.current = true;
    const currentEdges = getEdges();
    if (!currentEdges.length) return;
    const updated = currentEdges.map((e: any) => ({
      ...e,
      type: edgeType,
      animated,
    }));
    setEdges(updated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
const SNAP_GRID_DEFAULT = 20;
const snap = (n: number, grid: number) => Math.round(n / grid) * grid;

const debounceMap = new Map<string, ReturnType<typeof setTimeout>>();
function debouncedPositionUpdate(id: string, x: number, y: number) {
  const key = `pos-${id}`;
  const existing = debounceMap.get(key);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    window.entityAPI.updatePosition(id, x, y).catch(console.error);
    debounceMap.delete(key);
  }, 300);
  debounceMap.set(key, timer);
}

const edgeTypeMap: Record<string, string> = {
  smooth: "default",
  step: "smoothstep",
  straight: "straight",
};

export default function GraphEditor() {
  const activeWorkspaceId = useAppStore((s) => s.activeWorkspaceId);
  const settings = useAppStore((s) => s.settings);
  const workspaces = useAppStore((s) => s.workspaces);
  const clipboard = useAppStore((s) => s.clipboard);
  const setClipboard = useAppStore((s) => s.setClipboard);

  // Resolve all settings with defaults
  const snapToGrid = settings["snap_to_grid"] === "true";
  const gridSize = parseInt(settings["grid_size"] || `${SNAP_GRID_DEFAULT}`, 10) || SNAP_GRID_DEFAULT;
  const connectionStyle = settings["connection_style"] || "smooth";
  const edgeType = edgeTypeMap[connectionStyle] || "default";
  const showMinimap = settings["show_minimap"] !== "false";
  const smoothAnimations = settings["smooth_animations"] !== "false";

  const isRestoringRef = useRef(false);
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [contextMenu, setContextMenu] = useState<any>(null);
  const [selectedNodes, setSelectedNodes] = useState<Node[]>([]);
  const [selectedEdges, setSelectedEdges] = useState<Edge[]>([]);
  const [edgeLabelEdit, setEdgeLabelEdit] = useState<{ id: string; label: string } | null>(null);
  const [showAddMenu, setShowAddMenu] = useState<{ x: number; y: number } | null>(null);
  const [showPasteMenu, setShowPasteMenu] = useState<{ x: number; y: number } | null>(null);

  const pasteOffsetRef = useRef({ x: 40, y: 40 });
  const reactFlowRef = useRef<ReactFlowInstance | null>(null);

  const historyRef = useRef<{ nodes: any[]; edges: any[] }[]>([]);
  const historyIndexRef = useRef(-1);

  async function persistHistory() {
    if (!activeWorkspaceId) return;
    try {
      const payload = JSON.stringify({
        history: historyRef.current,
        index: historyIndexRef.current,
      });
      await window.settingsAPI.set(`history_${activeWorkspaceId}`, payload);
    } catch (err) {
      console.error("Failed to persist history:", err);
    }
  }

  function saveHistory(nodesSnapshot: Node[], edgesSnapshot: Edge[]) {
    if (isRestoringRef.current) return;
    const safeNodes = nodesSnapshot.map((n) => ({
      id: n.id,
      type: n.type,
      position: { ...n.position },
      data: { label: n.data.label, type: n.data.type, color: n.data.color },
    }));
    const safeEdges = edgesSnapshot.map((e) => ({ ...e, label: e.label }));
    historyRef.current = historyRef.current.slice(0, historyIndexRef.current + 1);
    historyRef.current.push({ nodes: safeNodes, edges: safeEdges });
    historyIndexRef.current++;
    if (historyRef.current.length > 50) {
      historyRef.current = historyRef.current.slice(-50);
      historyIndexRef.current = historyRef.current.length - 1;
    }
    persistHistory();
  }

  const createNode = useCallback(
    (entity: Entity, entityRows: any[] = []): Node => ({
      id: entity.id,
      type: "entity",
      position: {
        x: snapToGrid ? snap(entity.position_x ?? 200, gridSize) : entity.position_x ?? 200,
        y: snapToGrid ? snap(entity.position_y ?? 200, gridSize) : entity.position_y ?? 200,
      },
      data: {
        label: entity.name,
        type: entity.type,
        color: entity.color,
        rows: entityRows,
        onRenameLocal: async (newName: string) => {
          await window.entityAPI.rename(entity.id, newName);
          setNodes((prev) => prev.map((n) => (n.id === entity.id ? { ...n, data: { ...n.data, label: newName } } : n)));
        },
        setColor: async (color: string) => {
          await window.entityAPI.updateColor(entity.id, color);
          setNodes((prev) => prev.map((n) => (n.id === entity.id ? { ...n, data: { ...n.data, color } } : n)));
        },
        delete: async () => {
          await window.entityAPI.delete(entity.id);
          setNodes((prev) => prev.filter((n) => n.id !== entity.id));
          setEdges((prev) => prev.filter((e) => e.source !== entity.id && e.target !== entity.id));
        },
      },
    }),
    [snapToGrid, gridSize]
  );

  /* ─── load graph when workspace changes ─── */
  useEffect(() => {
    async function load() {
      if (!activeWorkspaceId) return;
      const entities = await window.entityAPI.list(activeWorkspaceId);
      const relationships = await window.relationshipAPI.list();
      
      const allRows = await window.entityRowAPI.listByWorkspace(activeWorkspaceId);
      const rowsByEntity: Record<string, any[]> = {};
      for (const row of allRows as any[]) {
        if (!rowsByEntity[row.entity_id]) rowsByEntity[row.entity_id] = [];
        rowsByEntity[row.entity_id].push(row);
      }
      
      const newNodes = (entities as any[]).map((e) => createNode(e as Entity, rowsByEntity[e.id] || []));
      const entityIds = new Set((entities as any[]).map((e) => e.id));
      const newEdges = (relationships as any[])
        .filter((rel) => entityIds.has(rel.source_id) && entityIds.has(rel.target_id))
        .map((rel) => ({
          id: rel.id,
          source: rel.source_id,
          target: rel.target_id,
          label: rel.type,
          type: edgeType,
          style: { strokeWidth: 2, stroke: "#64748b" },
          labelStyle: { fontSize: 12, fill: "#555", fontWeight: 500 },
          animated: smoothAnimations,
        }));
      setNodes(newNodes);
      setEdges(newEdges);
      saveHistory(newNodes, newEdges);

      const savedViewport = await window.settingsAPI.get(`viewport_${activeWorkspaceId}`);
      if (savedViewport && reactFlowRef.current) {
        try {
          const vp = JSON.parse(savedViewport);
          reactFlowRef.current.setViewport(vp);
        } catch {
          /* ignore */
        }
      }

      const savedHistory = await window.settingsAPI.get(`history_${activeWorkspaceId}`);
      if (savedHistory) {
        try {
          const parsed = JSON.parse(savedHistory);
          if (parsed.history && typeof parsed.index === "number") {
            historyRef.current = parsed.history;
            historyIndexRef.current = parsed.index;
          }
        } catch {
          /* ignore */
        }
      }
    }
    /* Only reload graph when workspace changes, not when display settings change */
    load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkspaceId, createNode]);

  /* ─── auto-save viewport every 2s ─── */
  useEffect(() => {
    if (!activeWorkspaceId) return;
    const interval = setInterval(() => {
      if (reactFlowRef.current) {
        const vp = reactFlowRef.current.getViewport();
        window.settingsAPI.set(`viewport_${activeWorkspaceId}`, JSON.stringify(vp)).catch(console.error);
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [activeWorkspaceId]);

  /* ─── keyboard shortcuts ─── */
  function isTypingInInput(event: KeyboardEvent): boolean {
    const target = event.target as HTMLElement;
    if (!target) return false;
    const tag = target.tagName;
    const isInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    const isContentEditable = target.isContentEditable;
    return isInput || isContentEditable;
  }

  useEffect(() => {
    function handleSelectAll(event: KeyboardEvent) {
      if (isTypingInInput(event)) return;
      const ctrl = event.ctrlKey || event.metaKey;
      if (!ctrl || event.key !== "a") return;
      event.preventDefault();
      setNodes((prev) => prev.map((n) => ({ ...n, selected: true })));
    }
    window.addEventListener("keydown", handleSelectAll);
    return () => window.removeEventListener("keydown", handleSelectAll);
  }, []);

  /* ─── node/edge changes ─── */
  const onNodesChange = useCallback(
    (changes: any) => {
      setNodes((prev) => {
        const updated = applyNodeChanges(changes, prev);
        for (const change of changes) {
          if (change.type === "position" && change.position) {
            const finalX = snapToGrid ? snap(change.position.x, gridSize) : change.position.x;
            const finalY = snapToGrid ? snap(change.position.y, gridSize) : change.position.y;
            debouncedPositionUpdate(change.id, finalX, finalY);
          }
        }
        saveHistory(updated, edges);
        return updated;
      });
    },
    [edges, snapToGrid, gridSize]
  );

  const onEdgesChange = useCallback(
    (changes: any) => {
      setEdges((prev) => {
        const updated = applyEdgeChanges(changes, prev);
        saveHistory(nodes, updated);
        return updated;
      });
    },
    [nodes]
  );

  const onSelectionChange = useCallback(
    ({ nodes, edges }: { nodes: Node[]; edges: Edge[] }) => {
      setSelectedNodes(nodes);
      setSelectedEdges(edges);
    },
    []
  );

  /* ─── copy / cut / paste ─── */
  const doPaste = useCallback(
    async (targetWorkspaceId: string, offset?: { x: number; y: number }) => {
      const clip = useAppStore.getState().clipboard;
      if (!clip || clip.nodes.length === 0) return null;
      if (!targetWorkspaceId) return null;

      try {
        const result = await pasteClipboardToWorkspace({
          snapshot: clip,
          targetWorkspaceId,
          edgeType,
          smoothAnimations,
          buildNode: (entity, rows) => createNode(entity, rows),
          offset: offset || pasteOffsetRef.current,
        });

        pasteOffsetRef.current = { x: result.offset.x + 40, y: result.offset.y + 40 };

        const finalNodes = [...nodes, ...result.nodes];
        const finalEdges = [...edges, ...result.edges];
        setNodes(finalNodes.map((n) => ({ ...n, selected: result.pastedNodeIds.includes(n.id) })));
        setEdges(finalEdges);
        saveHistory(finalNodes, finalEdges);
        return result;
      } catch (err) {
        console.error("Paste failed:", err);
        alert("Failed to paste: " + String(err));
        return null;
      }
    },
    [nodes, edges, edgeType, smoothAnimations, createNode, saveHistory]
  );

  useEffect(() => {
    async function handleClipboard(event: KeyboardEvent) {
      if (isTypingInInput(event)) return;
      const ctrl = event.ctrlKey || event.metaKey;
      if (!ctrl) return;

      // Copy: Ctrl+C
      if (event.key === "c") {
        event.preventDefault();
        if (selectedNodes.length === 0) return;
        const snapshot = buildClipboardSnapshot(selectedNodes, edges, activeWorkspaceId);
        setClipboard(snapshot);
        console.log(`${selectedNodes.length} item(s) copied`);
      }

      // Cut: Ctrl+X
      if (event.key === "x") {
        event.preventDefault();
        if (selectedNodes.length === 0) return;
        const snapshot = buildClipboardSnapshot(selectedNodes, edges, activeWorkspaceId);
        setClipboard(snapshot);
        // Delete the originals
        const selectedNodeIds = new Set(selectedNodes.map((n) => n.id));
        for (const node of selectedNodes) await window.entityAPI.delete(node.id);
        for (const edge of selectedEdges) await window.relationshipAPI.delete(edge.id);
        const newNodes = nodes.filter((n) => !selectedNodeIds.has(n.id));
        const newEdges = edges.filter(
          (e) => !selectedNodeIds.has(e.source) && !selectedNodeIds.has(e.target) && !selectedEdges.some((se) => se.id === e.id)
        );
        setNodes(newNodes);
        setEdges(newEdges);
        saveHistory(newNodes, newEdges);
      }

      // Paste: Ctrl+V
      if (event.key === "v") {
        event.preventDefault();
        const snap = useAppStore.getState().clipboard;
        if (!snap || snap.nodes.length === 0) return;
        if (!activeWorkspaceId) return;
        await doPaste(activeWorkspaceId);
      }
    }
    window.addEventListener("keydown", handleClipboard);
    return () => window.removeEventListener("keydown", handleClipboard);
  }, [selectedNodes, selectedEdges, nodes, edges, activeWorkspaceId, setClipboard, doPaste, saveHistory]);
  useEffect(() => {
    async function handleDelete(event: KeyboardEvent) {
      if (isTypingInInput(event)) return;
      if (event.key !== "Delete") return;
      for (const node of selectedNodes) await window.entityAPI.delete(node.id);
      for (const edge of selectedEdges) await window.relationshipAPI.delete(edge.id);
      const newNodes = nodes.filter((n) => !selectedNodes.some((s) => s.id === n.id));
      const newEdges = edges.filter((e) => !selectedEdges.some((s) => s.id === e.id));
      setNodes(newNodes);
      setEdges(newEdges);
      saveHistory(newNodes, newEdges);
    }
    window.addEventListener("keydown", handleDelete);
    return () => window.removeEventListener("keydown", handleDelete);
  }, [selectedNodes, selectedEdges, nodes, edges]);

  /* ─── create entity ─── */
  async function createNewEntity(type: string = "custom") {
    let wsId = activeWorkspaceId;
    if (!wsId) {
      const wsList = await window.workspaceAPI.list();
      if (wsList.length > 0) {
        wsId = wsList[0].id;
        useAppStore.getState().setActiveWorkspace(wsId);
      } else {
        const newWs = await window.workspaceAPI.create("Default Workspace", "#7c3aed");
        wsId = newWs.id;
        useAppStore.getState().setActiveWorkspace(wsId);
        useAppStore.getState().addWorkspace(newWs);
      }
    }
    if (!wsId) {
      alert("Error: No workspace available.");
      return;
    }
    try {
      const entity = await window.entityAPI.create(wsId, "New Entity", type);
      const newNode = createNode(entity);
      const newNodes = [...nodes, newNode];
      setNodes(newNodes);
      saveHistory(newNodes, edges);
    } catch (err) {
      console.error("Failed to create entity:", err);
      alert("Failed to create entity.");
    }
  }

  /* ─── connect edge ─── */
  const onConnect: OnConnect = async (connection) => {
    if (!connection.source || !connection.target) return;
    const rel = await window.relationshipAPI.create(connection.source, connection.target, "related");
    const newEdge: Edge = {
      id: rel.id,
      source: rel.source_id,
      target: rel.target_id,
      label: rel.type,
      type: edgeType,
      style: { strokeWidth: 2, stroke: "#64748b" },
      labelStyle: { fontSize: 12, fill: "#334155", fontWeight: 500 },
      animated: smoothAnimations,
    };
    const updatedEdges = [...edges, newEdge];
    setEdges(updatedEdges);
    saveHistory(
      nodes.map((n) => ({ ...n, data: { label: n.data.label, type: n.data.type, color: n.data.color } })),
      updatedEdges.map((e) => ({ ...e }))
    );
  };

  /* ─── undo/redo ─── */
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      const ctrl = event.ctrlKey || event.metaKey;
      if (!ctrl) return;

      if (event.key === "z" && !event.shiftKey) {
        event.preventDefault();
        if (historyIndexRef.current <= 0) return;
        historyIndexRef.current--;
        const snapshot = historyRef.current[historyIndexRef.current];
        isRestoringRef.current = true;
        const rebuiltNodes = snapshot.nodes.map((snapNode: any) =>
          createNode({
            id: snapNode.id,
            name: snapNode.data.label,
            type: snapNode.data.type,
            color: snapNode.data.color,
            position_x: snapNode.position.x,
            position_y: snapNode.position.y,
          } as Entity)
        );
        setNodes(rebuiltNodes);
        setEdges(snapshot.edges);
        setTimeout(() => (isRestoringRef.current = false), 0);
      }

      if (event.key === "y" || (event.key === "z" && event.shiftKey)) {
        event.preventDefault();
        if (historyIndexRef.current >= historyRef.current.length - 1) return;
        historyIndexRef.current++;
        const snapshot = historyRef.current[historyIndexRef.current];
        isRestoringRef.current = true;
        const rebuiltNodes = snapshot.nodes.map((snapNode: any) =>
          createNode({
            id: snapNode.id,
            name: snapNode.data.label,
            type: snapNode.data.type,
            color: snapNode.data.color,
            position_x: snapNode.position.x,
            position_y: snapNode.position.y,
          } as Entity)
        );
        setNodes(rebuiltNodes);
        setEdges(snapshot.edges);
        setTimeout(() => (isRestoringRef.current = false), 0);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [createNode]);

  /* ─── context menu ─── */
  const onNodeContextMenu = (event: any, node: Node) => {
    event.preventDefault();
    setContextMenu({ x: event.clientX, y: event.clientY, nodeId: node.id });
  };

  const onPaneContextMenu = (event: any) => {
    event.preventDefault();
    setShowAddMenu({ x: event.clientX, y: event.clientY });
  };

  const nodeTypes = useMemo(() => ({ entity: EntityNode }), []);

  const handlePasteIntoWorkspace = async (targetWorkspaceId: string) => {
    setShowPasteMenu(null);
    const snap = useAppStore.getState().clipboard;
    if (!snap || snap.nodes.length === 0) return;
    if (targetWorkspaceId === activeWorkspaceId) {
      // Same workspace: reuse the hot-path logic (updates the local graph).
      await doPaste(targetWorkspaceId);
      return;
    }
    // Different workspace: create the clones in the DB, then switch to that
    // workspace. Its graph reloads from the DB, so the clones just appear.
    try {
      await pasteClipboardToWorkspace({
        snapshot: snap,
        targetWorkspaceId,
        edgeType,
        smoothAnimations,
        buildNode: (entity) => createNode(entity),
      });
      const store = useAppStore.getState();
      store.openWorkspace(targetWorkspaceId);
      store.setActiveWorkspace(targetWorkspaceId);
    } catch (err) {
      console.error("Paste into workspace failed:", err);
      alert("Failed to paste: " + String(err));
    }
  };

  return (
    <div className="w-full h-full relative bg-slate-50 dark:bg-slate-950">
      {/* Toolbar */}
      <div className="absolute top-3 left-3 z-10 flex items-center gap-2">
        <button
          onClick={() => createNewEntity("custom")}
          className="px-3 py-1.5 pm-accent-bg hover:brightness-110 text-white text-xs font-medium rounded-md shadow-sm transition-colors"
        >
          + Entity
        </button>
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200 dark:border-slate-700 px-1 py-1">
          {["project", "variable", "database", "server", "api", "subscription"].map((t) => (
            <button
              key={t}
              onClick={() => createNewEntity(t)}
              className="px-2 py-0.5 text-[10px] uppercase font-medium rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-400 transition-colors"
              title={`New ${t}`}
            >
              {t[0]}
            </button>
          ))}
        </div>
        {clipboard && clipboard.nodes.length > 0 && (
          <div className="relative">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setShowPasteMenu((prev) => (prev ? null : { x: 0, y: 0 }));
              }}
              className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-md shadow-sm transition-colors hover:bg-slate-100 dark:hover:bg-slate-700"
              title="Paste copied entities into any workspace"
            >
              Paste into…
            </button>
            {showPasteMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowPasteMenu(null)} />
                <div className="absolute top-full left-0 mt-2 z-50 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg p-1 min-w-[190px]">
                  <div className="px-2 py-1 text-[10px] uppercase text-slate-400 tracking-wider">
                    {clipboard.nodes.length} item(s) · paste into
                  </div>
                  {workspaces.map((ws) => (
                    <button
                      key={ws.id}
                      onClick={() => handlePasteIntoWorkspace(ws.id)}
                      className="w-full text-left px-2 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded transition-colors flex items-center gap-2"
                    >
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: ws.color || "#7c3aed" }} />
                      <span className="truncate">{ws.name}</span>
                      {ws.id === activeWorkspaceId && (
                        <span className="ml-auto text-[9px] uppercase text-slate-400">current</span>
                      )}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeContextMenu={onNodeContextMenu}
        onPaneContextMenu={onPaneContextMenu}
        onSelectionChange={onSelectionChange}
        onEdgeDoubleClick={(_event, edge) => {
          const labelText = typeof edge.label === "string" ? edge.label : "";
          setEdgeLabelEdit({ id: edge.id, label: labelText });
        }}
        onInit={(instance) => {
          reactFlowRef.current = instance;
        }}
        selectionOnDrag={false}
        selectionMode={SelectionMode.Partial}
        multiSelectionKeyCode={["Shift", "Control", "Meta"]}
        panOnDrag={true}
        panOnScroll={false}
        zoomOnScroll={true}
        zoomOnPinch={true}
        zoomOnDoubleClick={false}
        minZoom={0.2}
        maxZoom={2}
        fitView
        snapGrid={snapToGrid ? [gridSize, gridSize] : undefined}
      >
        {showMinimap && (
          <MiniMap
            pannable
            zoomable
            position="bottom-right"
            nodeColor={(node) => node.data?.color || "#ffffff"}
            maskColor="rgba(0,0,0,0.1)"
            className="bg-slate-200 dark:bg-slate-800 rounded-lg border border-slate-300 dark:border-slate-700"
          />
        )}
        <EdgeUpdater edgeType={edgeType} animated={smoothAnimations} />
        <Background className="bg-slate-50 dark:bg-slate-950" />
        <Controls className="bg-slate-200 dark:bg-slate-800 border-slate-300 dark:border-slate-700" />
      </ReactFlow>

      {/* Node Context Menu */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          onCopy={(e: any) => {
            e.stopPropagation();
            const node = nodes.find((n) => n.id === contextMenu.nodeId);
            if (node) {
              const snapshot = buildClipboardSnapshot([node], edges, activeWorkspaceId);
              setClipboard(snapshot);
            }
            setContextMenu(null);
          }}
          onDelete={(e: any) => {
            e.stopPropagation();
            const node = nodes.find((n) => n.id === contextMenu.nodeId);
            node?.data.delete();
            setContextMenu(null);
          }}
          onColor={(color: string, e: any) => {
            e.stopPropagation();
            const node = nodes.find((n) => n.id === contextMenu.nodeId);
            node?.data.setColor(color);
            setContextMenu(null);
          }}
        />
      )}

      {/* Pane Context Menu */}
      {showAddMenu && (
        <>
          {/* Click-outside overlay */}
          <div
            className="fixed inset-0 z-40"
            onClick={() => setShowAddMenu(null)}
          />
          <div
            className="absolute z-50 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl p-2 min-w-[140px]"
            style={{ top: showAddMenu.y, left: showAddMenu.x }}
          >
            <div className="flex items-center justify-between px-2 py-1 mb-1">
              <span className="text-[10px] uppercase text-slate-400">Add Entity</span>
              <button
                onClick={() => setShowAddMenu(null)}
                className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
                title="Cancel"
              >
                <X size={12} />
              </button>
            </div>
            {["project", "variable", "database", "server", "api", "subscription", "account", "hosting", "custom"].map((t) => (
              <button
                key={t}
                onClick={() => {
                  createNewEntity(t);
                  setShowAddMenu(null);
                }}
                className="w-full text-left px-2 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded transition-colors capitalize"
              >
                {t}
              </button>
            ))}
          </div>
        </>
      )}

      {/* Edge Label Editor */}
      {edgeLabelEdit && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg p-3 z-50 shadow-xl">
          <input
            type="text"
            autoFocus
            value={edgeLabelEdit.label}
            onChange={(e) => setEdgeLabelEdit((prev) => (prev ? { ...prev, label: e.target.value } : null))}
            onBlur={() => {
              if (edgeLabelEdit) {
                window.relationshipAPI.rename(edgeLabelEdit.id, edgeLabelEdit.label);
                setEdges((prev) => prev.map((e) => (e.id === edgeLabelEdit.id ? { ...e, label: edgeLabelEdit.label } : e)));
                setEdgeLabelEdit(null);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                if (edgeLabelEdit) {
                  window.relationshipAPI.rename(edgeLabelEdit.id, edgeLabelEdit.label);
                  setEdges((prev) => prev.map((ed) => (ed.id === edgeLabelEdit.id ? { ...ed, label: edgeLabelEdit.label } : ed)));
                  setEdgeLabelEdit(null);
                }
              } else if (e.key === "Escape") {
                setEdgeLabelEdit(null);
              }
            }}
            className="w-48 px-2 py-1 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded text-slate-900 dark:text-slate-100 outline-none focus:border-violet-500"
          />
        </div>
      )}
    </div>
  );
}
