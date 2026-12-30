import type Database from "better-sqlite3";

// Keep snapshots out of renderer settings. Only this service writes history.
const tables = {
  entities: "workspace_id = ?",
  entity_rows: "entity_id IN (SELECT id FROM entities WHERE workspace_id=?)",
  relationships: "source_id IN (SELECT id FROM entities WHERE workspace_id=?)",
  trash:
    "item_type='entity' AND json_extract(item_data,'$.entity.workspace_id')=?",
};
type Table = keyof typeof tables;
const names = Object.keys(tables) as Table[];
type Snapshot = Record<Table, Record<string, unknown>[]>;
export function history(
  db: Database.Database,
  workspace: string,
  step: number,
) {
  if (![0, 1, -1].includes(step)) throw Error("Invalid history direction");
  return db.transaction(() => {
    if (!db.prepare("SELECT id FROM workspaces WHERE id=?").get(workspace))
      return false;

    const saved = db
      .prepare("SELECT cursor,snapshots FROM graph_history WHERE workspace=?")
      .get(workspace) as { cursor: number; snapshots: string } | undefined;
    let index = saved?.cursor ?? -1;
    let states: string[] = saved ? JSON.parse(saved.snapshots) : [];
    const current = JSON.stringify(
      Object.fromEntries(
        names.map((name) => [
          name,
          db
            .prepare(
              "SELECT * FROM " +
                name +
                " WHERE " +
                tables[name] +
                " ORDER BY id",
            )
            .all(workspace),
        ]),
      ),
    );
    const changed = states[index] !== current;
    if (changed) {
      states = states.slice(0, index + 1);
      states.push(current);
      states = states.slice(-50);
      index = states.length - 1;
    }
    const restore = step !== 0 && !!states[index + step];
    if (restore) {
      index += step;
      const snapshot: Snapshot = JSON.parse(states[index]);
      for (const name of [...names].reverse())
        db.prepare("DELETE FROM " + name + " WHERE " + tables[name]).run(
          workspace,
        );
      for (const name of names) {
        const columns = (
          db.pragma("table_info(" + name + ")") as { name: string }[]
        ).map((c) => c.name);
        const insert = db.prepare(
          "INSERT INTO " +
            name +
            " VALUES (" +
            columns.map(() => "?").join(",") +
            ")",
        );
        for (const row of snapshot[name])
          insert.run(...columns.map((c) => row[c] ?? null));
      }
    }
    if (changed || restore)
      db.prepare("INSERT OR REPLACE INTO graph_history VALUES (?,?,?)").run(
        workspace,
        index,
        JSON.stringify(states),
      );
    return restore;
  })();
}
