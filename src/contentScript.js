if (!globalThis.__licContentScriptLoaded) {
globalThis.__licContentScriptLoaded = true;

let lastUrl = location.href;
let extractionTimer = null;

function text(selector, root = document) {
  return root.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim() || "";
}

function visibleText(selector, root = document) {
  const element = root.querySelector(selector);
  if (!element) return "";
  const style = getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden") return "";
  return element.textContent.replace(/\s+/g, " ").trim();
}

function absoluteUrl(value) {
  if (!value) return "";
  try {
    return new URL(value, location.origin).toString();
  } catch {
    return "";
  }
}

function canonicalUrl() {
  const canonical = document.querySelector('link[rel="canonical"]')?.href;
  const url = canonical || location.href;
  const clean = new URL(url);
  clean.search = "";
  clean.hash = "";
  return clean.toString().replace(/\/$/, "");
}

function meta(name) {
  return (
    document.querySelector(`meta[property="${name}"]`)?.content ||
    document.querySelector(`meta[name="${name}"]`)?.content ||
    ""
  ).trim();
}

function pageTitleName() {
  return document.title
    .replace(/\s*\|\s*LinkedIn.*$/i, "")
    .replace(/\s*-\s*LinkedIn.*$/i, "")
    .replace(/^.*?:\s*/, "")
    .trim();
}

function firstVisibleText(selectors, root = document) {
  for (const selector of selectors) {
    const value = visibleText(selector, root);
    if (value) return value;
  }
  return "";
}

function nearbyText(labels) {
  const normalizedLabels = labels.map((label) => label.toLowerCase());
  const nodes = Array.from(document.querySelectorAll("dt, h2, h3, span, div, section"));
  for (const node of nodes) {
    const content = node.textContent.replace(/\s+/g, " ").trim();
    if (!content || content.length > 90) continue;
    if (normalizedLabels.some((label) => content.toLowerCase() === label || content.toLowerCase().includes(label))) {
      const next = node.nextElementSibling?.textContent?.replace(/\s+/g, " ").trim();
      if (next && next.length < 180) return next;
    }
  }
  return "";
}

function extractEmail() {
  const match = document.body.innerText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return match ? match[0] : "";
}

function emailMatches(value) {
  return Array.from(
    new Set((value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || []).map((email) => email.toLowerCase())),
  );
}

function contextAroundEmail(textValue, email) {
  const cleaned = textValue.replace(/\s+/g, " ").trim();
  const index = cleaned.toLowerCase().indexOf(email.toLowerCase());
  if (index < 0) return cleaned.slice(0, 240);
  return cleaned.slice(Math.max(0, index - 110), Math.min(cleaned.length, index + email.length + 110));
}

function nearestLinkedInUrl(root) {
  const link =
    root.querySelector('a[href*="/in/"]') ||
    root.querySelector('a[href*="/company/"]') ||
    root.querySelector('a[href*="/feed/update/"]') ||
    root.querySelector('a[href*="/jobs/view/"]');
  return absoluteUrl(link?.href || "") || canonicalUrl();
}

function mailtoFor(root, email) {
  const link = Array.from(root.querySelectorAll('a[href^="mailto:"]')).find((anchor) =>
    anchor.href.toLowerCase().includes(email.toLowerCase()),
  );
  return link?.href || `mailto:${email}`;
}

function extractPhone() {
  const match = document.body.innerText.match(/(?:\+?\d[\d\s().-]{7,}\d)/);
  return match ? match[0].trim() : "";
}

function extractProfile() {
  if (!/\/in\/|\/pub\//.test(location.pathname)) return null;

  const name =
    text("main h1") ||
    meta("og:title").replace(/\s+\|.*$/, "") ||
    pageTitleName();
  const headline =
    firstVisibleText([
      "main .text-body-medium",
      "main [data-generated-suggestion-target]",
      "main .pv-text-details__left-panel .text-body-medium",
      "main section:first-of-type div.text-body-medium",
    ]) ||
    meta("og:description")
      .replace(/^View\s+/i, "")
      .replace(/\s+profile on LinkedIn.*$/i, "");
  const locationText =
    visibleText("main .text-body-small.inline") ||
    Array.from(document.querySelectorAll("main span.text-body-small"))
      .map((node) => node.textContent.replace(/\s+/g, " ").trim())
      .find((value) => value && !/contact info/i.test(value)) ||
    "";
  const company =
    document.querySelector('main a[href*="/company/"]')?.textContent?.replace(/\s+/g, " ").trim() ||
    "";

  return {
    type: "contacts",
    record: {
      name,
      headline,
      company,
      location: locationText,
      email: extractEmail(),
      phone: extractPhone(),
      website: document.querySelector('main a[href^="http"]:not([href*="linkedin.com"])')?.href || "",
      about: nearbyText(["about"]),
      linkedin_url: canonicalUrl(),
      timestamp: new Date().toISOString(),
    },
  };
}

function extractCompany() {
  if (!/\/company\//.test(location.pathname)) return null;

  const companyName = text("main h1") || meta("og:title").replace(/\s+\|.*$/, "");
  return {
    type: "companies",
    record: {
      company_name: companyName,
      industry: nearbyText(["industry"]),
      headquarters: nearbyText(["headquarters"]),
      website: document.querySelector('main a[href^="http"]:not([href*="linkedin.com"])')?.href || "",
      size: nearbyText(["company size"]),
      followers:
        Array.from(document.querySelectorAll("main *"))
          .map((node) => node.textContent.replace(/\s+/g, " ").trim())
          .find((value) => /\bfollowers\b/i.test(value) && value.length < 80) || "",
      description: meta("og:description") || nearbyText(["overview", "about"]),
      linkedin_url: canonicalUrl(),
      timestamp: new Date().toISOString(),
    },
  };
}

function extractJob() {
  if (!/\/jobs\/view\//.test(location.pathname)) return null;

  return {
    type: "jobs",
    record: {
      title: text("main h1") || meta("og:title").replace(/\s+\|.*$/, ""),
      company: visibleText('main a[href*="/company/"]') || visibleText(".job-details-jobs-unified-top-card__company-name"),
      location:
        visibleText(".job-details-jobs-unified-top-card__primary-description-container span") ||
        nearbyText(["location"]),
      employment_type: nearbyText(["employment type", "job type"]),
      salary: nearbyText(["salary", "compensation"]),
      date_posted: nearbyText(["posted"]),
      url: canonicalUrl(),
      timestamp: new Date().toISOString(),
    },
  };
}

function extractVisiblePosts() {
  const postRoots = Array.from(
    document.querySelectorAll(
      'div.feed-shared-update-v2, article, div.occludable-update, div[data-urn*="activity"], div[data-id*="activity"]',
    ),
  ).slice(0, 12);

  return postRoots
    .map((root) => {
      const author =
        firstVisibleText(
          [
            ".update-components-actor__name",
            ".feed-shared-actor__name",
            '[data-test-id="actor-name"]',
            'a[href*="/in/"] span[aria-hidden="true"]',
            'a[href*="/company/"] span[aria-hidden="true"]',
          ],
          root,
        );
      const content =
        firstVisibleText(
          [
            ".feed-shared-update-v2__description",
            ".update-components-text",
            ".break-words",
            ".feed-shared-inline-show-more-text",
            "[dir='ltr']",
          ],
          root,
        );
      const link =
        root.querySelector('a[href*="/feed/update/"]')?.href ||
        root.querySelector('a[href*="activity-"]')?.href ||
        "";

      if (!author || !content || content.length < 20) return null;

      return {
        type: "posts",
        record: {
          author,
          company: visibleText(".update-components-actor__description", root),
          content,
          url: absoluteUrl(link) || canonicalUrl(),
          like_count: visibleText("[aria-label*='reaction']", root),
          comment_count: visibleText("[aria-label*='comment']", root),
          timestamp: new Date().toISOString(),
        },
      };
    })
    .filter(Boolean);
}

function sourceTypeFor(root) {
  if (/\/in\/|\/pub\//.test(location.pathname)) return "profile";
  if (/\/company\//.test(location.pathname)) return "company";
  if (/\/jobs\/view\//.test(location.pathname)) return "job";
  if (root.closest('div.feed-shared-update-v2, article, div.occludable-update, div[data-urn*="activity"], div[data-id*="activity"]')) {
    return "post";
  }
  return "page";
}

function sourceTitleFor(root) {
  const post = root.closest('div.feed-shared-update-v2, article, div.occludable-update, div[data-urn*="activity"], div[data-id*="activity"]');
  if (post) {
    return (
      firstVisibleText(
        [
          ".update-components-actor__name",
          ".feed-shared-actor__name",
          '[data-test-id="actor-name"]',
          'a[href*="/in/"] span[aria-hidden="true"]',
          'a[href*="/company/"] span[aria-hidden="true"]',
        ],
        post,
      ) || pageTitleName()
    );
  }
  return text("main h1") || text("h1") || pageTitleName();
}

function extractVisibleEmails() {
  const postRoots = Array.from(
    document.querySelectorAll('div.feed-shared-update-v2, article, div.occludable-update, div[data-urn*="activity"], div[data-id*="activity"]'),
  );
  const contactRoots = Array.from(document.querySelectorAll('section[aria-label*="Contact"]'));
  const pageRoots = postRoots.length ? [] : Array.from(document.querySelectorAll("main"));
  const roots = [...contactRoots, ...postRoots, ...pageRoots];
  const scanRoots = roots.length ? roots : [document.body];
  const found = new Map();

  scanRoots.forEach((root) => {
    const bodyText = root.innerText || root.textContent || "";
    emailMatches(bodyText).forEach((email) => {
      const sourceType = sourceTypeFor(root);
      const sourceTitle = sourceTitleFor(root);
      const sourceContext = contextAroundEmail(bodyText, email);
      const key = `${email}|${sourceType}|${sourceTitle}|${canonicalUrl()}|${sourceContext.slice(0, 80)}`;

      if (!found.has(key)) {
        found.set(key, {
          type: "emails",
          record: {
            email,
            source_type: sourceType,
            source_title: sourceTitle,
            source_context: sourceContext,
            source_url: canonicalUrl(),
            source_linkedin_url: nearestLinkedInUrl(root),
            destination: email,
            destination_url: mailtoFor(root, email),
            related_name: sourceType === "profile" ? sourceTitle : "",
            related_company: sourceType === "company" ? sourceTitle : "",
            page_title: document.title,
            timestamp: new Date().toISOString(),
          },
        });
      }
    });
  });

  return Array.from(found.values()).slice(0, 50);
}

async function getStatus() {
  try {
    return await chrome.runtime.sendMessage({ action: "getStatus" });
  } catch {
    return { state: "idle" };
  }
}

async function collectVisibleRecords() {
  const status = await getStatus();
  if (status?.state !== "collecting") return;

  const records = [extractProfile(), extractCompany(), extractJob(), ...extractVisiblePosts(), ...extractVisibleEmails()].filter(Boolean);
  chrome.runtime.sendMessage({
    action: "collectRecords",
    records,
    page: {
      url: location.href,
      path: location.pathname,
      title: document.title,
      h1: text("main h1") || text("h1"),
      post_candidates: document.querySelectorAll(
        'div.feed-shared-update-v2, article, div.occludable-update, div[data-urn*="activity"], div[data-id*="activity"]',
      ).length,
      email_candidates: emailMatches(document.body.innerText || "").length,
    },
  });
}

function scheduleExtraction(delay = 600) {
  clearTimeout(extractionTimer);
  extractionTimer = setTimeout(collectVisibleRecords, delay);
}

const observer = new MutationObserver(() => {
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    scheduleExtraction(1000);
    return;
  }
  scheduleExtraction();
});

observer.observe(document.documentElement, { childList: true, subtree: true });
scheduleExtraction(1200);
setInterval(scheduleExtraction, 5000);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "forceCollect") {
    collectVisibleRecords().then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});
}
