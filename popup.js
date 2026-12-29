const MIN = 40;
const MAX = 100;
const DEFAULTS = { enabled: true, width: 100 };

const enabledInput = document.getElementById("enabled");
const switchLabel = document.getElementById("switch-label");
const widthInput = document.getElementById("width");
const percentInput = document.getElementById("percent");
const presets = document.querySelectorAll("[data-width]");

let pushTimer = 0;
let latest = null;

function clamp(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 100;
  return Math.min(MAX, Math.max(MIN, n));
}

function paint(enabled, width) {
  enabledInput.checked = enabled;
  switchLabel.textContent = enabled ? "Enabled" : "Disabled";
  widthInput.value = String(width);
  widthInput.disabled = !enabled;
  if (document.activeElement !== percentInput) percentInput.value = String(width);
  percentInput.disabled = !enabled;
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
    await chrome.runtime.sendMessage({ type: "gwa-push", ...next });
  } catch {}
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

function typedWidth() {
  const raw = percentInput.value.trim().replace(/%/g, "");
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? n : null;
}

function applyTyped(commit) {
  const n = typedWidth();
  if (n === null) {
    if (commit) paint(enabledInput.checked, clamp(widthInput.value));
    return;
  }
  if (!commit && (n < MIN || n > MAX)) return;
  queue(enabledInput.checked, n);
}

percentInput.addEventListener("focus", () => {
  percentInput.select();
});

percentInput.addEventListener("input", () => {
  const cleaned = percentInput.value.replace(/\D/g, "").slice(0, 3);
  if (cleaned !== percentInput.value) percentInput.value = cleaned;
  applyTyped(false);
});

percentInput.addEventListener("blur", () => {
  applyTyped(true);
});

percentInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    percentInput.blur();
  } else if (event.key === "Escape") {
    event.preventDefault();
    percentInput.value = widthInput.value;
    percentInput.blur();
  }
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
