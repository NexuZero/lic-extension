const kpisEl = document.getElementById("kpis");
const recordsBody = document.getElementById("recordsBody");
const searchInput = document.getElementById("searchInput");
const typeFilter = document.getElementById("typeFilter");
const editor = document.getElementById("editor");
const editorTitle = document.getElementById("editorTitle");
const editorSubtitle = document.getElementById("editorSubtitle");
const tagsInput = document.getElementById("tagsInput");
const notesInput = document.getElementById("notesInput");
const diagnosticsText = document.getElementById("diagnosticsText");

let records = [];
let selectedRecord = null;

function send(action, payload = {}) {
  return chrome.runtime.sendMessage({ action, ...payload });
}

function titleFor(record) {
  return record.name || record.company_name || record.title || record.author || record.email || "Untitled";
}

function contextFor(record) {
  return record.headline || record.company || record.industry || record.location || record.source_context || record.content || "";
}

function sourceFor(record) {
  if (record.type !== "emails") return record.linkedin_url || record.url || record.website || "";
  return [record.source_type, record.source_title, record.source_linkedin_url || record.source_url].filter(Boolean).join(" | ");
}

function urlFor(record) {
  return record.linkedin_url || record.url || record.website || record.destination_url || record.source_linkedin_url || "";
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "";
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function renderKpis(analytics) {
  const items = [
    ["Profiles", analytics.contacts || 0],
    ["Companies", analytics.companies || 0],
    ["Jobs", analytics.jobs || 0],
    ["Posts", analytics.posts || 0],
    ["Emails", analytics.emails || 0],
    ["New Today", analytics.newToday || 0],
    ["New This Week", analytics.newThisWeek || 0],
    ["Duplicates", analytics.duplicates || 0],
  ];

  kpisEl.replaceChildren(
    ...items.map(([label, value]) => {
      const article = document.createElement("article");
      const strong = document.createElement("strong");
      const p = document.createElement("p");
      strong.textContent = value;
      p.textContent = label;
      article.append(strong, p);
      return article;
    }),
  );
}

function topEntries(data, limit = 8) {
  return Object.entries(data || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit);
}

function renderBars(id, data) {
  const root = document.getElementById(id);
  const entries = topEntries(data);
  const max = Math.max(1, ...entries.map(([, value]) => value));
  root.replaceChildren();

  if (!entries.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "No data yet.";
    root.append(empty);
    return;
  }

  entries.forEach(([label, value]) => {
    const row = document.createElement("div");
    row.className = "bar-row";
    const name = document.createElement("span");
    const track = document.createElement("span");
    const fill = document.createElement("span");
    const count = document.createElement("strong");

    name.textContent = label;
    track.className = "bar-track";
    fill.className = "bar-fill";
    fill.style.width = `${Math.max(6, (value / max) * 100)}%`;
    count.textContent = value;

    track.append(fill);
    row.append(name, track, count);
    root.append(row);
  });
}

function renderTable() {
  recordsBody.replaceChildren();

  if (!records.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 8;
    td.className = "empty";
    td.textContent = "No records found.";
    tr.append(td);
    recordsBody.append(tr);
    return;
  }

  records.forEach((record) => {
    const tr = document.createElement("tr");
    const title = titleFor(record);
    const url = urlFor(record);

    const type = document.createElement("td");
    type.textContent = record.type;

    const name = document.createElement("td");
    if (url) {
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noreferrer";
      link.textContent = title;
      name.append(link);
    } else {
      name.textContent = title;
    }

    const context = document.createElement("td");
    context.textContent = contextFor(record).slice(0, 180);

    const source = document.createElement("td");
    source.textContent = sourceFor(record).slice(0, 180);

    const tags = document.createElement("td");
    const tagList = document.createElement("div");
    tagList.className = "tag-list";
    (record.tags || []).forEach((tag) => {
      const chip = document.createElement("span");
      chip.className = "tag";
      chip.textContent = tag;
      tagList.append(chip);
    });
    tags.append(tagList);

    const notes = document.createElement("td");
    notes.textContent = record.notes || "";

    const collected = document.createElement("td");
    collected.textContent = formatDate(record.timestamp);

    const actions = document.createElement("td");
    const button = document.createElement("button");
    button.textContent = "Edit";
    button.addEventListener("click", () => openEditor(record));
    actions.append(button);

    tr.append(type, name, context, source, tags, notes, collected, actions);
    recordsBody.append(tr);
  });
}

function openEditor(record) {
  selectedRecord = record;
  editorTitle.textContent = titleFor(record);
  editorSubtitle.textContent = `${record.type} collected ${formatDate(record.timestamp)}`;
  tagsInput.value = (record.tags || []).join(", ");
  notesInput.value = record.notes || "";
  editor.classList.add("open");
}

function closeEditor() {
  selectedRecord = null;
  editor.classList.remove("open");
}

async function refreshAnalytics() {
  const [analytics, diagnostics] = await Promise.all([send("getAnalytics"), send("getDiagnostics")]);
  renderKpis(analytics || {});
  renderBars("profilesByMonth", analytics?.byMonth || {});
  renderBars("companiesByIndustry", analytics?.companiesByIndustry || {});
  renderBars("jobsByLocation", analytics?.jobsByLocation || {});
  renderBars("activityTrend", analytics?.activity || {});
  diagnosticsText.textContent = [
    diagnostics?.extraction,
    diagnostics?.tab,
    diagnostics?.page?.title ? `Page: ${diagnostics.page.title}` : "",
    diagnostics?.page?.h1 ? `H1: ${diagnostics.page.h1}` : "",
    Number.isInteger(diagnostics?.page?.post_candidates) ? `Post candidates: ${diagnostics.page.post_candidates}` : "",
    Number.isInteger(diagnostics?.page?.email_candidates) ? `Email candidates: ${diagnostics.page.email_candidates}` : "",
    diagnostics?.rejection_details?.length
      ? `Rejected: ${diagnostics.rejection_details
          .map((item) => `${item.type || "record"} missing ${(item.missing || []).join(", ")}`)
          .join("; ")}`
      : "",
  ]
    .filter(Boolean)
    .join(" | ") || "No capture diagnostics yet.";
}

async function refreshRecords() {
  records = await send("search", {
    q: searchInput.value.trim(),
    type: typeFilter.value,
    limit: 500,
  });
  renderTable();
}

async function refreshAll() {
  await Promise.all([refreshAnalytics(), refreshRecords()]);
}

document.getElementById("exportCsv").addEventListener("click", () => send("exportCsv"));
document.getElementById("closeEditor").addEventListener("click", closeEditor);
document.getElementById("saveRecord").addEventListener("click", async () => {
  if (!selectedRecord) return;
  await send("updateRecord", {
    type: selectedRecord.type,
    id: selectedRecord.id,
    tags: tagsInput.value,
    notes: notesInput.value,
  });
  closeEditor();
  await refreshAll();
});
document.getElementById("deleteRecord").addEventListener("click", async () => {
  if (!selectedRecord) return;
  const ok = confirm(`Delete "${titleFor(selectedRecord)}"?`);
  if (!ok) return;
  await send("deleteRecord", { type: selectedRecord.type, id: selectedRecord.id });
  closeEditor();
  await refreshAll();
});
document.getElementById("resetDb").addEventListener("click", async () => {
  const ok = confirm("Delete all locally stored LIC records?");
  if (!ok) return;
  await send("resetDatabase");
  await refreshAll();
});
searchInput.addEventListener("input", refreshRecords);
typeFilter.addEventListener("change", refreshRecords);

refreshAll();
setInterval(refreshAll, 3000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refreshAll();
});
