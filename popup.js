const MIN = 40;
const MAX = 100;
const DEFAULTS = { enabled: true, width: 100 };

const enabledInput = document.getElementById("enabled");
const switchLabel = document.getElementById("switch-label");
const widthInput = document.getElementById("width");
const readout = document.getElementById("readout");
const hint = document.getElementById("hint");
const status = document.getElementById("status");
const presets = document.querySelectorAll("[data-width]");

let pushTimer = 0;

function clamp(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 100;
  return Math.min(MAX, Math.max(MIN, n));
}

function insetText(width) {
  if (width >= 100) return "Full width of the chat section.";
  const inset = (100 - width) / 2;
  const label = Number.isInteger(inset) ? String(inset) : inset.toFixed(1);
  return label + "% in from the left and right.";
}

function paint(enabled, width) {
  enabledInput.checked = enabled;
  switchLabel.textContent = enabled ? "On" : "Off";
  widthInput.value = String(width);
  widthInput.disabled = !enabled;
  readout.textContent = width + "%";
  hint.textContent = insetText(width);
  document.body.dataset.off = enabled ? "0" : "1";
  presets.forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.width === String(width) ? "true" : "false");
    button.disabled = !enabled;
  });
}

function isGrok(url) {
  try {
    const host = new URL(url).hostname;
    return host === "grok.com" || host === "www.grok.com";
  } catch {
    return false;
  }
}

async function push(enabled, width) {
  const next = { enabled, width: clamp(width) };
  await chrome.storage.local.set(next);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id || !isGrok(tab.url || "")) {
    status.textContent = "Open a grok.com chat to apply.";
    return;
  }
  const message = { type: "gwa-apply", ...next };
  try {
    await chrome.tabs.sendMessage(tab.id, message);
  } catch {
    await chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ["content.css"] });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    await chrome.tabs.sendMessage(tab.id, message);
  }
  status.textContent = "Applied to this chat.";
}

function queue(enabled, width) {
  const nextWidth = clamp(width);
  paint(enabled, nextWidth);
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    push(enabled, nextWidth);
  }, 40);
}

enabledInput.addEventListener("change", () => {
  queue(enabledInput.checked, widthInput.value);
});

widthInput.addEventListener("input", () => {
  queue(true, widthInput.value);
});

presets.forEach((button) => {
  button.addEventListener("click", () => {
    queue(true, button.dataset.width);
  });
});

chrome.storage.local.get(DEFAULTS, (stored) => {
  paint(stored.enabled !== false, clamp(stored.width ?? 100));
});
