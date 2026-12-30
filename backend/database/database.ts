import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

let db: Database.Database;
const SCHEMA_VERSION = "3";

export function openDatabase(dbPath: string) {
  const existing = fs.existsSync(dbPath);
  const connection = new Database(dbPath);
  try {
    const settings = connection
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='app_settings'",
      )
      .get();
    const version =
      settings &&
      connection
        .prepare("SELECT value FROM app_settings WHERE key='schema_version'")
        .pluck()
        .get();
    if (version && !["1", "2", SCHEMA_VERSION].includes(String(version)))
      throw Error("Unsupported database version " + version);
    if (existing && version !== SCHEMA_VERSION) {
      const backup = dbPath + ".backup-" + Date.now();
      connection.prepare("VACUUM INTO ?").run(backup);
    }
    connection.transaction(() => initializeTables(connection))();
    return connection;
  } catch (error) {
    connection.close();
    throw error;
  }
}

export function closeDatabase() {
  if (db?.open) db.close();
}

export function getDB() {
  return db?.open
    ? db
    : (db = openDatabase(
        path.join(
          require("electron").app.getPath("userData"),
          "database.sqlite",
        ),
      ));
}

function initializeTables(db: Database.Database) {
  db.exec(`
    -- Workspaces (Project Tabs)
    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      color TEXT DEFAULT '#7c3aed',
      created_at INTEGER
    );

    -- Entities (Cards) belong to a workspace
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      color TEXT,
      position_x REAL,
      position_y REAL,
      created_at INTEGER
    );

    -- Entity Rows: Key-Value pairs
    CREATE TABLE IF NOT EXISTS entity_rows (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      row_key TEXT NOT NULL,
      row_value TEXT,
      is_secret INTEGER DEFAULT 0,
      order_index INTEGER,
      created_at INTEGER
    );

    -- Relationships between entities
    CREATE TABLE IF NOT EXISTS relationships (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL,
      target_id TEXT NOT NULL,
      type TEXT DEFAULT 'related',
      created_at INTEGER
    );

    -- Trash (soft delete)
    CREATE TABLE IF NOT EXISTS trash (
      id TEXT PRIMARY KEY,
      item_type TEXT NOT NULL,
      item_data TEXT NOT NULL,
      deleted_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS graph_history(workspace TEXT PRIMARY KEY, cursor INTEGER, snapshots TEXT);
    CREATE INDEX IF NOT EXISTS rows_by_card ON entity_rows(entity_id,order_index);
    -- App settings
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  const columns = db.pragma("table_info(entities)") as { name: string }[];
  if (!columns.some((c) => c.name === "workspace_id")) {
    db.exec("ALTER TABLE entities ADD COLUMN workspace_id TEXT");
    db.prepare(
      "INSERT INTO workspaces (id,name,created_at) VALUES ('legacy','Recovered workspace',?)",
    ).run(Date.now());
    db.exec("UPDATE entities SET workspace_id='legacy'");
  }
  for (const field of ["width", "height", "split"]) {
    if (!columns.some((c) => c.name === field))
      db.exec("ALTER TABLE entities ADD COLUMN " + field + " REAL");
  }
  if (
    !(db.pragma("table_info(entity_rows)") as { name: string }[]).some(
      (c) => c.name === "is_secret",
    )
  )
    db.exec("ALTER TABLE entity_rows ADD COLUMN is_secret INTEGER DEFAULT 0");
  // Set schema version
  db.prepare(
    `
    INSERT INTO app_settings (key, value) VALUES ('schema_version', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `,
  ).run(SCHEMA_VERSION);

  // Seed default workspace if none exists
  const defaultWorkspace = db
    .prepare(`SELECT id FROM workspaces LIMIT 1`)
    .get() as any;
  if (!defaultWorkspace) {
    const { randomUUID } = require("crypto");
    db.prepare(
      `
      INSERT INTO workspaces (id, name, color, created_at)
      VALUES (?, ?, ?, ?)
    `,
    ).run(randomUUID(), "Default Workspace", "#7c3aed", Date.now());
    console.log("Default workspace created");
  }

  console.log("Database tables ready (schema v" + SCHEMA_VERSION + ")");
}
