import { getDB } from "../database/database";
import { randomUUID } from "crypto";

export function createEntityRow(
  entityId: string,
  rowKey: string,
  rowValue: string,
  orderIndex: number,
  isSecret: boolean = false
) {
  const db = getDB();
  const id = randomUUID();
  orderIndex = db.prepare("SELECT COALESCE(MAX(order_index),-1)+1 FROM entity_rows WHERE entity_id=?").pluck().get(entityId) as number;

  db.prepare(`
    INSERT INTO entity_rows
    (id, entity_id, row_key, row_value, is_secret, order_index, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, entityId, rowKey, rowValue, isSecret ? 1 : 0, orderIndex, Date.now());

  return { id, entity_id: entityId, row_key: rowKey, row_value: rowValue, is_secret: isSecret ? 1 : 0, order_index: orderIndex };
}

export function getEntityRowsByEntityId(entityId: string) {
  const db = getDB();
  return db.prepare(`
    SELECT * FROM entity_rows WHERE entity_id = ? ORDER BY order_index
  `).all(entityId);
}

export function getEntityRowsByWorkspace(workspaceId: string) {
  const db = getDB();
  return db.prepare(`
    SELECT er.* FROM entity_rows er
    INNER JOIN entities e ON er.entity_id = e.id
    WHERE e.workspace_id = ?
    ORDER BY er.entity_id, er.order_index
  `).all(workspaceId);
}

export function getEntityRowsByEntityIds(entityIds: string[]) {
  const db = getDB();
  if (entityIds.length === 0) return [];
  const placeholders = entityIds.map(() => "?").join(",");
  return db.prepare(`
    SELECT * FROM entity_rows WHERE entity_id IN (${placeholders}) ORDER BY order_index
  `).all(...entityIds);
}

export function updateEntityRow(
  id: string,
  rowKey: string,
  rowValue: string,
  isSecret?: boolean
) {
  const db = getDB();
  if (isSecret !== undefined) {
    db.prepare(`
      UPDATE entity_rows SET row_key = ?, row_value = ?, is_secret = ? WHERE id = ?
    `).run(rowKey, rowValue, isSecret ? 1 : 0, id);
  } else {
    db.prepare(`
      UPDATE entity_rows SET row_key = ?, row_value = ? WHERE id = ?
    `).run(rowKey, rowValue, id);
  }
}

export function reorderRows(entityId:string, ids:string[]) {
  const db=getDB();
  db.transaction(()=>{
    if (new Set(ids).size!==ids.length || db.prepare("SELECT count(*) FROM entity_rows WHERE entity_id=?").pluck().get(entityId)!==ids.length)
      throw Error("Row list changed. Reload the workspace.");
    const update=db.prepare("UPDATE entity_rows SET order_index=? WHERE id=? AND entity_id=?");
    ids.forEach((id,i)=>{if (!update.run(i,id,entityId).changes) throw Error("Row belongs to another card");});
  })();
}

export function updateEntityRowOrder(id: string, orderIndex: number) {
  const db = getDB();
  db.prepare(`
    UPDATE entity_rows SET order_index = ? WHERE id = ?
  `).run(orderIndex, id);
}

export function deleteEntityRow(id: string) {
  const db = getDB();
  db.prepare(`DELETE FROM entity_rows WHERE id = ?`).run(id);
}

export function deleteEntityRowsByEntityId(entityId: string) {
  const db = getDB();
  db.prepare(`DELETE FROM entity_rows WHERE entity_id = ?`).run(entityId);
}
