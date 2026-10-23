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
  settingsBtn: document.getElementById("settings-btn"),
  settingsMenu: document.getElementById("settings-menu"),
  listTitle: document.getElementById("list-title"),
  listSubtitle: document.getElementById("list-subtitle"),
};

let lastActiveTasks = [];

const uiState = {
  editingIds: new Set(),
  notesOpenIds: new Set(),
  notesCache: new Map(),
};

const STATUS_TABS = [
  { key: "open", status: "open", label: "Open", title: "Today's follow-ups", subtitle: "Here are the items that need your attention." },
  { key: "blocked", status: "blocked", label: "Blocked", title: "Blocked items", subtitle: "Waiting on someone else before they can move." },
  { key: "done", status: "done", label: "Done", title: "Completed", subtitle: "Follow-ups you've already closed out." },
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
  "linear-gradient(135deg, #a64bf4, #7b2fd9)", // violet
  "linear-gradient(135deg, #b64ad6, #8a2fc0)", // orchid
  "linear-gradient(135deg, #d4932a, #b06a12)", // amber
  "linear-gradient(135deg, #d6409f, #a8247c)", // magenta
  "linear-gradient(135deg, #8b5cf6, #6233d6)", // purple
  "linear-gradient(135deg, #c2410c, #9a3412)", // burnt orange
];

function avatarColor(name) {
  if (!name) return "linear-gradient(135deg, #9aa1ad, #6b7280)";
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

function closeMenus(except) {
  document.querySelectorAll(".menu").forEach((m) => {
    if (m !== except) m.hidden = true;
  });
  els.settingsBtn.setAttribute("aria-expanded", String(!els.settingsMenu.hidden));
}

els.settingsBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  els.settingsMenu.hidden = !els.settingsMenu.hidden;
  closeMenus(els.settingsMenu);
});

document.addEventListener("click", (e) => {
  if (!e.target.closest(".menu")) closeMenus();
});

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
  updateListHeading();
  loadTasks();
});

function activeTab() {
  return STATUS_TABS.find((t) => t.key === state.statusTabKey) || STATUS_TABS[0];
}

function updateListHeading() {
  const tab = activeTab();
  els.listTitle.textContent = tab.title;
  els.listSubtitle.textContent = tab.subtitle;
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
  const selected = els.personSearch.value.trim();
  els.personList.innerHTML = names
    .map((name) => {
      const items = groups.get(name);
      // Lead with the most pressing item: overdue first, then due today.
      const lead = items.find((t) => t.is_overdue) || items.find((t) => t.is_due_today) || items[0];
      const label = lead.project || truncate(lead.next_action || lead.raw_text, 42);
      const more = items.length > 1 ? ` +${items.length - 1}` : "";
      return `
        <div class="person-card${name === selected ? " selected" : ""}" data-person="${escapeHtml(name)}">
          <div class="avatar" style="background:${avatarColor(name)}">${escapeHtml(initials(name))}</div>
          <div class="person-text">
            <p class="person-name">${escapeHtml(name)}</p>
            <p class="person-sub${items.some((t) => t.is_overdue) ? " overdue" : ""}"><span>${escapeHtml(label)}${more}</span></p>
          </div>
          <span class="person-count">${items.length}</span>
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
    ? `<strong>${urgent} thing${urgent === 1 ? "" : "s"}</strong> need${urgent === 1 ? "s" : ""} your attention today`
    : "you're all caught up";
  els.subtitle.innerHTML = `${greeting} — ${message}`;
}

function refresh() {
  return Promise.all([loadTasks(), loadOverview()]);
}

function statusPill(task) {
  if (task.status === "done") return `<span class="pill done">Done</span>`;
  if (task.is_overdue) return `<span class="pill urgent">Urgent</span>`;
  if (task.status === "blocked")
    return `<span class="pill blocked">Blocked${task.blocked_on ? " on " + escapeHtml(task.blocked_on) : ""}</span>`;
  if (task.notes_count > 0) return `<span class="pill progress">In Progress</span>`;
  return `<span class="pill normal">Normal</span>`;
}

const RECURRENCE_ICONS = { daily: "sun", weekly: "calendar", monthly: "calendar" };

function extraPills(task) {
  let html = "";
  if (RECURRENCE_ICONS[task.recurrence]) {
    html += `<span class="pill muted no-dot">${icon(RECURRENCE_ICONS[task.recurrence])} ${task.recurrence}</span>`;
  }
  if (!task.ai_parsed) html += `<span class="pill progress no-dot">${icon("warn")} Check fields</span>`;
  return html;
}

function dueCell(task) {
  if (task.status === "done") {
    const when = shortDate(task.last_completed_date || task.updated_at);
    return `<span class="due done">${icon("check")} ${when ? escapeHtml(when) : "Done"}</span>`;
  }
  const exact = task.due_date ? ` title="Due ${escapeHtml(shortDate(task.due_date) || task.due_date)}"` : "";
  if (task.is_overdue) return `<span class="due urgent"${exact}>${icon("calendar")} ${escapeHtml(task.due_date_label)}</span>`;
  if (task.is_due_today) return `<span class="due today"${exact}>${icon("calendar")} Today</span>`;
  if (task.due_date) return `<span class="due"${exact}>${icon("calendar")} Upcoming</span>`;
  return `<span class="due">${icon("calendar")} Anytime</span>`;
}

function description(task) {
  const title = (task.next_action || task.raw_text || "").trim();
  const raw = (task.raw_text || "").trim();
  const bits = [];
  bits.push(raw && raw.toLowerCase() !== title.toLowerCase() ? escapeHtml(raw) : escapeHtml(task.category));
  if (task.reference) {
    bits.push(
      isUrl(task.reference)
        ? `<a href="${escapeHtml(task.reference)}" target="_blank" rel="noopener">reference</a>`
        : escapeHtml(task.reference)
    );
  }
  return bits.join(" &nbsp;·&nbsp; ");
}

function renderTasks(tasks) {
  if (els.skeletonList) {
    els.skeletonList.remove();
    els.skeletonList = null;
  }
  els.taskList.innerHTML = "";

  if (!tasks.length) {
    els.taskList.innerHTML = `<p class="list-empty">Nothing here right now.</p>`;
    return;
  }

  for (const task of tasks) {
    els.taskList.appendChild(renderCard(task));
  }
}

function renderAvatar(task) {
  if (task.person) {
    return `<div class="avatar" style="background:${avatarColor(task.person)}">${escapeHtml(initials(task.person))}</div>`;
  }
  const slug = CATEGORY_SLUGS[task.category] || "cat-general";
  return `<div class="avatar category-avatar ${slug}">${icon(CATEGORY_ICONS[task.category] || "document")}</div>`;
}

function statusClass(task) {
  if (task.status === "done") return "done";
  if (task.is_overdue) return "urgent";
  if (task.status === "blocked") return "blocked";
  return "open";
}

function rowMenu(task) {
  const primary = task.status === "done"
    ? `<button class="menu-item" data-action="reopen">${icon("undo")} Reopen</button>`
    : `<button class="menu-item" data-action="done">${icon("check")} Mark done</button>
       <button class="menu-item" data-action="still-waiting">${icon("clock")} Still waiting</button>`;
  return `
    <div class="row-menu">
      <button class="kebab" data-action="toggle-menu" title="More actions" aria-haspopup="true">${icon("more")}</button>
      <div class="menu" hidden>
        ${primary}
        <button class="menu-item" data-action="edit">${icon("edit")} Edit</button>
        <button class="menu-item" data-action="toggle-notes">${icon("note")} ${uiState.notesOpenIds.has(task.id) ? "Hide notes" : "Notes / history"}</button>
        <div class="menu-sep"></div>
        <button class="menu-item danger" data-action="delete">${icon("trash")} Delete</button>
      </div>
    </div>`;
}

function renderCard(task) {
  const card = document.createElement("div");
  card.className = `card ${statusClass(task)}`;
  card.dataset.id = task.id;

  const name = task.person || task.category;
  const sub = task.project || truncate(task.raw_text, 40);
  const editing = uiState.editingIds.has(task.id);
  const notesOpen = uiState.notesOpenIds.has(task.id);

  card.innerHTML = `
    <div class="card-who">
      ${renderAvatar(task)}
      <div class="who-text">
        <p class="who-name">${escapeHtml(name)}</p>
        <p class="who-sub">${escapeHtml(sub)}</p>
      </div>
    </div>
    <div class="card-main">
      <p class="card-title">${escapeHtml(task.next_action || task.raw_text)}</p>
      <p class="card-desc">${description(task)}</p>
      <div class="pills">${statusPill(task)}${extraPills(task)}</div>
    </div>
    <div class="card-side">
      ${dueCell(task)}
      <button class="count-chip" data-action="toggle-notes" title="${task.notes_count || 0} note${task.notes_count === 1 ? "" : "s"}">${task.notes_count || 0}</button>
      ${rowMenu(task)}
    </div>
    ${editing || notesOpen ? `<div class="card-extra">${editing ? editForm(task) : ""}${notesOpen ? renderNotesSection(task.id) : ""}</div>` : ""}
  `;
  if (notesOpen) loadNotesInto(task.id, card);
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

function editForm(task) {
  return `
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
    </form>`;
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
  if (btn.dataset.action === "toggle-menu") {
    e.stopPropagation();
    const menu = btn.nextElementSibling;
    menu.hidden = !menu.hidden;
    closeMenus(menu);
    return;
  }
  closeMenus();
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
  if (e.key === "Escape") closeMenus();
  if (e.key === "Escape" && document.activeElement && document.activeElement.blur) {
    document.activeElement.blur();
  }
});

(async function init() {
  renderTabs({ open: 0, blocked: 0, done: 0 });
  updateListHeading();
  if (els.skeletonList) {
    els.skeletonList.remove();
    els.skeletonList = null;
  }
  els.taskList.innerHTML = `<p class="list-empty">Pick a tab or a person to see follow-ups.</p>`;
  await loadHealth();
  // Task list stays empty until the user picks a tab or a person — only
  // counts and the People panel load up front.
  await loadOverview();
})();
