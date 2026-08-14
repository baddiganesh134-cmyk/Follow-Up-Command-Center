export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export function isOverdue(task) {
  return !!task.due_date && task.status !== "done" && task.due_date < todayISO();
}

export function isDueToday(task) {
  return !!task.due_date && task.status !== "done" && task.due_date === todayISO();
}

export function overdueDays(task) {
  if (!isOverdue(task)) return 0;
  return Math.round((new Date(todayISO()) - new Date(task.due_date)) / 86400000);
}

export function overdueSeverity(task) {
  const days = overdueDays(task);
  if (days <= 0) return 0;
  if (days <= 2) return 1;
  if (days <= 6) return 2;
  return 3;
}

export function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function humanizeDueDate(dueDate) {
  if (!dueDate) return null;
  const today = todayISO();
  if (dueDate === today) return "Today";

  const diffDays = Math.round((new Date(dueDate) - new Date(today)) / 86400000);
  if (diffDays === 1) return "Tomorrow";
  if (diffDays === -1) return "Yesterday";
  if (diffDays < -1) return `${Math.abs(diffDays)}d overdue`;
  if (diffDays > 1 && diffDays < 7) return `In ${diffDays}d`;
  return dueDate;
}
