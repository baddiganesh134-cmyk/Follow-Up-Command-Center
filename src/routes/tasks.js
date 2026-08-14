import { Router } from "express";
import db from "../db.js";
import { extractTask } from "../claude.js";
import { lazyResetRecurringTasks } from "../recurrence.js";
import { todayISO, isOverdue, isDueToday, humanizeDueDate, overdueSeverity, addDays } from "../dates.js";

const router = Router();

function decorate(task) {
  return {
    ...task,
    ai_parsed: !!task.ai_parsed,
    is_overdue: isOverdue(task),
    is_due_today: isDueToday(task),
    due_date_label: humanizeDueDate(task.due_date),
    overdue_severity: overdueSeverity(task),
  };
}

function sortRank(task) {
  if (task.status === "done") return 4;
  if (isOverdue(task)) return 0;
  if (isDueToday(task)) return 1;
  if (task.status === "blocked") return 2;
  return 3;
}

function getTaskOr404(id, res) {
  const task = db.prepare("SELECT * FROM tasks WHERE id = ?").get(id);
  if (!task) {
    res.status(404).json({ error: "not found" });
    return null;
  }
  return task;
}

router.post("/", async (req, res) => {
  const text = (req.body && req.body.text || "").trim();
  if (!text) return res.status(400).json({ error: "text is required" });

  const parsed = await extractTask(text);

  const info = db
    .prepare(
      `INSERT INTO tasks (raw_text, person, project, category, status, due_date, next_action,
                           reference, blocked_on, recurrence, ai_parsed)
       VALUES (@raw_text, @person, @project, @category, @status, @due_date, @next_action,
               @reference, @blocked_on, @recurrence, @ai_parsed)`
    )
    .run({
      raw_text: text,
      person: parsed.person,
      project: parsed.project,
      category: parsed.category,
      status: parsed.status,
      due_date: parsed.due_date,
      next_action: parsed.next_action,
      reference: parsed.reference,
      blocked_on: parsed.blocked_on,
      recurrence: parsed.recurrence,
      ai_parsed: parsed.ai_parsed ? 1 : 0,
    });

  const task = db.prepare("SELECT * FROM tasks WHERE id = ?").get(info.lastInsertRowid);
  res.status(201).json(decorate(task));
});

router.get("/", (req, res) => {
  lazyResetRecurringTasks(db);

  const { status, category, person, project, q, include_done, unparsed } = req.query;
  let sql = "SELECT * FROM tasks WHERE 1=1";
  const params = [];

  if (status) {
    sql += " AND status = ?";
    params.push(status);
  } else if (include_done !== "true") {
    sql += " AND status != 'done'";
  }
  if (unparsed === "true") {
    sql += " AND ai_parsed = 0";
  }
  if (category) {
    sql += " AND category = ?";
    params.push(category);
  }
  if (person) {
    sql += " AND person LIKE ?";
    params.push(`%${person}%`);
  }
  if (project) {
    sql += " AND project LIKE ?";
    params.push(`%${project}%`);
  }
  if (q) {
    sql += " AND (raw_text LIKE ? OR next_action LIKE ? OR person LIKE ? OR project LIKE ?)";
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }

  const rows = db.prepare(sql).all(...params).map(decorate);
  rows.sort((a, b) => {
    const rankDiff = sortRank(a) - sortRank(b);
    if (rankDiff !== 0) return rankDiff;
    return (a.due_date || "9999-99-99").localeCompare(b.due_date || "9999-99-99");
  });

  res.json({ tasks: rows, today: todayISO() });
});

router.get("/:id", (req, res) => {
  const task = getTaskOr404(req.params.id, res);
  if (!task) return;
  const notes = db
    .prepare("SELECT * FROM activity_log WHERE task_id = ? ORDER BY created_at DESC")
    .all(req.params.id);
  res.json({ ...decorate(task), notes });
});

const EDITABLE_FIELDS = [
  "person",
  "project",
  "category",
  "status",
  "due_date",
  "next_action",
  "reference",
  "blocked_on",
  "recurrence",
];

router.patch("/:id", (req, res) => {
  const task = getTaskOr404(req.params.id, res);
  if (!task) return;

  const updates = {};
  for (const field of EDITABLE_FIELDS) {
    if (field in req.body) updates[field] = req.body[field] === "" ? null : req.body[field];
  }
  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: "no editable fields provided" });
  }

  const setClause = Object.keys(updates)
    .map((f) => `${f} = @${f}`)
    .join(", ");
  db.prepare(
    `UPDATE tasks SET ${setClause}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = @id`
  ).run({ ...updates, id: req.params.id });

  const updated = db.prepare("SELECT * FROM tasks WHERE id = ?").get(req.params.id);
  res.json(decorate(updated));
});

router.post("/:id/done", (req, res) => {
  const task = getTaskOr404(req.params.id, res);
  if (!task) return;

  db.prepare(
    `UPDATE tasks SET status = 'done', last_completed_date = ?,
     updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`
  ).run(todayISO(), req.params.id);

  const updated = db.prepare("SELECT * FROM tasks WHERE id = ?").get(req.params.id);
  res.json(decorate(updated));
});

router.post("/:id/reopen", (req, res) => {
  const task = getTaskOr404(req.params.id, res);
  if (!task) return;

  db.prepare(
    `UPDATE tasks SET status = 'open', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`
  ).run(req.params.id);

  const updated = db.prepare("SELECT * FROM tasks WHERE id = ?").get(req.params.id);
  res.json(decorate(updated));
});

router.post("/:id/still-waiting", (req, res) => {
  const task = getTaskOr404(req.params.id, res);
  if (!task) return;

  const today = todayISO();
  const base = task.due_date && task.due_date > today ? task.due_date : today;
  const days = Number.isInteger(req.body && req.body.days) ? req.body.days : 1;
  const newDue = addDays(base, days);

  db.prepare(
    `UPDATE tasks SET due_date = ?, status = 'blocked',
     updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`
  ).run(newDue, req.params.id);
  db.prepare("INSERT INTO activity_log (task_id, note) VALUES (?, ?)").run(
    req.params.id,
    `Still waiting — pushed to ${newDue}`
  );

  const updated = db.prepare("SELECT * FROM tasks WHERE id = ?").get(req.params.id);
  const notes = db
    .prepare("SELECT * FROM activity_log WHERE task_id = ? ORDER BY created_at DESC")
    .all(req.params.id);
  res.json({ ...decorate(updated), notes });
});

router.post("/:id/notes", (req, res) => {
  const note = (req.body && req.body.note || "").trim();
  if (!note) return res.status(400).json({ error: "note is required" });

  const task = getTaskOr404(req.params.id, res);
  if (!task) return;

  db.prepare("INSERT INTO activity_log (task_id, note) VALUES (?, ?)").run(req.params.id, note);
  db.prepare(
    "UPDATE tasks SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?"
  ).run(req.params.id);

  const notes = db
    .prepare("SELECT * FROM activity_log WHERE task_id = ? ORDER BY created_at DESC")
    .all(req.params.id);
  const updated = db.prepare("SELECT * FROM tasks WHERE id = ?").get(req.params.id);
  res.status(201).json({ notes, task: decorate(updated) });
});

router.get("/:id/notes", (req, res) => {
  const notes = db
    .prepare("SELECT * FROM activity_log WHERE task_id = ? ORDER BY created_at DESC")
    .all(req.params.id);
  res.json({ notes });
});

router.delete("/:id", (req, res) => {
  db.prepare("DELETE FROM tasks WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

export default router;
