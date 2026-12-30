export interface Workspace {
  id: string;
  name: string;
  color: string;
}

export interface Entity {
  id: string;
  workspace_id: string;
  name: string;
  type: string;
  color?: string;
  position_x?: number;
  position_y?: number;
  width?: number | null;
  height?: number | null;
  split?: number | null;
}

export interface EntityRow {
  id: string;
  entity_id: string;
  row_key: string;
  row_value: string;
  is_secret: number;
  order_index: number;
}

export interface Relationship {
  id: string;
  source_id: string;
  target_id: string;
  type: string;
}

/**
 * Serializable clipboard snapshot for copying/pasting entities across workspaces.
 * Plain data only (no React/function refs) so it can be stored in the zustand
 * store, persisted via settingsAPI, and restored after navigation/restarts.
 */
export interface ClipboardEntityNode {
  width?:number|null; height?:number|null; split?:number|null;
  id: string;
  label: string;
  type: string;
  color?: string;
  position_x: number;
  position_y: number;
  rows: Array<{
    row_key: string;
    row_value: string;
    is_secret: number;
    order_index: number;
  }>;
}

export interface ClipboardEdge {
  source: string;
  target: string;
  label?: string;
}

export interface ClipboardSnapshot {
  sourceWorkspaceId?: string | null;
  nodes: ClipboardEntityNode[];
  edges: ClipboardEdge[];
}

export interface AppSetting {
  key: string;
  value: string;
}

// --- IPC API Contracts ---

export interface WorkspaceAPI {
  create(name: string, color?: string): Promise<Workspace>;
  list(): Promise<Workspace[]>;
  update(id: string, name: string, color?: string): Promise<void>;
  delete(id: string): Promise<void>;
  setActive(id: string): Promise<void>;
  getActive(): Promise<string | null>;
}

export interface EntityAPI {
  create(workspaceId: string, name: string, type: string): Promise<Entity>;
  list(workspaceId?: string): Promise<Entity[]>;
  history(workspace:string,step:number):Promise<boolean>;
  layout(id:string,width:number|null,height:number|null,split:number):Promise<void>;
  updatePosition(id: string, x: number, y: number): Promise<void>;
  updateColor(id: string, color: string): Promise<void>;
  updateType(id: string, type: string): Promise<void>;
  delete(id: string): Promise<void>;
  rename(id: string, name: string): Promise<void>;
}

export interface EntityRowAPI {
  create(entityId: string, rowKey: string, rowValue: string, orderIndex: number, isSecret?: boolean): Promise<EntityRow>;
  list(entityId: string): Promise<EntityRow[]>;
  listByWorkspace(workspaceId: string): Promise<EntityRow[]>;
  listByEntityIds(entityIds: string[]): Promise<EntityRow[]>;
  update(id: string, rowKey: string, rowValue: string, isSecret?: boolean): Promise<void>;
  reorder(id:string,ids:string[]):Promise<void>;
  updateOrder(id: string, orderIndex: number): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface RelationshipAPI {
  create(sourceId: string, targetId: string, type: string): Promise<Relationship>;
  list(): Promise<Relationship[]>;
  delete(id: string): Promise<void>;
  rename(id: string, type: string): Promise<void>;
}

export interface BackupAPI {
  create():Promise<void>;
  list(): Promise<string[]>;
  restore(filename: string): Promise<void>;
}

export interface TrashAPI {
  list(): Promise<any[]>;
  restore(id: string): Promise<any>;
  delete(id: string): Promise<void>;
  empty(): Promise<void>;
  purge(days: number): Promise<{ deleted: number }>;
}

export interface DataAPI {
  exportCards(workspaceId?: string, entityIds?: string[]): Promise<string>;
  importCards(fileData: number[], targetWorkspaceId?: string): Promise<{
    created: number;
    workspaces?: number;
    entities?: number;
    rows?: number;
    relationships?: number;
    skipped: number;
  }>;
}

export interface SettingsAPI {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  getAll(): Promise<AppSetting[]>;
}

// Extend Window object safely
declare global {
  interface Window {
    profileAPI: {path(): Promise<string>; move(): Promise<void>};
    workspaceAPI: WorkspaceAPI;
    entityAPI: EntityAPI;
    entityRowAPI: EntityRowAPI;
    relationshipAPI: RelationshipAPI;
    backupAPI: BackupAPI;
    dataAPI: DataAPI;
    settingsAPI: SettingsAPI;
    trashAPI: TrashAPI;
  }
}

export {};
