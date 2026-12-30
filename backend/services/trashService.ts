import { getDB } from "../database/database";
import { randomUUID } from "crypto";

export interface TrashItem {
  id: string;
  item_type: string;
  item_data: string;
  deleted_at: number;
}

export function softDeleteEntity(entityId: string) {
  const db = getDB();

  // Get entity
  const entity = db
    .prepare(`SELECT * FROM entities WHERE id = ?`)
    .get(entityId) as any;
  if (!entity) return null;

  // Get rows
  const rows = db
    .prepare(`SELECT * FROM entity_rows WHERE entity_id = ?`)
    .all(entityId) as any[];

  // Get relationships
  const relationships = db
    .prepare(`SELECT * FROM relationships WHERE source_id = ? OR target_id = ?`)
    .all(entityId, entityId) as any[];

  // Build snapshot
  const snapshot = {
    entity,
    rows,
    relationships,
  };

  // Insert into trash
  const trashId = randomUUID();
  db.prepare(
    `
    INSERT INTO trash (id, item_type, item_data, deleted_at)
    VALUES (?, ?, ?, ?)
  `,
  ).run(trashId, "entity", JSON.stringify(snapshot), Date.now());

  // Delete relationships first
  db.prepare(
    `DELETE FROM relationships WHERE source_id = ? OR target_id = ?`,
  ).run(entityId, entityId);

  // Delete rows
  db.prepare(`DELETE FROM entity_rows WHERE entity_id = ?`).run(entityId);

  // Delete entity
  db.prepare(`DELETE FROM entities WHERE id = ?`).run(entityId);

  return { id: trashId, entityId };
}

export function listTrash() {
  const db = getDB();
  return db
    .prepare(`SELECT * FROM trash ORDER BY deleted_at DESC`)
    .all() as TrashItem[];
}

export function restoreTrashItem(trashId: string) {
  const db = getDB();

  const item = db
    .prepare(`SELECT * FROM trash WHERE id = ?`)
    .get(trashId) as TrashItem;
  if (!item) return null;

  const snapshot = JSON.parse(item.item_data);

  // Restore entity
  if (snapshot.entity) {
    db.prepare(
      `
      INSERT INTO entities (id, workspace_id, name, type, color, position_x, position_y, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
    ).run(
      snapshot.entity.id,
      snapshot.entity.workspace_id,
      snapshot.entity.name,
      snapshot.entity.type,
      snapshot.entity.color,
      snapshot.entity.position_x,
      snapshot.entity.position_y,
      snapshot.entity.created_at,
    );
    db.prepare("UPDATE entities SET width=?,height=?,split=? WHERE id=?").run(
      snapshot.entity.width ?? null,
      snapshot.entity.height ?? null,
      snapshot.entity.split ?? null,
      snapshot.entity.id,
    );
  }

  // Restore rows
  if (snapshot.rows && Array.isArray(snapshot.rows)) {
    for (const row of snapshot.rows) {
      db.prepare(
        `
        INSERT INTO entity_rows (id, entity_id, row_key, row_value, is_secret, order_index, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      ).run(
        row.id,
        row.entity_id,
        row.row_key,
        row.row_value,
        row.is_secret,
        row.order_index,
        row.created_at,
      );
    }
  }

  // Restore relationships
  if (snapshot.relationships && Array.isArray(snapshot.relationships)) {
    for (const rel of snapshot.relationships) {
      // Check if both endpoints still exist
      const sourceExists = db
        .prepare(`SELECT id FROM entities WHERE id = ?`)
        .get(rel.source_id) as any;
      const targetExists = db
        .prepare(`SELECT id FROM entities WHERE id = ?`)
        .get(rel.target_id) as any;
      if (sourceExists && targetExists) {
        db.prepare(
          `
          INSERT INTO relationships (id, source_id, target_id, type, created_at)
          VALUES (?, ?, ?, ?, ?)
        `,
        ).run(rel.id, rel.source_id, rel.target_id, rel.type, rel.created_at);
      }
    }
  }

  // Remove from trash
  db.prepare(`DELETE FROM trash WHERE id = ?`).run(trashId);

  return snapshot.entity;
}

// Permanent deletion must also invalidate snapshots that could resurrect the item.
function invalidateHistory(where: string, params: (string | number)[]) {
  getDB()
    .prepare(
      "DELETE FROM graph_history WHERE workspace IN (SELECT json_extract(item_data,'$.entity.workspace_id') FROM trash WHERE " +
        where +
        ")",
    )
    .run(...params);
}

export function permanentDeleteTrashItem(trashId: string) {
  const db = getDB();
  invalidateHistory("id=?", [trashId]);
  db.prepare(`DELETE FROM trash WHERE id = ?`).run(trashId);
  return { id: trashId };
}

export function purgeOldTrash(days: number = 30) {
  const db = getDB();
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  invalidateHistory("deleted_at < ?", [cutoff]);
  const result = db
    .prepare(`DELETE FROM trash WHERE deleted_at < ?`)
    .run(cutoff);
  return { deleted: result.changes };
}

export function emptyTrash() {
  const db = getDB();
  invalidateHistory("1", []);
  db.prepare(`DELETE FROM trash`).run();
  return { deleted: "all" };
}
