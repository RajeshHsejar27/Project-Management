import fs from "fs";
import path from "path";
import { getDB } from "../database/database";
import { app } from "electron";
import { randomUUID } from "crypto";

export function createWorkspace(name: string, color?: string) {
  const db = getDB();
  const id = randomUUID();
  db.prepare(`
    INSERT INTO workspaces (id, name, color, created_at)
    VALUES (?, ?, ?, ?)
  `).run(id, name, color || "#7c3aed", Date.now());
  return { id, name, color: color || "#7c3aed" };
}

export function getWorkspaces() {
  const db = getDB();
  return db.prepare(`SELECT * FROM workspaces ORDER BY created_at`).all();
}

export function updateWorkspace(id: string, name: string, color?: string) {
  const db = getDB();
  if (color) {
    db.prepare(`UPDATE workspaces SET name = ?, color = ? WHERE id = ?`).run(name, color, id);
  } else {
    db.prepare(`UPDATE workspaces SET name = ? WHERE id = ?`).run(name, id);
  }
}

export function deleteWorkspace(id: string) {
  const db = getDB();

  // Wrap in transaction for atomicity
  const deleteTransaction = db.transaction(() => {
    // 1. Get all entity IDs in this workspace
    const entityRows = db.prepare(`SELECT id FROM entities WHERE workspace_id = ?`).all(id) as any[];
    const entityIds = entityRows.map((e) => e.id);

    // 2. Delete all entity rows for those entities
    if (entityIds.length > 0) {
      const placeholders = entityIds.map(() => "?").join(",");
      db.prepare(`DELETE FROM entity_rows WHERE entity_id IN (${placeholders})`).run(...entityIds);
      // 3. Delete all relationships involving those entities
      db.prepare(`DELETE FROM relationships WHERE source_id IN (${placeholders}) OR target_id IN (${placeholders})`).run(...entityIds, ...entityIds);
    }

    // 4. Delete all entities in this workspace
    db.prepare(`DELETE FROM entities WHERE workspace_id = ?`).run(id);

    db.prepare("DELETE FROM graph_history WHERE workspace=?").run(id);
    // 5. Delete the workspace itself
    db.prepare(`DELETE FROM workspaces WHERE id = ?`).run(id);
  });

  deleteTransaction();
}

export function setActiveWorkspace(id: string) {
  const db = getDB();
  db.prepare(`
    INSERT INTO app_settings (key, value) VALUES ('active_workspace', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(id);
}

export function getActiveWorkspace(): string | null {
  const db = getDB();
  const row = db.prepare(`SELECT value FROM app_settings WHERE key = 'active_workspace'`).get() as any;
  return row ? row.value : null;
}

function validateRelationships() {
  const db = getDB();
  db.prepare(`
    DELETE FROM relationships
    WHERE source_id NOT IN (SELECT id FROM entities)
    OR target_id NOT IN (SELECT id FROM entities)
  `).run();
}

// Autosave
export function autosaveWorkspace() {
  try {
    const workspacePath = path.join(app.getPath("userData"), "workspace.json");
    const data = { timestamp: Date.now() };
    fs.writeFileSync(workspacePath, JSON.stringify(data, null, 2));
  } catch (err) {
    console.error("Autosave failed:", err);
  }
}

export function recoverWorkspace() {
  const workspacePath = path.join(app.getPath("userData"), "workspace.json");
  if (!fs.existsSync(workspacePath)) return null;
  return JSON.parse(fs.readFileSync(workspacePath, "utf-8"));
}

// Backup
export function backupDatabase(automatic=false) {
  try {
    const userData = app.getPath("userData");

    const backupDir = path.join(userData, "backups");
    if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir);
    const backupPath = path.join(backupDir, `${automatic?"hourly":"backup"}-${Date.now()}.db`);
    getDB().prepare("VACUUM INTO ?").run(backupPath);
    if(automatic){
      const older=fs.readdirSync(backupDir).filter(f=>/^hourly-\d+\.db$/.test(f)).sort().reverse().slice(24);
      for(const f of older)fs.unlinkSync(path.join(backupDir,f));
    }
    console.log("Backup created:", backupPath);
  } catch (err) {
    console.error("Backup failed:", err); throw err;
  }
}
