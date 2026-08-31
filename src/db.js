import { createClient } from "@libsql/client";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let url = process.env.TURSO_DATABASE_URL;
if (!url) {
  const dataDir = process.env.DATA_DIR || path.join(__dirname, "..", "data");
  fs.mkdirSync(dataDir, { recursive: true });
  url = `file:${path.join(dataDir, "tasks.db")}`;
}

const client = createClient({
  url,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

await client.batch(
  [
    `CREATE TABLE IF NOT EXISTS tasks (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      raw_text            TEXT NOT NULL,
      person              TEXT,
      project             TEXT,
      category            TEXT NOT NULL DEFAULT 'General/Other',
      status              TEXT NOT NULL DEFAULT 'open',
      due_date            TEXT,
      next_action         TEXT,
      reference           TEXT,
      blocked_on          TEXT,
      recurrence          TEXT NOT NULL DEFAULT 'none',
      last_completed_date TEXT,
      ai_parsed           INTEGER NOT NULL DEFAULT 0,
      created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )`,
    `CREATE INDEX IF NOT EXISTS idx_tasks_status     ON tasks(status)`,
    `CREATE INDEX IF NOT EXISTS idx_tasks_due_date   ON tasks(due_date)`,
    `CREATE INDEX IF NOT EXISTS idx_tasks_category   ON tasks(category)`,
    `CREATE INDEX IF NOT EXISTS idx_tasks_recurrence ON tasks(recurrence, status)`,
    `CREATE TABLE IF NOT EXISTS activity_log (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id     INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      note        TEXT NOT NULL,
      created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )`,
    `CREATE INDEX IF NOT EXISTS idx_activity_task_id ON activity_log(task_id)`,
  ],
  "write"
);

export async function run(sql, args = []) {
  return client.execute({ sql, args });
}

export async function get(sql, args = []) {
  const result = await client.execute({ sql, args });
  return result.rows[0] ? { ...result.rows[0] } : null;
}

export async function all(sql, args = []) {
  const result = await client.execute({ sql, args });
  return result.rows.map((r) => ({ ...r }));
}

export async function insert(sql, args = []) {
  const result = await client.execute({ sql, args });
  return Number(result.lastInsertRowid);
}

export default client;
