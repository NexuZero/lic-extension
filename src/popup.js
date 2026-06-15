const statusEl = document.getElementById("status");
const searchEl = document.getElementById("search");
const resultsEl = document.getElementById("results");
const diagnosticsEl = document.getElementById("diagnostics");

function send(action, payload = {}) {
  return chrome.runtime.sendMessage({ action, ...payload });
}

function setStatus(state) {
  statusEl.className = `status ${state}`;
  statusEl.lastChild.textContent =
    state === "collecting" ? "Collecting" : state === "paused" ? "Paused" : "Idle";
}

function updateStats(stats) {
  document.getElementById("profiles").textContent = stats.contacts || 0;
  document.getElementById("companies").textContent = stats.companies || 0;
  document.getElementById("jobs").textContent = stats.jobs || 0;
  document.getElementById("posts").textContent = stats.posts || 0;
  document.getElementById("emails").textContent = stats.emails || 0;
}

function renderResults(records) {
  resultsEl.replaceChildren();

  if (!records.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = searchEl.value.trim() ? "No matching records." : "No records yet.";
    resultsEl.append(empty);
    return;
  }

  records.slice(0, 8).forEach((record) => {
    const item = document.createElement("article");
    item.className = "record";

    const type = document.createElement("span");
    type.className = "record-type";
    type.textContent = record.type;

    const title = document.createElement("strong");
    title.textContent =
      record.name || record.company_name || record.title || record.author || record.email || "Untitled";

    const detail = document.createElement("p");
    detail.textContent =
      record.headline || record.company || record.industry || record.location || record.source_context || record.content || "";

    item.append(type, title, detail);
    resultsEl.append(item);
  });
}

async function refresh() {
  const [status, stats, diagnostics, results] = await Promise.all([
    send("getStatus"),
    send("getStats"),
    send("getDiagnostics"),
    send("search", { q: searchEl.value.trim(), limit: 8 }),
  ]);

  setStatus(status?.state || "idle");
  updateStats(stats || {});
  diagnosticsEl.textContent = diagnostics?.extraction || diagnostics?.tab || "Open a LinkedIn page, then start collection.";
  renderResults(results || []);
}

async function setCollectionState(action) {
  await send(action);
  await refresh();
}

document.getElementById("start").addEventListener("click", () => setCollectionState("start"));
document.getElementById("stop").addEventListener("click", () => setCollectionState("stop"));
document.getElementById("pause").addEventListener("click", () => setCollectionState("pause"));
document.getElementById("resume").addEventListener("click", () => setCollectionState("resume"));
document.getElementById("dashboard").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("src/dashboard.html") });
});
document.getElementById("export").addEventListener("click", () => send("exportCsv"));
searchEl.addEventListener("input", refresh);

refresh();
setInterval(refresh, 3000);
