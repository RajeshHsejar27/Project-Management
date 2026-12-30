import {
  ClipboardSnapshot,
  ClipboardEntityNode,
  Entity,
  EntityRow,
} from "../../shared/types";
import type { Node, Edge } from "reactflow";

/**
 * Copies and pastes entities (with their rows and internal relationships)
 * across workspaces. Everything here is driven by the existing window APIs
 * (entityAPI / entityRowAPI / relationshipAPI), so this is the single source
 * of truth for both the Ctrl+C/V hot path and the "Paste into workspace…"
 * picker.
 */

export interface CurrentSelectedNode {
  id: string;
  position?: { x: number; y: number };
  data?: {
    label?: string;
    type?: string;
    color?: string;
    rows?: any[]; width?:number|null; height?:number|null; split?:number|null;
  };
}

export interface CurrentEdge {
  source: string;
  target: string;
  id: string;
  label?: unknown;
}

/**
 * Builds a serializable clipboard snapshot from the selected ReactFlow nodes
 * and their internal edges — strips out the non-serializable data.* functions.
 */
export function buildClipboardSnapshot(
  selectedNodes: CurrentSelectedNode[],
  edges: CurrentEdge[],
  sourceWorkspaceId?: string | null
): ClipboardSnapshot {
  const selectedNodeIds = new Set(selectedNodes.map((n) => n.id));
  return {
    sourceWorkspaceId: sourceWorkspaceId ?? null,
    nodes: selectedNodes.map((n) => {
      const rows = (n.data?.rows || []).map((r) => ({
        row_key: String(r?.row_key ?? r?.key ?? ""),
        row_value: String(r?.row_value ?? r?.value ?? ""),
        is_secret: Number(r?.is_secret ?? 0),
        order_index: Number(r?.order_index ?? 0),
      }));
      return {
        id: n.id,
        width:n.data?.width,height:n.data?.height,split:n.data?.split,
        label: n.data?.label ?? "",
        type: n.data?.type ?? "custom",
        color: n.data?.color,
        position_x: n.position?.x ?? 200,
        position_y: n.position?.y ?? 200,
        rows,
      };
    }),
    edges: edges
      .filter((e) => selectedNodeIds.has(e.source) && selectedNodeIds.has(e.target))
      .map((e) => ({
        source: e.source,
        target: e.target,
        label: typeof e.label === "string" ? e.label : "related",
      })),
  };
}

export interface PasteResult {
  nodes: Node[];
  edges: Edge[];
  pastedNodeIds: string[];
  offset: { x: number; y: number };
}

export interface PasteOptions {
  snapshot: ClipboardSnapshot;
  targetWorkspaceId: string;
  edgeType: string;
  smoothAnimations: boolean;
  buildNode: (entity: Entity, rows: EntityRow[]) => Node;
  offset?: { x: number; y: number };
}

/**
 * Clones the clipped nodes (entities + rows) and internal relationships into
 * `targetWorkspaceId`. Returns the ReactFlow nodes/edges and the IDs of the
 * newly created entities so the caller can select them.
 */
export async function pasteClipboardToWorkspace(options: PasteOptions): Promise<PasteResult> {
  const {
    snapshot,
    targetWorkspaceId,
    edgeType,
    smoothAnimations,
    buildNode,
    offset = { x: 40, y: 40 },
  } = options;

  // Generate new DB-backed entities, remapping old -> new IDs.
  const idMap: Record<string, string> = {};
  const pastedNodeIds: string[] = [];
  const pastedNodes: Node[] = [];

  for (const node of snapshot.nodes) {
    const entity = (await window.entityAPI.create(
      targetWorkspaceId,
      node.label,
      node.type
    )) as any;
    const newId = entity.id;
    idMap[node.id] = newId;
    pastedNodeIds.push(newId);

    const newX = node.position_x + offset.x;
    const newY = node.position_y + offset.y;
    await window.entityAPI.updatePosition(newId, newX, newY);
    await window.entityAPI.layout(newId,node.width??null,node.height??null,node.split??40);
    await window.entityAPI.updateColor(newId, node.color || "#7c3aed");

    const rows: EntityRow[] = [];
    for (const row of node.rows) {
      const created = (await window.entityRowAPI.create(
        newId,
        row.row_key,
        row.row_value,
        row.order_index,
        row.is_secret === 1
      )) as unknown as EntityRow;
      rows.push(created);
    }

    const entityObj: Entity = {
      id: newId,
      width:node.width,height:node.height,split:node.split,
      name: node.label,
      type: node.type,
      color: node.color || "#7c3aed",
      position_x: newX,
      position_y: newY,
      workspace_id: targetWorkspaceId,
    };
    pastedNodes.push(buildNode(entityObj, rows.length > 0 ? rows : (node.rows as EntityRow[])));
  }

  // Re-create internal relationships between the cloned entities.
  const pastedEdges: Edge[] = [];
  for (const edge of snapshot.edges) {
    const newSource = idMap[edge.source];
    const newTarget = idMap[edge.target];
    if (newSource && newTarget) {
      const rel = (await window.relationshipAPI.create(
        newSource,
        newTarget,
        edge.label || "related"
      )) as any;
      pastedEdges.push({
        id: rel.id,
        source: newSource,
        target: newTarget,
        label: rel.type,
        type: edgeType,
        style: { strokeWidth: 2, stroke: "#64748b" },
        labelStyle: { fontSize: 12, fill: "#334155", fontWeight: 500 },
        animated: smoothAnimations,
      } as any);
    }
  }

  return {
    nodes: pastedNodes,
    edges: pastedEdges,
    pastedNodeIds,
    offset,
  };
}