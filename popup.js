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
let latest = null;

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

function remember(enabled, width) {
  latest = { enabled, width: clamp(width), at: Date.now() };
  chrome.storage.local.set(latest);
  return latest;
}

async function push(next) {
  try {
    const res = await chrome.runtime.sendMessage({ type: "gwa-push", ...next });
    status.textContent = res && res.applied ? "Applied to this chat." : "Open a grok.com chat to apply.";
  } catch {
    status.textContent = "Open a grok.com chat to apply.";
  }
}

function flush() {
  if (!latest) return;
  const next = latest;
  clearTimeout(pushTimer);
  pushTimer = 0;
  push(next);
}

function queue(enabled, width) {
  const nextWidth = clamp(width);
  paint(enabled, nextWidth);
  remember(enabled, nextWidth);
  clearTimeout(pushTimer);
  pushTimer = setTimeout(flush, 16);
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

window.addEventListener("pagehide", flush);
