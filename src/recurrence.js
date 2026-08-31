import { run } from "./db.js";

export async function lazyResetRecurringTasks() {
  const today = new Date().toISOString().slice(0, 10);
  const currentMonth = today.slice(0, 7);

  await run(
    `UPDATE tasks SET status = 'open', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
     WHERE recurrence = 'daily' AND status = 'done'
       AND (last_completed_date IS NULL OR last_completed_date < ?)`,
    [today]
  );

  await run(
    `UPDATE tasks SET status = 'open', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
     WHERE recurrence = 'weekly' AND status = 'done'
       AND (last_completed_date IS NULL OR julianday(?) - julianday(last_completed_date) >= 7)`,
    [today]
  );

  await run(
    `UPDATE tasks SET status = 'open', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
     WHERE recurrence = 'monthly' AND status = 'done'
       AND (last_completed_date IS NULL OR substr(last_completed_date, 1, 7) < ?)`,
    [currentMonth]
  );
}
