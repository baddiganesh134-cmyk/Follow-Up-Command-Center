const API = "/api/tasks";

const els = {
  captureForm: document.getElementById("capture-form"),
  captureInput: document.getElementById("capture-input"),
  captureStatus: document.getElementById("capture-status"),
  healthDot: document.getElementById("health-dot"),
  healthText: document.getElementById("health-text"),
  statusChips: document.getElementById("status-chips"),
  filterSearch: document.getElementById("filter-search"),
  taskList: document.getElementById("task-list"),
  skeletonList: document.getElementById("skeleton-list"),
  toastContainer: document.getElementById("toast-container"),
  subtitle: document.getElementById("subtitle"),
  logoutBtn: document.getElementById("logout-btn"),
  personList: document.getElementById("person-list"),
  personSearch: document.getElementById("person-search"),
  addPersonBtn: document.getElementById("add-person-btn"),
  addPersonModal: document.getElementById("add-person-modal"),
  addPersonForm: document.getElementById("add-person-form"),
  addPersonName: document.getElementById("add-person-name"),
  addPersonTopics: document.getElementById("add-person-topics"),
  addPersonClose: document.getElementById("add-person-close"),
  addPersonCancel: document.getElementById("add-person-cancel"),
};

let lastActiveTasks = [];

const uiState = {
  editingIds: new Set(),
  notesOpenIds: new Set(),
  notesCache: new Map(),
};

const STATUS_TABS = [
  { key: "open", status: "open", label: "Open" },
  { key: "blocked", status: "blocked", label: "Blocked" },
  { key: "done", status: "done", label: "Done" },
];

const CATEGORY_OPTIONS = [
  "Person Follow-up",
  "Jira/Ticket Follow-up",
  "Deployment/Post-deployment check",
  "Client Confirmation",
  "Tracker/Sheet Update",
  "Daily Mandatory Activity",
  "Monthly Mandatory Activity",
  "Blocked/Waiting-on-someone",
  "General/Other",
];

const CATEGORY_ICONS = {
  "Person Follow-up": "user",
  "Jira/Ticket Follow-up": "ticket",
  "Deployment/Post-deployment check": "rocket",
  "Client Confirmation": "mail",
  "Tracker/Sheet Update": "grid",
  "Daily Mandatory Activity": "sun",
  "Monthly Mandatory Activity": "calendar",
  "Blocked/Waiting-on-someone": "block",
  "General/Other": "document",
};

const CATEGORY_SLUGS = {
  "Person Follow-up": "cat-person",
  "Jira/Ticket Follow-up": "cat-ticket",
  "Deployment/Post-deployment check": "cat-deploy",
  "Client Confirmation": "cat-confirm",
  "Tracker/Sheet Update": "cat-tracker",
  "Daily Mandatory Activity": "cat-daily",
  "Monthly Mandatory Activity": "cat-monthly",
  "Blocked/Waiting-on-someone": "cat-blockedcat",
  "General/Other": "cat-general",
};

function icon(name, extraClass) {
  return `<svg class="icon${extraClass ? " " + extraClass : ""}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

const state = { statusTabKey: "open" };

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isUrl(str) {
  return typeof str === "string" && /^https?:\/\//i.test(str.trim());
}

function initials(name) {
  if (!name) return "?";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

function truncate(str, n) {
  if (!str) return "";
  return str.length > n ? str.slice(0, n - 1) + "…" : str;
}

function shortDate(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

const AVATAR_PALETTE = [
  "#3d7ab5", // bright steel blue
  "#4f9d5c", // bright sage
  "#c23f8f", // bright mauve/magenta
  "#c07830", // bright warm brown
  "#2f8f82", // bright pine/teal
  "#7860c9", // bright violet
  "#d1971f", // bright ochre/gold
  "#a24f8f", // bright plum
];

function avatarColor(name) {
  if (!name) return "#9c958a";
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

function showToast(message, type = "info") {
  const toast = document.createElement("div");
  toast.className = `toast ${type === "error" ? "error" : ""}`.trim();
  toast.textContent = message;
  els.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.classList.add("fade-out");
    setTimeout(() => toast.remove(), 220);
  }, 2400);
}

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return res.status === 204 ? null : res.json();
}

async function loadHealth() {
  try {
    const health = await fetchJson("/api/health");
    els.healthDot.className = "dot " + (health.anthropicKeyConfigured ? "on" : "off");
    els.healthText.textContent = health.anthropicKeyConfigured
      ? `AI parsing on (${health.model})`
      : "AI parsing off — add ANTHROPIC_API_KEY";
    els.logoutBtn.hidden = !health.authEnabled;
  } catch {
    els.healthDot.className = "dot off";
    els.healthText.textContent = "server unreachable";
  }
}

els.logoutBtn.addEventListener("click", async () => {
  await fetch("/api/logout", { method: "POST" });
  window.location.href = "/login.html";
});

function renderTabs(counts) {
  els.statusChips.innerHTML = STATUS_TABS.map(
    (t) => `
      <button type="button" class="tab ${state.statusTabKey === t.key ? "active" : ""}" data-key="${t.key}">
        ${t.label} <span class="tab-count">${counts[t.key] || 0}</span>
      </button>`
  ).join("");
}

els.statusChips.addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (!btn) return;
  state.statusTabKey = btn.dataset.key;
  els.statusChips.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b === btn));
  loadTasks();
});

function activeTab() {
  return STATUS_TABS.find((t) => t.key === state.statusTabKey) || STATUS_TABS[0];
}

function currentFilters() {
  const tab = activeTab();
  const params = new URLSearchParams();
  params.set("status", tab.status);
  if (els.personSearch.value.trim()) params.set("person", els.personSearch.value.trim());
  if (els.filterSearch.value.trim()) params.set("q", els.filterSearch.value.trim());
  return params;
}

async function loadTasks() {
  const params = currentFilters();
  const { tasks } = await fetchJson(`${API}?${params.toString()}`);
  renderTasks(tasks);
}

let lastAllTasks = [];

async function loadOverview() {
  try {
    const { tasks } = await fetchJson(`${API}?include_done=true`);
    lastAllTasks = tasks;
    lastActiveTasks = tasks.filter((t) => t.status !== "done");
    applyPersonFilterToOverview();
  } catch {
    /* leave last-known overview on screen */
  }
}

function applyPersonFilterToOverview() {
  const term = els.personSearch.value.trim().toLowerCase();
  const scoped = term ? lastAllTasks.filter((t) => t.person && t.person.toLowerCase().includes(term)) : lastAllTasks;

  const counts = { open: 0, blocked: 0, done: 0 };
  let overdue = 0;
  let dueToday = 0;
  for (const t of scoped) {
    counts[t.status] = (counts[t.status] || 0) + 1;
    if (t.is_overdue) overdue++;
    else if (t.is_due_today) dueToday++;
  }
  renderTabs(counts);
  updateGreeting({ overdue, dueToday, blocked: counts.blocked });
  renderPersonPanel(lastActiveTasks, term);
}

function renderPersonPanel(tasks, filterTerm = "") {
  const term = filterTerm.trim().toLowerCase();
  const groups = new Map();
  for (const t of tasks) {
    if (!t.person) continue;
    if (term && !t.person.toLowerCase().includes(term)) continue;
    if (!groups.has(t.person)) groups.set(t.person, []);
    groups.get(t.person).push(t);
  }

  if (!groups.size) {
    els.personList.innerHTML = `<p class="person-empty">${term ? "No matching people." : "No one assigned yet."}</p>`;
    return;
  }

  const names = [...groups.keys()].sort((a, b) => groups.get(b).length - groups.get(a).length);
  els.personList.innerHTML = names
    .map((name) => {
      const items = groups.get(name);
      return `
        <div class="person-card" data-person="${escapeHtml(name)}">
          <div class="person-card-head">
            <div class="avatar" style="background:${avatarColor(name)}">${escapeHtml(initials(name))}</div>
            <span class="person-name">${escapeHtml(name)}</span>
            <span class="person-count">${items.length}</span>
          </div>
          <ul class="person-tasks">
            ${items
              .map(
                (t) =>
                  `<li class="${t.is_overdue ? "overdue" : ""}">${escapeHtml(t.project || truncate(t.next_action || t.raw_text, 42))}</li>`
              )
              .join("")}
          </ul>
        </div>`;
    })
    .join("");
}

els.personList.addEventListener("click", (e) => {
  const card = e.target.closest(".person-card");
  if (!card) return;
  els.personSearch.value = card.dataset.person;
  applyPersonFilterToOverview();
  loadTasks();
});

const BULLET = "• ";

function openAddPersonModal() {
  els.addPersonModal.hidden = false;
  els.addPersonName.value = "";
  els.addPersonTopics.value = BULLET;
  els.addPersonName.focus();
}

function closeAddPersonModal() {
  els.addPersonModal.hidden = true;
}

els.addPersonBtn.addEventListener("click", openAddPersonModal);
els.addPersonClose.addEventListener("click", closeAddPersonModal);
els.addPersonCancel.addEventListener("click", closeAddPersonModal);
els.addPersonModal.addEventListener("click", (e) => {
  if (e.target === els.addPersonModal) closeAddPersonModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !els.addPersonModal.hidden) closeAddPersonModal();
});

els.addPersonTopics.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const el = els.addPersonTopics;
  const cursor = el.selectionStart;
  const before = el.value.slice(0, cursor);
  const after = el.value.slice(el.selectionEnd);
  const insertion = `\n${BULLET}`;
  el.value = before + insertion + after;
  const newCursor = cursor + insertion.length;
  el.setSelectionRange(newCursor, newCursor);
});

function stripNumbering(line) {
  return line.replace(/^\s*[•\-*]\s*/, "").replace(/^\s*\d+\.\s*/, "").trim();
}

els.addPersonForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const person = els.addPersonName.value.trim();
  const topics = els.addPersonTopics.value
    .split("\n")
    .map(stripNumbering)
    .filter(Boolean);
  if (!person || !topics.length) return;

  const submitBtn = els.addPersonForm.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  try {
    for (const topic of topics) {
      const task = await fetchJson(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: topic }),
      });
      if (task.person !== person) {
        await fetchJson(`${API}/${task.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ person }),
        });
      }
    }
    showToast(`Added ${topics.length} topic${topics.length === 1 ? "" : "s"} for ${person}`);
    closeAddPersonModal();
    await refresh();
  } catch (err) {
    showToast(err.message || "Couldn't add those — try again", "error");
  } finally {
    submitBtn.disabled = false;
  }
});

function updateGreeting(s) {
  if (!els.subtitle) return;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const urgent = s.overdue + s.dueToday + s.blocked;
  const message = urgent > 0
    ? `${urgent} thing${urgent === 1 ? "" : "s"} need${urgent === 1 ? "s" : ""} your attention today`
    : "you're all caught up";
  els.subtitle.textContent = `${greeting} — ${message}`;
}

function refresh() {
  return Promise.all([loadTasks(), loadOverview()]);
}

function statusBadge(task) {
  if (task.status === "done") return `<span class="badge done">${icon("check")} Done</span>`;
  if (task.is_overdue) {
    const sev = task.overdue_severity || 1;
    return `<span class="badge overdue sev-${sev}">${icon("alert")} Overdue${task.due_date_label ? " · " + escapeHtml(task.due_date_label) : ""}</span>`;
  }
  if (task.is_due_today) return `<span class="badge due-today">${icon("clock")} Due today</span>`;
  if (task.status === "blocked")
    return `<span class="badge blocked">${icon("block")} Blocked${task.blocked_on ? " on " + escapeHtml(task.blocked_on) : ""}</span>`;
  if (task.due_date_label) return `<span class="badge open">${icon("calendar")} ${escapeHtml(task.due_date_label)}</span>`;
  return `<span class="badge open">Open</span>`;
}

function metaLine(task) {
  const bits = [];
  if (task.person) bits.push(`${icon("user")} ${escapeHtml(task.person)}`);
  if (task.project) bits.push(`${icon("folder")} ${escapeHtml(task.project)}`);
  if (task.reference) {
    bits.push(
      isUrl(task.reference)
        ? `${icon("link")} <a href="${escapeHtml(task.reference)}" target="_blank" rel="noopener">reference</a>`
        : `${icon("link")} ${escapeHtml(task.reference)}`
    );
  }
  return bits.join(" &nbsp;·&nbsp; ");
}

function dateLine(task) {
  const bits = [`Created ${shortDate(task.created_at)}`];
  if (task.due_date) bits.push(`Due ${shortDate(task.due_date)}`);
  if (task.status === "done" && task.last_completed_date) bits.push(`Completed ${shortDate(task.last_completed_date)}`);
  return bits.join(" &nbsp;·&nbsp; ");
}

function renderTasks(tasks) {
  if (els.skeletonList) {
    els.skeletonList.remove();
    els.skeletonList = null;
  }
  els.taskList.querySelectorAll(".card").forEach((n) => n.remove());

  if (!tasks.length) return;

  for (const task of tasks) {
    els.taskList.appendChild(
      uiState.editingIds.has(task.id) ? renderEditCard(task) : renderCard(task)
    );
  }
}

function renderAvatar(task) {
  if (task.person) {
    return `<div class="avatar" style="background:${avatarColor(task.person)}">${escapeHtml(initials(task.person))}</div>`;
  }
  const slug = CATEGORY_SLUGS[task.category] || "cat-general";
  return `<div class="avatar category-avatar ${slug}">${icon(CATEGORY_ICONS[task.category] || "document")}</div>`;
}

const RECURRENCE_META = {
  daily: { cls: "cat-daily", icon: "sun" },
  weekly: { cls: "cat-weekly", icon: "calendar" },
  monthly: { cls: "cat-monthly", icon: "calendar" },
};

function statusClass(task) {
  if (task.status === "done") return "done";
  if (task.is_overdue) return "overdue";
  if (task.status === "blocked") return "blocked";
  return "open";
}

function renderCard(task) {
  const card = document.createElement("div");
  const sevClass = task.is_overdue ? ` sev-${task.overdue_severity || 1}` : "";
  card.className = `card ${statusClass(task)}${sevClass}`;
  card.dataset.id = task.id;

  const catSlug = CATEGORY_SLUGS[task.category] || "cat-general";
  const recurMeta = RECURRENCE_META[task.recurrence];
  const recurBadge = recurMeta
    ? `<span class="badge ${recurMeta.cls}">${icon(recurMeta.icon)} ${task.recurrence}</span>`
    : "";
  const categoryBadge = `<span class="badge ${catSlug}">${icon(CATEGORY_ICONS[task.category] || "document")} ${escapeHtml(task.category)}</span>`;
  const warnBadge = !task.ai_parsed ? `<span class="badge warn">${icon("warn")} check fields</span>` : "";

  card.innerHTML = `
    <div class="card-row">
      ${renderAvatar(task)}
      <div class="card-main">
        <div class="card-top">
          <p class="card-action">${escapeHtml(task.next_action || task.raw_text)}</p>
          <div class="card-buttons">
            ${task.status === "done"
              ? `<button data-action="reopen">${icon("undo")} Reopen</button>`
              : `<button data-action="done" class="primary">${icon("check")} Done</button>`}
            ${task.status !== "done"
              ? `<button data-action="still-waiting" title="Push follow-up forward">${icon("clock")} Still waiting</button>`
              : ""}
            <button data-action="edit" class="icon-btn" title="Edit">${icon("edit")}</button>
            <button data-action="delete" class="icon-btn danger" title="Delete">${icon("trash")}</button>
          </div>
        </div>
        <div class="badges-row">${statusBadge(task)}${categoryBadge}${recurBadge}${warnBadge}</div>
        <div class="card-meta">${metaLine(task)}</div>
        <div class="card-dates">${dateLine(task)}</div>
        <div class="card-footer-row">
          <button class="link-btn" data-action="toggle-notes">
            ${icon("note")} ${uiState.notesOpenIds.has(task.id) ? "Hide notes" : "Note / history"}
          </button>
        </div>
        ${uiState.notesOpenIds.has(task.id) ? renderNotesSection(task.id) : ""}
      </div>
    </div>
  `;
  if (uiState.notesOpenIds.has(task.id)) loadNotesInto(task.id, card);
  return card;
}

function renderNotesSection(taskId) {
  return `
    <div class="notes" data-notes-for="${taskId}">
      <ul class="notes-list">${notesListHtml(uiState.notesCache.get(taskId) || [])}</ul>
      <form class="note-form" data-action="add-note">
        <input type="text" placeholder="Quick update…" autocomplete="off" required />
        <button type="submit">Add</button>
      </form>
    </div>
  `;
}

function notesListHtml(notes) {
  if (!notes.length) return `<li>No updates yet.</li>`;
  return notes
    .map(
      (n) =>
        `<li><time>${escapeHtml(new Date(n.created_at).toLocaleString())}</time>${escapeHtml(n.note)}</li>`
    )
    .join("");
}

async function loadNotesInto(taskId, cardEl) {
  try {
    const { notes } = await fetchJson(`${API}/${taskId}/notes`);
    uiState.notesCache.set(taskId, notes);
    const list = cardEl.querySelector(".notes-list");
    if (list) list.innerHTML = notesListHtml(notes);
  } catch {
    /* leave cached/placeholder content */
  }
}

function selectOptions(options, selected) {
  return options
    .map((o) => `<option value="${escapeHtml(o)}" ${o === selected ? "selected" : ""}>${escapeHtml(o)}</option>`)
    .join("");
}

function renderEditCard(task) {
  const card = document.createElement("div");
  card.className = `card ${statusClass(task)}`;
  card.dataset.id = task.id;

  card.innerHTML = `
    <div class="card-row">
      ${renderAvatar(task)}
      <div class="card-main">
        <p class="card-action">${escapeHtml(task.next_action || task.raw_text)}</p>
        <form class="card-body-edit" data-action="save-edit">
          <label>Next action <input name="next_action" value="${escapeHtml(task.next_action || "")}" /></label>
          <label>Person <input name="person" value="${escapeHtml(task.person || "")}" /></label>
          <label>Project <input name="project" value="${escapeHtml(task.project || "")}" /></label>
          <label>Category
            <select name="category">${selectOptions(CATEGORY_OPTIONS, task.category)}</select>
          </label>
          <label>Status
            <select name="status">${selectOptions(["open", "blocked", "done"], task.status)}</select>
          </label>
          <label>Due date <input type="date" name="due_date" value="${task.due_date || ""}" /></label>
          <label>Blocked on <input name="blocked_on" value="${escapeHtml(task.blocked_on || "")}" /></label>
          <label>Reference <input name="reference" value="${escapeHtml(task.reference || "")}" /></label>
          <label>Recurrence
            <select name="recurrence">${selectOptions(["none", "daily", "weekly", "monthly"], task.recurrence)}</select>
          </label>
          <div class="edit-actions">
            <button type="submit" class="primary">Save</button>
            <button type="button" data-action="cancel-edit">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  `;
  return card;
}

async function handleAction(action, rawId, cardEl) {
  const id = Number(rawId);
  try {
    if (action === "done") {
      cardEl.classList.add("completing");
      await new Promise((r) => setTimeout(r, 200));
      await fetchJson(`${API}/${id}/done`, { method: "POST" });
      return refresh();
    }
    if (action === "reopen") {
      await fetchJson(`${API}/${id}/reopen`, { method: "POST" });
      return refresh();
    }
    if (action === "still-waiting") {
      await fetchJson(`${API}/${id}/still-waiting`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      showToast("Pushed forward — logged as a note");
      uiState.notesCache.delete(id);
      return refresh();
    }
    if (action === "delete") {
      if (!confirm("Delete this task? This can't be undone.")) return;
      cardEl.classList.add("removing");
      await new Promise((r) => setTimeout(r, 180));
      await fetchJson(`${API}/${id}`, { method: "DELETE" });
      return refresh();
    }
    if (action === "edit") {
      uiState.editingIds.add(id);
      return loadTasks();
    }
    if (action === "cancel-edit") {
      uiState.editingIds.delete(id);
      return loadTasks();
    }
    if (action === "toggle-notes") {
      if (uiState.notesOpenIds.has(id)) uiState.notesOpenIds.delete(id);
      else uiState.notesOpenIds.add(id);
      return loadTasks();
    }
  } catch (err) {
    showToast(err.message || "Something went wrong", "error");
  }
}

els.taskList.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action]");
  if (!btn || btn.tagName !== "BUTTON") return;
  const card = e.target.closest(".card");
  if (!card) return;
  handleAction(btn.dataset.action, card.dataset.id, card);
});

els.taskList.addEventListener("submit", async (e) => {
  const form = e.target.closest("[data-action]");
  if (!form) return;
  e.preventDefault();
  const card = e.target.closest(".card");
  const id = Number(card.dataset.id);

  try {
    if (form.dataset.action === "save-edit") {
      const data = Object.fromEntries(new FormData(form).entries());
      await fetchJson(`${API}/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      uiState.editingIds.delete(id);
      showToast("Saved");
      return refresh();
    }

    if (form.dataset.action === "add-note") {
      const input = form.querySelector("input");
      const note = input.value.trim();
      if (!note) return;
      input.value = "";
      input.disabled = true;
      const { notes } = await fetchJson(`${API}/${id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note }),
      });
      uiState.notesCache.set(id, notes);
      const list = card.querySelector(".notes-list");
      if (list) list.innerHTML = notesListHtml(notes);
      input.disabled = false;
      input.focus();
    }
  } catch (err) {
    showToast(err.message || "Something went wrong", "error");
  }
});

els.captureForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = els.captureInput.value.trim();
  if (!text) return;

  els.captureInput.disabled = true;
  els.captureStatus.textContent = "Parsing…";
  els.captureStatus.classList.add("busy");
  try {
    const task = await fetchJson(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    els.captureInput.value = "";
    const preview = task.category === "General/Other" && !task.ai_parsed
      ? "Captured (unclassified — check fields)"
      : `Captured as ${task.category}${task.person ? " · " + task.person : ""}`;
    showToast(preview);
    if (task.status !== state.statusTabKey) {
      state.statusTabKey = task.status === "blocked" ? "blocked" : "open";
    }
    await refresh();
  } catch (err) {
    showToast(err.message || "Capture failed — try again", "error");
  } finally {
    els.captureStatus.classList.remove("busy");
    els.captureStatus.textContent = "";
    els.captureInput.disabled = false;
    els.captureInput.focus();
  }
});

let searchDebounce;
els.filterSearch.addEventListener("input", () => {
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(loadTasks, 250);
});

let personSearchDebounce;
els.personSearch.addEventListener("input", () => {
  applyPersonFilterToOverview();
  clearTimeout(personSearchDebounce);
  personSearchDebounce = setTimeout(loadTasks, 250);
});

document.addEventListener("keydown", (e) => {
  const tag = document.activeElement && document.activeElement.tagName;
  const typing = tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA";

  if (e.key === "/" && !typing) {
    e.preventDefault();
    els.captureInput.focus();
  }
  if (e.key === "Escape" && document.activeElement && document.activeElement.blur) {
    document.activeElement.blur();
  }
});

(async function init() {
  renderTabs({ open: 0, blocked: 0, done: 0 });
  if (els.skeletonList) {
    els.skeletonList.remove();
    els.skeletonList = null;
  }
  await loadHealth();
  // Task list stays empty until the user picks a tab or a person — only
  // counts and the People panel load up front.
  await loadOverview();
})();
