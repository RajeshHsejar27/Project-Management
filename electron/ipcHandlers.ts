import { ipcMain, dialog } from "electron";
import { getDB } from "../backend/database/database";

import {
  createEntity,
  getEntities,
  updateEntityPosition,
  updateEntityColor,
  updateEntityType,
  deleteEntity,
  renameEntity
} from "../backend/services/entityService";

import {
  createRelationship,
  getRelationships,
  deleteRelationship,
  renameRelationship
} from "../backend/services/relationshipService";

import {
  listBackups,
  restoreBackup
} from "../backend/services/backupRestoreService";

import {
  reorderRows,
  createEntityRow,
  getEntityRowsByEntityId,
  getEntityRowsByWorkspace,
  getEntityRowsByEntityIds,
  updateEntityRow,
  updateEntityRowOrder,
  deleteEntityRow
} from "../backend/services/entityRowService";

import {
  createWorkspace,
  getWorkspaces,
  updateWorkspace,
  deleteWorkspace,
  setActiveWorkspace,
  getActiveWorkspace
} from "../backend/services/workspaceService";

import {
  getSetting,
  setSetting,
  getAllSettings
} from "../backend/services/settingsService";

import {
  listTrash,
  restoreTrashItem,
  permanentDeleteTrashItem,
  emptyTrash,
  purgeOldTrash
} from "../backend/services/trashService";

import path from "path";
import fs from "fs";
import * as XLSX from "xlsx";

import {history} from "../backend/services/historyService";
export function registerIPC() {
  ipcMain.handle("entity:history",(_,id,step)=>history(getDB(),id,step));
  // =========================
  // WORKSPACE HANDLERS
  // =========================
  ipcMain.handle("workspace:create", (_, name: string, color?: string) =>
    createWorkspace(name, color)
  );
  ipcMain.handle("workspace:list", () => getWorkspaces());
  ipcMain.handle("workspace:update", (_, id: string, name: string, color?: string) => {
    updateWorkspace(id, name, color);
    return { id, name, color };
  });
  ipcMain.handle("workspace:delete", (_, id: string) => {
    deleteWorkspace(id);
    return { id };
  });
  ipcMain.handle("workspace:setActive", (_, id: string) => {
    setActiveWorkspace(id);
    return { id };
  });
  ipcMain.handle("workspace:getActive", () => getActiveWorkspace());

  // =========================
  // ENTITY HANDLERS
  // =========================
  ipcMain.handle("entityRow:reorder",(_,id,ids)=>reorderRows(id,ids));
  ipcMain.handle("entity:layout",(_,id,width,height,split)=>{
    getDB().prepare("UPDATE entities SET width=?,height=?,split=? WHERE id=?").run(width,height,split,id);
  });
  ipcMain.handle("entity:create", (_, workspaceId: string, name: string, type: string) =>
    createEntity(workspaceId, name, type)
  );
  ipcMain.handle("entity:list", (_, workspaceId?: string) => getEntities(workspaceId));
  ipcMain.handle("entity:updatePosition", (_, id: string, x: number, y: number) =>
    updateEntityPosition(id, x, y)
  );
  ipcMain.handle("entity:updateColor", (_, id: string, color: string) =>
    updateEntityColor(id, color)
  );
  ipcMain.handle("entity:updateType", (_, id: string, type: string) =>
    updateEntityType(id, type)
  );
  ipcMain.handle("entity:delete", (_, id: string) => getDB().transaction(()=>deleteEntity(id))());
  ipcMain.handle("entity:rename", (_, id: string, name: string) => {
    console.log("IPC rename:", id, name);
    renameEntity(id, name);
    return { id, name };
  });

  // =========================
  // ENTITY ROW HANDLERS
  // =========================
  ipcMain.handle("entityRow:create", (_, entityId: string, rowKey: string, rowValue: string, orderIndex: number, isSecret?: boolean) =>
    createEntityRow(entityId, rowKey, rowValue, orderIndex, isSecret)
  );
  ipcMain.handle("entityRow:list", (_, entityId: string) => getEntityRowsByEntityId(entityId));
  ipcMain.handle("entityRow:update", (_, id: string, rowKey: string, rowValue: string, isSecret?: boolean) => {
    updateEntityRow(id, rowKey, rowValue, isSecret);
    return { id, rowKey, rowValue, isSecret };
  });
  ipcMain.handle("entityRow:updateOrder", (_, id: string, orderIndex: number) => {
    updateEntityRowOrder(id, orderIndex);
    return { id, orderIndex };
  });
  ipcMain.handle("entityRow:delete", (_, id: string) => {
    deleteEntityRow(id);
    return { id };
  });
  ipcMain.handle("entityRow:listByWorkspace", (_, workspaceId: string) => getEntityRowsByWorkspace(workspaceId));
  ipcMain.handle("entityRow:listByEntityIds", (_, entityIds: string[]) => getEntityRowsByEntityIds(entityIds));

  // =========================
  // RELATIONSHIP HANDLERS
  // =========================
  ipcMain.handle("relationship:create", (_, sourceId, targetId, type) => {
    console.log("Creating relationship:", sourceId, "→", targetId);
    return createRelationship(sourceId, targetId, type);
  });
  ipcMain.handle("relationship:list", () => getRelationships());
  ipcMain.handle("relationship:delete", (_, id: string) => {
    console.log("Deleting relationship:", id);
    deleteRelationship(id);
    return { id };
  });
  ipcMain.handle("relationship:rename", (_, id: string, type: string) => {
    console.log("IPC relationship rename:", id, type);
    return renameRelationship(id, type);
  });

  // =========================
  // BACKUP HANDLERS
  // =========================
  ipcMain.handle("backup:create",()=>require("../backend/services/workspaceService").backupDatabase());
  ipcMain.handle("backup:list", () => listBackups());
  ipcMain.handle("backup:restore", (_, filename: string) =>
    restoreBackup(filename)
  );

  // =========================
  // SETTINGS HANDLERS
  // =========================
  ipcMain.handle("settings:get", (_, key: string) => getSetting(key));
  ipcMain.handle("settings:set", (_, key: string, value: string) => {
    setSetting(key, value);
    return { key, value };
  });
  ipcMain.handle("settings:getAll", () => getAllSettings());

  // =========================
  // DATA EXPORT/IMPORT HANDLERS — Workspace-based format
  // =========================
  // Export: One sheet per workspace. Each sheet contains:
  //   - Workspace header (name, color)
  //   - Card blocks: name, type, color, position (x,y), then rows
  //   - Relationships section at the end
  // Import: Parses the same format, recreates workspaces, entities, rows, and relationships
  // =========================

  ipcMain.handle("data:export", async (event, workspaceId?: string, entityIds?: string[]) => {
    const db = getDB();

    const now = new Date();
    const dateStr = now.toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const defaultName = `project-manager-export-${dateStr}.xlsx`;

    const { filePath, canceled } = await dialog.showSaveDialog({
      defaultPath: defaultName,
      filters: [{ name: "Excel", extensions: ["xlsx"] }]
    });
    if (canceled || !filePath) return null;

    // Gather entities and group by workspace
    let entities: any[] = [];
    if (entityIds && entityIds.length > 0) {
      const placeholders = entityIds.map(() => "?").join(",");
      entities = db.prepare(`SELECT * FROM entities WHERE id IN (${placeholders})`).all(...entityIds);
    } else if (workspaceId) {
      entities = db.prepare(`SELECT * FROM entities WHERE workspace_id = ?`).all(workspaceId);
    } else {
      entities = db.prepare(`SELECT * FROM entities`).all();
    }

    // Group by workspace
    const wsGroups: Record<string, { ws: any; entities: any[] }> = {};
    for (const entity of entities) {
      if (!wsGroups[entity.workspace_id]) {
        const ws = db.prepare(`SELECT * FROM workspaces WHERE id = ?`).get(entity.workspace_id) as any;
        wsGroups[entity.workspace_id] = { ws: ws || { id: entity.workspace_id, name: "Unknown", color: "#7c3aed" }, entities: [] };
      }
      wsGroups[entity.workspace_id].entities.push(entity);
    }

    const includeSecrets = (await dialog.showMessageBox({
      type:"question",message:"Include masked values in the spreadsheet?",
      detail:"Included values will be readable as plain text. Omitting them leaves their cells empty.",
      buttons:["Omit masked values","Include values"],defaultId:0,cancelId:0
    })).response===1;
    const wb = XLSX.utils.book_new();
    const usedSheetNames = new Set<string>();
    let totalCards = 0;
    let totalRows = 0;
    let totalRelationships = 0;

    for (const group of Object.values(wsGroups)) {
      const ws = group.ws;
      const wsEntities = group.entities;
      if (wsEntities.length === 0) continue;

      // Build sheet data
      const sheetData: any[][] = [
        [`WORKSPACE: ${ws.name}`, `Color: ${ws.color || "#7c3aed"}`],
        [], // blank row
      ];

      // Card name → ID map for relationships
      const nameToId: Record<string, string> = {};
      const allEntityIds: string[] = [];

      for (const entity of wsEntities) {
        totalCards++;
        const cardName = entity.name || "Untitled";
        nameToId[cardName] = entity.id;
        allEntityIds.push(entity.id);

        // Card header with position
        sheetData.push([
          `CARD: ${cardName}`,
          `Type: ${entity.type}`,
          `Color: ${entity.color || ""}`,
          `Position: ${entity.position_x || 0},${entity.position_y || 0}`,
        ]);

        // Row header
        sheetData.push(["Key", "Value", "Is Secret"]);

        // Get rows
        const rows = db.prepare(`SELECT * FROM entity_rows WHERE entity_id = ? ORDER BY order_index`).all(entity.id) as any[];
        if (rows.length === 0) {
          sheetData.push(["(no rows)", "", ""]);
        } else {
          for (const row of rows) {
            totalRows++;
            sheetData.push([
              row.row_key || "",
              row.is_secret && !includeSecrets ? "" : row.row_value || "",
              row.is_secret ? "Yes" : "No",
            ]);
          }
        }

        sheetData.push([]); // blank separator
      }

      // Relationships section — only relationships between cards in this workspace
      if (allEntityIds.length > 0) {
        const placeholders = allEntityIds.map(() => "?").join(",");
        const relationships = db.prepare(`
          SELECT r.*, e1.name as source_name, e2.name as target_name
          FROM relationships r
          JOIN entities e1 ON r.source_id = e1.id
          JOIN entities e2 ON r.target_id = e2.id
          WHERE r.source_id IN (${placeholders}) AND r.target_id IN (${placeholders})
        `).all(...allEntityIds, ...allEntityIds) as any[];

        if (relationships.length > 0) {
          totalRelationships += relationships.length;
          sheetData.push(["=== RELATIONSHIPS ==="]);
          sheetData.push(["Source Card", "Target Card", "Type"]);
          for (const rel of relationships) {
            sheetData.push([
              rel.source_name || "",
              rel.target_name || "",
              rel.type || "related",
            ]);
          }
        }
      }

      const ws_sheet = XLSX.utils.aoa_to_sheet(sheetData);

      // Unique sheet name (max 31 chars for Excel)
      let baseName = ws.name.replace(/[*?:\/\[\]]/g, "").substring(0, 27);
      if (!baseName) baseName = "Workspace";
      let safeName = baseName;
      let counter = 1;
      while (usedSheetNames.has(safeName)) {
        const suffix = `(${counter})`;
        safeName = baseName.substring(0, 31 - suffix.length) + suffix;
        counter++;
      }
      usedSheetNames.add(safeName);

      XLSX.utils.book_append_sheet(wb, ws_sheet, safeName);
    }

    try {
      const wbout = XLSX.write(wb, { type: "array", bookType: "xlsx" });
      const buf = Buffer.from(wbout);
      fs.writeFileSync(filePath, buf);
      console.log("Export written:", filePath, "size:", buf.length, "bytes");
    } catch (err) {
      console.error("Export failed:", err);
      await dialog.showMessageBox({
        type: "error",
        title: "Export Failed",
        message: "Failed to write export file",
        detail: String(err),
        buttons: ["OK"]
      });
      return null;
    }

    // Show native success dialog
    await dialog.showMessageBox({
      type: "info",
      title: "Export Complete",
      message: "Data exported successfully",
      detail: `Saved to: ${filePath}\n\n${Object.keys(wsGroups).length} workspace(s), ${totalCards} card(s), ${totalRows} row(s), ${totalRelationships} relationship(s) exported.`,
      buttons: ["OK"]
    });

    return filePath;
  });

  ipcMain.handle("data:import", async (_, fileData: number[], targetWorkspaceId?: string) => {
    const db = getDB();
    const { randomUUID } = await import("crypto");

    if (!Array.isArray(fileData) || fileData.length === 0) {
      throw new Error("Invalid file data: empty or not an array");
    }

    const buffer = Buffer.from(fileData);
    const wb = XLSX.read(buffer, { type: "buffer" });

    let createdWorkspaces = 0;
    let createdEntities = 0;
    let createdRows = 0;
    let createdRelationships = 0;
    let skipped = 0;

    for (const sheetName of wb.SheetNames) {
      const ws = wb.Sheets[sheetName];
      const data = XLSX.utils.sheet_to_json(ws, { header: 1 }) as string[][];

      if (!data || data.length < 2) { skipped++; continue; }

      // Parse workspace header
      const firstRow = data[0] || [];
      let wsName = sheetName;
      let wsColor = "#7c3aed";

      if (firstRow[0] && typeof firstRow[0] === "string" && firstRow[0].startsWith("WORKSPACE:")) {
        wsName = firstRow[0].replace("WORKSPACE:", "").trim();
        for (const cell of firstRow) {
          if (typeof cell === "string" && cell.startsWith("Color:")) {
            wsColor = cell.replace("Color:", "").trim();
          }
        }
      }

      // Determine target workspace
      let wsId = targetWorkspaceId;
      if (!wsId) {
        const existing = db.prepare(`SELECT id FROM workspaces WHERE name = ?`).get(wsName) as any;
        if (existing) {
          wsId = existing.id;
        } else {
          wsId = randomUUID();
          db.prepare(`INSERT INTO workspaces (id, name, color, created_at) VALUES (?, ?, ?, ?)`)
            .run(wsId, wsName, wsColor, Date.now());
          createdWorkspaces++;
        }
      }

      // Parse cards and rows
      let currentCard: { id: string; name: string } | null = null;
      let inRelationships = false;
      const cardNameToId: Record<string, string> = {};
      const relationshipsToCreate: { source: string; target: string; type: string }[] = [];

      for (let i = 1; i < data.length; i++) {
        const row = data[i];
        if (!row || row.length === 0) {
          currentCard = null;
          inRelationships = false;
          continue;
        }

        const firstCell = (row[0] || "").toString();

        // Card header
        if (firstCell.startsWith("CARD:")) {
          inRelationships = false;
          const cardName = firstCell.replace("CARD:", "").trim();
          let cardType = "custom";
          let cardColor = "";
          let x = 200, y = 200;

          for (const cell of row) {
            if (typeof cell === "string") {
              if (cell.startsWith("Type:")) cardType = cell.replace("Type:", "").trim();
              if (cell.startsWith("Color:")) cardColor = cell.replace("Color:", "").trim();
              if (cell.startsWith("Position:")) {
                const pos = cell.replace("Position:", "").trim();
                const [px, py] = pos.split(",").map((v) => parseFloat(v.trim()));
                if (!isNaN(px)) x = px;
                if (!isNaN(py)) y = py;
              }
            }
          }

          const entityId = randomUUID();
          db.prepare(`
            INSERT INTO entities (id, workspace_id, name, type, color, position_x, position_y, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `).run(entityId, wsId, cardName, cardType, cardColor || null, x, y, Date.now());

          currentCard = { id: entityId, name: cardName };
          cardNameToId[cardName] = entityId;
          createdEntities++;
          continue;
        }

        // Relationships section
        if (firstCell === "=== RELATIONSHIPS ===") {
          inRelationships = true;
          currentCard = null;
          continue;
        }

        // Skip header rows
        if (firstCell === "Key" || firstCell === "Source Card") continue;

        if (inRelationships) {
          const sourceName = row[0] || "";
          const targetName = row[1] || "";
          const relType = row[2] || "related";
          if (sourceName && targetName) {
            relationshipsToCreate.push({ source: sourceName.toString(), target: targetName.toString(), type: relType.toString() });
          }
          continue;
        }

        // Card row data
        if (currentCard && row.length >= 2 && firstCell !== "(no rows)") {
          const key = row[0] || "";
          const value = row[1] || "";
          const isSecret = (row[2] || "").toString().toLowerCase() === "yes" || row[2] === "1";
          if (key) {
            db.prepare(`
              INSERT INTO entity_rows (id, entity_id, row_key, row_value, is_secret, order_index, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)
            `).run(randomUUID(), currentCard.id, key, value, isSecret ? 1 : 0, createdRows, Date.now());
            createdRows++;
          }
        }
      }

      // Create relationships after all cards are parsed
      for (const rel of relationshipsToCreate) {
        const sourceId = cardNameToId[rel.source];
        const targetId = cardNameToId[rel.target];
        if (sourceId && targetId && sourceId !== targetId) {
          // Check if relationship already exists
          const existing = db.prepare(`SELECT id FROM relationships WHERE source_id = ? AND target_id = ?`).get(sourceId, targetId) as any;
          if (!existing) {
            db.prepare(`
              INSERT INTO relationships (id, source_id, target_id, type, created_at)
              VALUES (?, ?, ?, ?, ?)
            `).run(randomUUID(), sourceId, targetId, rel.type, Date.now());
            createdRelationships++;
          }
        }
      }
    }

    return {
      created: createdWorkspaces + createdEntities + createdRelationships,
      workspaces: createdWorkspaces,
      entities: createdEntities,
      rows: createdRows,
      relationships: createdRelationships,
      skipped,
    };
  });

  // =========================
  // TRASH HANDLERS
  // =========================
  ipcMain.handle("trash:list", () => listTrash());
  ipcMain.handle("trash:restore", (_, id: string) => getDB().transaction(()=>restoreTrashItem(id))());
  ipcMain.handle("trash:delete", (_, id: string) => permanentDeleteTrashItem(id));
  ipcMain.handle("trash:empty", () => emptyTrash());
  ipcMain.handle("trash:purge", (_, days: number) => purgeOldTrash(days));
}
