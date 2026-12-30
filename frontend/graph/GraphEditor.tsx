import React, {
  useEffect,
  useCallback,
  useMemo,
  useState,
  useRef,
} from "react";
import ReactFlow, {
  Background,
  Controls,
  Node,
  NodeChange,
  EdgeChange,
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
import { Entity, EntityRow } from "../../shared/types";
import { useAppStore } from "../store/useAppStore";
import {
  buildClipboardSnapshot,
  pasteClipboardToWorkspace,
} from "../utils/cloneEntities";

/* ─── EdgeUpdater: lives inside ReactFlow to use useReactFlow hook ─── */
function EdgeUpdater({
  edgeType,
  animated,
}: {
  edgeType: string;
  animated: boolean;
}) {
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
import { useWorkspaceHistory } from "./useWorkspaceHistory";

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
  const gridSize =
    parseInt(settings["grid_size"] || `${SNAP_GRID_DEFAULT}`, 10) ||
    SNAP_GRID_DEFAULT;
  const connectionStyle = settings["connection_style"] || "smooth";
  const edgeType = edgeTypeMap[connectionStyle] || "default";
  const showMinimap = settings["show_minimap"] !== "false";
  const smoothAnimations = settings["smooth_animations"] !== "false";

  const { checkpoint, revision } = useWorkspaceHistory(activeWorkspaceId);
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [contextMenu, setContextMenu] = useState<any>(null);
  const [selectedNodes, setSelectedNodes] = useState<Node[]>([]);
  const [selectedEdges, setSelectedEdges] = useState<Edge[]>([]);
  const [edgeLabelEdit, setEdgeLabelEdit] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [showAddMenu, setShowAddMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [showPasteMenu, setShowPasteMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);

  const pasteOffsetRef = useRef({ x: 40, y: 40 });
  const reactFlowRef = useRef<ReactFlowInstance | null>(null);

  const createNode = useCallback(
    (entity: Entity, entityRows: EntityRow[] = []): Node => ({
      id: entity.id,
      type: "entity",
      dragHandle: ".card-grip",
      style: { width: entity.width ?? 340, height: entity.height ?? "auto" },
      position: { x: entity.position_x ?? 200, y: entity.position_y ?? 200 },
      data: {
        checkpoint,
        split: entity.split ?? 40,
        width: entity.width ?? null,
        height: entity.height ?? null,
        changeRows: (update: (current: EntityRow[]) => EntityRow[]) =>
          setNodes((prev) =>
            prev.map((n) =>
              n.id === entity.id
                ? { ...n, data: { ...n.data, rows: update(n.data.rows) } }
                : n,
            ),
          ),
        layout: (
          width: number | null,
          height: number | null,
          split: number,
        ) => {
          setNodes((prev) =>
            prev.map((n) =>
              n.id === entity.id
                ? {
                    ...n,
                    style: { width: width ?? 340, height: height ?? "auto" },
                    data: { ...n.data, width, height, split },
                  }
                : n,
            ),
          );
          void window.entityAPI
            .layout(entity.id, width, height, split)
            .then(checkpoint)
            .catch((e) => alert(e.message));
        },
        label: entity.name,
        type: entity.type,
        color: entity.color,
        rows: entityRows,
        onRenameLocal: async (newName: string) => {
          setNodes((prev) =>
            prev.map((n) =>
              n.id === entity.id
                ? { ...n, data: { ...n.data, label: newName } }
                : n,
            ),
          );
        },
        setColor: async (color: string) => {
          await window.entityAPI.updateColor(entity.id, color);
          checkpoint();
          setNodes((prev) =>
            prev.map((n) =>
              n.id === entity.id ? { ...n, data: { ...n.data, color } } : n,
            ),
          );
        },
        delete: async () => {
          window.dispatchEvent(new Event("pmg-flush"));
          await window.entityAPI.delete(entity.id);
          checkpoint();
          setNodes((prev) => prev.filter((n) => n.id !== entity.id));
          setEdges((prev) =>
            prev.filter(
              (e) => e.source !== entity.id && e.target !== entity.id,
            ),
          );
        },
      },
    }),
    [checkpoint],
  );

  /* ─── load graph when workspace changes ─── */
  useEffect(() => {
    let canceled = false;
    async function load() {
      if (!activeWorkspaceId) return;
      const entities = await window.entityAPI.list(activeWorkspaceId);
      const relationships = await window.relationshipAPI.list();

      const allRows =
        await window.entityRowAPI.listByWorkspace(activeWorkspaceId);
      const rowsByEntity: Record<string, EntityRow[]> = {};
      for (const row of allRows) {
        if (!rowsByEntity[row.entity_id]) rowsByEntity[row.entity_id] = [];
        rowsByEntity[row.entity_id].push(row);
      }

      const newNodes = entities.map((e) =>
        createNode(e, rowsByEntity[e.id] || []),
      );
      const entityIds = new Set(entities.map((e) => e.id));
      const newEdges = relationships
        .filter(
          (rel) => entityIds.has(rel.source_id) && entityIds.has(rel.target_id),
        )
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
      if (canceled) return;
      setNodes(newNodes);
      setEdges(newEdges);
      setSelectedNodes([]);
      setSelectedEdges([]);
      checkpoint();
      if (revision) return;
      const savedViewport = await window.settingsAPI.get(
        `viewport_${activeWorkspaceId}`,
      );
      if (!canceled && savedViewport && reactFlowRef.current) {
        try {
          const vp = JSON.parse(savedViewport);
          reactFlowRef.current.setViewport(vp);
        } catch {
          /* ignore */
        }
      }
    }
    load().catch((e) => {
      if (!canceled) alert(e.message);
    });
    return () => {
      canceled = true;
    };
  }, [activeWorkspaceId, createNode, revision, checkpoint]);

  /* ─── auto-save viewport every 2s ─── */
  useEffect(() => {
    if (!activeWorkspaceId) return;
    const interval = setInterval(() => {
      if (reactFlowRef.current) {
        const vp = reactFlowRef.current.getViewport();
        window.settingsAPI
          .set(`viewport_${activeWorkspaceId}`, JSON.stringify(vp))
          .catch(console.error);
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
  const moving = useRef(new Map<string, { x: number; y: number }>());
  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      setNodes((prev) => applyNodeChanges(changes, prev));
      let changed = false;
      for (const c of changes) {
        if (c.type !== "position" || c.dragging === undefined) continue;
        if (c.position) moving.current.set(c.id, c.position);
        if (c.dragging) continue;
        const pos = moving.current.get(c.id);
        moving.current.delete(c.id);
        if (pos) {
          void window.entityAPI
            .updatePosition(c.id, pos.x, pos.y)
            .catch((e) => alert(e.message));
          changed = true;
        }
      }
      if (changed) checkpoint();
    },
    [checkpoint],
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) =>
      setEdges((prev) => applyEdgeChanges(changes, prev)),
    [],
  );

  const onSelectionChange = useCallback(
    ({ nodes, edges }: { nodes: Node[]; edges: Edge[] }) => {
      setSelectedNodes(nodes);
      setSelectedEdges(edges);
    },
    [],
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

        pasteOffsetRef.current = {
          x: result.offset.x + 40,
          y: result.offset.y + 40,
        };

        const finalNodes = [...nodes, ...result.nodes];
        const finalEdges = [...edges, ...result.edges];
        setNodes(
          finalNodes.map((n) => ({
            ...n,
            selected: result.pastedNodeIds.includes(n.id),
          })),
        );
        setEdges(finalEdges);
        checkpoint();
        return result;
      } catch (err) {
        console.error("Paste failed:", err);
        alert("Failed to paste: " + String(err));
        return null;
      }
    },
    [nodes, edges, edgeType, smoothAnimations, createNode, checkpoint],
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
        const snapshot = buildClipboardSnapshot(
          nodes.filter((n) => selectedNodes.some((s) => s.id === n.id)),
          edges,
          activeWorkspaceId,
        );
        setClipboard(snapshot);
        console.log(`${selectedNodes.length} item(s) copied`);
      }

      // Cut: Ctrl+X
      if (event.key === "x") {
        event.preventDefault();
        if (selectedNodes.length === 0) return;
        const snapshot = buildClipboardSnapshot(
          nodes.filter((n) => selectedNodes.some((s) => s.id === n.id)),
          edges,
          activeWorkspaceId,
        );
        setClipboard(snapshot);
        window.dispatchEvent(new Event("pmg-flush"));
        // Delete the originals
        const selectedNodeIds = new Set(selectedNodes.map((n) => n.id));
        for (const node of selectedNodes)
          await window.entityAPI.delete(node.id);
        for (const edge of selectedEdges)
          await window.relationshipAPI.delete(edge.id);
        const newNodes = nodes.filter((n) => !selectedNodeIds.has(n.id));
        const newEdges = edges.filter(
          (e) =>
            !selectedNodeIds.has(e.source) &&
            !selectedNodeIds.has(e.target) &&
            !selectedEdges.some((se) => se.id === e.id),
        );
        setNodes(newNodes);
        setEdges(newEdges);
        checkpoint();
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
  }, [
    selectedNodes,
    selectedEdges,
    nodes,
    edges,
    activeWorkspaceId,
    setClipboard,
    doPaste,
    checkpoint,
  ]);
  useEffect(() => {
    async function handleDelete(event: KeyboardEvent) {
      if (isTypingInInput(event)) return;
      if (
        event.key !== "Delete" ||
        (!selectedNodes.length && !selectedEdges.length)
      )
        return;
      window.dispatchEvent(new Event("pmg-flush"));
      for (const node of selectedNodes) await window.entityAPI.delete(node.id);
      for (const edge of selectedEdges)
        await window.relationshipAPI.delete(edge.id);
      const newNodes = nodes.filter(
        (n) => !selectedNodes.some((s) => s.id === n.id),
      );
      const newEdges = edges.filter(
        (e) =>
          !selectedEdges.some((s) => s.id === e.id) &&
          !selectedNodes.some((n) => n.id === e.source || n.id === e.target),
      );
      setNodes(newNodes);
      setEdges(newEdges);
      checkpoint();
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
        const newWs = await window.workspaceAPI.create(
          "Default Workspace",
          "#7c3aed",
        );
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
      checkpoint();
    } catch (err) {
      console.error("Failed to create entity:", err);
      alert("Failed to create entity.");
    }
  }

  /* ─── connect edge ─── */
  const onConnect: OnConnect = async (connection) => {
    if (!connection.source || !connection.target) return;
    const rel = await window.relationshipAPI.create(
      connection.source,
      connection.target,
      "related",
    );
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
    if (edges.some((e) => e.id === rel.id)) return;
    const updatedEdges = [...edges, newEdge];
    setEdges(updatedEdges);
    checkpoint();
  };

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
          {[
            "project",
            "variable",
            "database",
            "server",
            "api",
            "subscription",
          ].map((t) => (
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
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowPasteMenu(null)}
                />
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
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: ws.color || "#7c3aed" }}
                      />
                      <span className="truncate">{ws.name}</span>
                      {ws.id === activeWorkspaceId && (
                        <span className="ml-auto text-[9px] uppercase text-slate-400">
                          current
                        </span>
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
        deleteKeyCode={null}
        snapToGrid={snapToGrid}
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
              const snapshot = buildClipboardSnapshot(
                [node],
                edges,
                activeWorkspaceId,
              );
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
              <span className="text-[10px] uppercase text-slate-400">
                Add Entity
              </span>
              <button
                onClick={() => setShowAddMenu(null)}
                className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
                title="Cancel"
              >
                <X size={12} />
              </button>
            </div>
            {[
              "project",
              "variable",
              "database",
              "server",
              "api",
              "subscription",
              "account",
              "hosting",
              "custom",
            ].map((t) => (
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
            onChange={(e) =>
              setEdgeLabelEdit((prev) =>
                prev ? { ...prev, label: e.target.value } : null,
              )
            }
            onBlur={() => {
              if (edgeLabelEdit) {
                void window.relationshipAPI
                  .rename(edgeLabelEdit.id, edgeLabelEdit.label)
                  .then(checkpoint);
                setEdges((prev) =>
                  prev.map((e) =>
                    e.id === edgeLabelEdit.id
                      ? { ...e, label: edgeLabelEdit.label }
                      : e,
                  ),
                );
                setEdgeLabelEdit(null);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                if (edgeLabelEdit) {
                  void window.relationshipAPI
                    .rename(edgeLabelEdit.id, edgeLabelEdit.label)
                    .then(checkpoint);
                  setEdges((prev) =>
                    prev.map((ed) =>
                      ed.id === edgeLabelEdit.id
                        ? { ...ed, label: edgeLabelEdit.label }
                        : ed,
                    ),
                  );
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
