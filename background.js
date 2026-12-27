const URLS = ["https://grok.com/*", "https://www.grok.com/*"];

async function deliver(tabId, message) {
  try {
    const res = await chrome.tabs.sendMessage(tabId, message);
    if (res && res.ok) return true;
  } catch {
    // Tab has no live content script yet.
  }
  try {
    await chrome.scripting.insertCSS({ target: { tabId }, files: ["content.css"] });
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
    const res = await chrome.tabs.sendMessage(tabId, message);
    return !!(res && res.ok);
  } catch {
    return false;
  }
}

async function broadcast(message) {
  const tabs = await chrome.tabs.query({ url: URLS });
  const results = await Promise.all(tabs.map((tab) => (tab.id ? deliver(tab.id, message) : false)));
  return results.filter(Boolean).length;
}

let busy = false;
let dirty = false;

async function pushLatest() {
  if (busy) {
    dirty = true;
    return 0;
  }
  busy = true;
  let applied = 0;
  try {
    do {
      dirty = false;
      const stored = await chrome.storage.local.get({ enabled: true, width: 100, at: 0 });
      applied = await broadcast({
        type: "gwa-apply",
        enabled: stored.enabled !== false,
        width: stored.width,
        at: stored.at || 0,
      });
    } while (dirty);
  } finally {
    busy = false;
  }
  return applied;
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (!changes.enabled && !changes.width && !changes.at) return;
  pushLatest();
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== "gwa-push") return;
  pushLatest().then(
    (applied) => sendResponse({ ok: true, applied }),
    () => sendResponse({ ok: false, applied: 0 })
  );
  return true;
});

chrome.runtime.onInstalled.addListener(() => {
  pushLatest();
});
