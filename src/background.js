const DB_NAME = "lic-db";
const DB_VERSION = 2;
const DATA_STORES = ["contacts", "companies", "jobs", "posts", "emails"];
const STATE_KEY = "collectionState";
const DIAGNOSTICS_KEY = "diagnostics";

let dbPromise;

function openDb() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      DATA_STORES.forEach((storeName) => {
        if (!db.objectStoreNames.contains(storeName)) {
          const store = db.createObjectStore(storeName, { keyPath: "id" });
          store.createIndex("timestamp", "timestamp");
          store.createIndex("dedupe_key", "dedupe_key");
        }
      });

      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return dbPromise;
}

async function tx(storeName, mode, fn) {
  const db = await openDb();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const store = transaction.objectStore(storeName);
    const result = fn(store);

    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getAll(storeName) {
  return tx(storeName, "readonly", (store) => requestToPromise(store.getAll()));
}

async function putRecord(storeName, record) {
  return tx(storeName, "readwrite", (store) => store.put(record));
}

async function deleteRecord(storeName, id) {
  return tx(storeName, "readwrite", (store) => store.delete(id));
}

async function clearStore(storeName) {
  return tx(storeName, "readwrite", (store) => store.clear());
}

async function getMeta(key, fallback = null) {
  const record = await tx("meta", "readonly", (store) => requestToPromise(store.get(key)));
  return record ? record.value : fallback;
}

async function setMeta(key, value) {
  return tx("meta", "readwrite", (store) => store.put({ key, value }));
}

function nowIso() {
  return new Date().toISOString();
}

function normalize(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(value);
    url.hash = "";
    url.search = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return normalize(value);
  }
}

function slug(value) {
  return normalize(value).toLowerCase();
}

function recordId(type, dedupeKey) {
  const raw = `${type}:${dedupeKey || crypto.randomUUID()}`;
  let hash = 0;
  for (let i = 0; i < raw.length; i += 1) {
    hash = (hash << 5) - hash + raw.charCodeAt(i);
    hash |= 0;
  }
  return `${type}-${Math.abs(hash)}`;
}

function dedupeFor(type, record) {
  if (type === "contacts") {
    if (record.linkedin_url) return `url:${record.linkedin_url}`;
    if (record.name && record.company) return `name_company:${slug(record.name)}:${slug(record.company)}`;
  }

  if (type === "companies") {
    if (record.linkedin_url) return `url:${record.linkedin_url}`;
    if (record.website) return `website:${slug(record.website)}`;
    if (record.company_name) return `company:${slug(record.company_name)}`;
  }

  if (type === "jobs") {
    if (record.url) return `url:${record.url}`;
    if (record.title && record.company) return `job:${slug(record.title)}:${slug(record.company)}`;
  }

  if (type === "posts") {
    if (record.url) return `url:${record.url}`;
    if (record.author && record.content) return `post:${slug(record.author)}:${slug(record.content).slice(0, 90)}`;
  }

  if (type === "emails") {
    if (record.email && record.source_linkedin_url) return `email_source:${slug(record.email)}:${record.source_linkedin_url}:${slug(record.source_context).slice(0, 80)}`;
    if (record.email && record.source_url) return `email_source:${slug(record.email)}:${record.source_url}:${slug(record.source_context).slice(0, 80)}`;
    if (record.email) return `email:${slug(record.email)}`;
  }

  return `fallback:${crypto.randomUUID()}`;
}

function cleanRecord(type, raw) {
  const timestamp = raw.timestamp || nowIso();
  const base = {
    notes: normalize(raw.notes),
    tags: Array.isArray(raw.tags) ? raw.tags.map(normalize).filter(Boolean) : [],
    timestamp,
    updated_at: nowIso(),
  };

  if (type === "contacts") {
    return {
      ...base,
      name: normalize(raw.name),
      headline: normalize(raw.headline),
      company: normalize(raw.company),
      location: normalize(raw.location),
      email: normalize(raw.email),
      phone: normalize(raw.phone),
      website: normalize(raw.website),
      about: normalize(raw.about),
      linkedin_url: normalizeUrl(raw.linkedin_url),
    };
  }

  if (type === "companies") {
    return {
      ...base,
      company_name: normalize(raw.company_name),
      industry: normalize(raw.industry),
      headquarters: normalize(raw.headquarters),
      website: normalize(raw.website),
      size: normalize(raw.size),
      followers: normalize(raw.followers),
      description: normalize(raw.description),
      linkedin_url: normalizeUrl(raw.linkedin_url),
    };
  }

  if (type === "jobs") {
    return {
      ...base,
      title: normalize(raw.title),
      company: normalize(raw.company),
      location: normalize(raw.location),
      employment_type: normalize(raw.employment_type),
      salary: normalize(raw.salary),
      date_posted: normalize(raw.date_posted),
      url: normalizeUrl(raw.url),
    };
  }

  if (type === "emails") {
    return {
      ...base,
      email: normalize(raw.email).toLowerCase(),
      source_type: normalize(raw.source_type),
      source_title: normalize(raw.source_title),
      source_context: normalize(raw.source_context),
      source_url: normalizeUrl(raw.source_url),
      source_linkedin_url: normalizeUrl(raw.source_linkedin_url),
      destination: normalize(raw.destination),
      destination_url: normalizeUrl(raw.destination_url),
      related_name: normalize(raw.related_name),
      related_company: normalize(raw.related_company),
      page_title: normalize(raw.page_title),
    };
  }

  return {
    ...base,
    author: normalize(raw.author),
    company: normalize(raw.company),
    content: normalize(raw.content),
    url: normalizeUrl(raw.url),
    like_count: normalize(raw.like_count),
    comment_count: normalize(raw.comment_count),
  };
}

function isValidRecord(type, record) {
  if (type === "contacts") return Boolean(record.name && record.linkedin_url);
  if (type === "companies") return Boolean(record.company_name && record.linkedin_url);
  if (type === "jobs") return Boolean(record.title && record.company && record.url);
  if (type === "posts") return Boolean(record.author && record.content);
  if (type === "emails") return Boolean(record.email && record.source_url);
  return false;
}

function missingRequiredFields(type, record) {
  const requirements = {
    contacts: ["name", "linkedin_url"],
    companies: ["company_name", "linkedin_url"],
    jobs: ["title", "company", "url"],
    posts: ["author", "content"],
    emails: ["email", "source_url"],
  };

  return (requirements[type] || []).filter((field) => !record[field]);
}

async function findExisting(storeName, dedupeKey) {
  const records = await getAll(storeName);
  return records.find((record) => record.dedupe_key === dedupeKey) || null;
}

async function upsert(storeName, rawRecord) {
  const cleaned = cleanRecord(storeName, rawRecord);
  if (!isValidRecord(storeName, cleaned)) {
    return {
      saved: false,
      reason: "missing_required_fields",
      type: storeName,
      missing: missingRequiredFields(storeName, cleaned),
      preview: {
        name: cleaned.name,
        company_name: cleaned.company_name,
        title: cleaned.title,
        author: cleaned.author,
        email: cleaned.email,
        url: cleaned.linkedin_url || cleaned.url,
      },
    };
  }

  const dedupeKey = dedupeFor(storeName, cleaned);
  const existing = await findExisting(storeName, dedupeKey);
  const merged = {
    ...(existing || {}),
    ...cleaned,
    id: existing?.id || recordId(storeName, dedupeKey),
    dedupe_key: dedupeKey,
    duplicate_count: existing ? (existing.duplicate_count || 0) + 1 : 0,
    timestamp: existing?.timestamp || cleaned.timestamp,
  };

  await putRecord(storeName, merged);
  return { saved: true, record: merged, duplicate: Boolean(existing) };
}

function withType(storeName, record) {
  return { ...record, type: storeName };
}

async function allTypedRecords() {
  const grouped = await Promise.all(DATA_STORES.map(async (store) => (await getAll(store)).map((r) => withType(store, r))));
  return grouped.flat().sort((a, b) => String(b.updated_at || b.timestamp).localeCompare(String(a.updated_at || a.timestamp)));
}

function searchableText(record) {
  return [
    record.type,
    record.name,
    record.company_name,
    record.company,
    record.title,
    record.author,
    record.headline,
    record.email,
    record.source_type,
    record.source_title,
    record.source_context,
    record.source_url,
    record.destination,
    record.destination_url,
    record.related_name,
    record.related_company,
    record.website,
    record.location,
    record.industry,
    record.content,
    record.notes,
    ...(record.tags || []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

async function searchRecords(q = "", limit = 100, type = "all") {
  const query = q.trim().toLowerCase();
  const records = await allTypedRecords();
  const filteredByType = type === "all" ? records : records.filter((record) => record.type === type);
  const matches = query ? filteredByType.filter((record) => searchableText(record).includes(query)) : filteredByType;
  return matches.slice(0, limit);
}

async function getStats() {
  const grouped = await Promise.all(DATA_STORES.map((store) => getAll(store)));
  const stats = Object.fromEntries(DATA_STORES.map((store, index) => [store, grouped[index].length]));
  stats.duplicates = grouped.flat().reduce((sum, record) => sum + (record.duplicate_count || 0), 0);
  return stats;
}

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function startOfWeek(date) {
  const copy = new Date(date);
  const day = copy.getDay();
  copy.setDate(copy.getDate() - day);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

async function getAnalytics() {
  const records = await allTypedRecords();
  const today = new Date();
  const weekStart = startOfWeek(today);
  const stats = await getStats();

  const byMonth = {};
  const companiesByIndustry = {};
  const jobsByLocation = {};
  const activity = {};

  records.forEach((record) => {
    const date = new Date(record.timestamp);
    const monthKey = Number.isNaN(date.valueOf()) ? "Unknown" : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const dayKey = Number.isNaN(date.valueOf()) ? "Unknown" : date.toISOString().slice(0, 10);
    activity[dayKey] = (activity[dayKey] || 0) + 1;

    if (record.type === "contacts") byMonth[monthKey] = (byMonth[monthKey] || 0) + 1;
    if (record.type === "companies") {
      const key = record.industry || "Unknown";
      companiesByIndustry[key] = (companiesByIndustry[key] || 0) + 1;
    }
    if (record.type === "jobs") {
      const key = record.location || "Unknown";
      jobsByLocation[key] = (jobsByLocation[key] || 0) + 1;
    }
  });

  return {
    ...stats,
    total: records.length,
    newToday: records.filter((record) => sameDay(new Date(record.timestamp), today)).length,
    newThisWeek: records.filter((record) => new Date(record.timestamp) >= weekStart).length,
    byMonth,
    companiesByIndustry,
    jobsByLocation,
    activity,
  };
}

function csvEscape(value) {
  const raw = Array.isArray(value) ? value.join("; ") : value ?? "";
  const text = String(raw).replace(/\r?\n/g, " ");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

async function exportCsv() {
  const records = await allTypedRecords();
  const columns = [
    "type",
    "name",
    "headline",
    "company",
    "company_name",
    "title",
    "author",
    "location",
    "industry",
    "email",
    "phone",
    "website",
    "linkedin_url",
    "url",
    "content",
    "notes",
    "tags",
    "timestamp",
    "updated_at",
    "source_type",
    "source_title",
    "source_context",
    "source_url",
    "source_linkedin_url",
    "destination",
    "destination_url",
    "related_name",
    "related_company",
    "page_title",
  ];
  const csv = [columns.join(","), ...records.map((record) => columns.map((column) => csvEscape(record[column])).join(","))].join("\n");
  const url = `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;

  await chrome.downloads.download({
    url,
    filename: `linkedin-intelligence-${new Date().toISOString().slice(0, 10)}.csv`,
    saveAs: true,
  });
}

async function getState() {
  return { state: await getMeta(STATE_KEY, "idle") };
}

async function setState(state) {
  await setMeta(STATE_KEY, state);
  return { state };
}

async function setDiagnostics(patch) {
  const current = await getMeta(DIAGNOSTICS_KEY, {});
  const next = { ...current, ...patch, updated_at: nowIso() };
  await setMeta(DIAGNOSTICS_KEY, next);
  return next;
}

async function getDiagnostics() {
  return getMeta(DIAGNOSTICS_KEY, {});
}

async function injectIntoActiveLinkedInTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    await setDiagnostics({ tab: "No active browser tab found." });
    return { ok: false, reason: "no_active_tab" };
  }

  if (!/^https:\/\/([^.]+\.)?linkedin\.com\//i.test(tab.url || "")) {
    await setDiagnostics({ tab: "Active tab is not a LinkedIn page.", active_url: tab.url || "" });
    return { ok: false, reason: "not_linkedin", url: tab.url || "" };
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["src/contentScript.js"],
    });
    await chrome.tabs.sendMessage(tab.id, { action: "forceCollect" });
    await setDiagnostics({ tab: "Content script active on LinkedIn tab.", active_url: tab.url || "" });
    return { ok: true };
  } catch (error) {
    await setDiagnostics({ tab: `Could not inject content script: ${error.message}`, active_url: tab.url || "" });
    return { ok: false, reason: "inject_failed", error: error.message };
  }
}

async function resetDatabase() {
  await Promise.all(DATA_STORES.map(clearStore));
  return true;
}

async function handleMessage(message) {
  switch (message.action) {
    case "start": {
      const state = await setState("collecting");
      const injection = await injectIntoActiveLinkedInTab();
      return { ...state, injection };
    }
    case "stop":
      return setState("idle");
    case "pause":
      return setState("paused");
    case "resume": {
      const state = await setState("collecting");
      const injection = await injectIntoActiveLinkedInTab();
      return { ...state, injection };
    }
    case "getStatus":
      return getState();
    case "getDiagnostics":
      return getDiagnostics();
    case "collectRecords": {
      const status = await getState();
      if (status.state !== "collecting") return { saved: 0, skipped: true };
      const records = Array.isArray(message.records) ? message.records : [];
      const results = [];
      for (const item of records) {
        if (DATA_STORES.includes(item.type)) {
          results.push(await upsert(item.type, item.record || {}));
        }
      }
      const saved = results.filter((result) => result.saved).length;
      const rejected = results.filter((result) => !result.saved).length;
      await setDiagnostics({
        extraction: `Received ${records.length} visible item(s), saved ${saved}, rejected ${rejected}.`,
        page: message.page || null,
        last_rejections: results.filter((result) => !result.saved).map((result) => result.reason).slice(0, 5),
        rejection_details: results.filter((result) => !result.saved).slice(0, 5),
      });
      return { saved, results };
    }
    case "getStats":
      return getStats();
    case "getAnalytics":
      return getAnalytics();
    case "search":
      return searchRecords(message.q || "", message.limit || 100, message.type || "all");
    case "updateRecord": {
      if (!DATA_STORES.includes(message.type) || !message.id) return { ok: false };
      const records = await getAll(message.type);
      const existing = records.find((record) => record.id === message.id);
      if (!existing) return { ok: false };
      const updated = {
        ...existing,
        notes: normalize(message.notes),
        tags: String(message.tags || "")
          .split(",")
          .map(normalize)
          .filter(Boolean),
        updated_at: nowIso(),
      };
      await putRecord(message.type, updated);
      return { ok: true, record: withType(message.type, updated) };
    }
    case "deleteRecord":
      if (!DATA_STORES.includes(message.type) || !message.id) return { ok: false };
      await deleteRecord(message.type, message.id);
      return { ok: true };
    case "resetDatabase":
      await resetDatabase();
      return { ok: true };
    case "exportCsv":
      await exportCsv();
      return { ok: true };
    default:
      return { ok: false, error: "unknown_action" };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message)
    .then(sendResponse)
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});
