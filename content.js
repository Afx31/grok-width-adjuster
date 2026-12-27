(() => {
  if (globalThis.__gwaLoaded) return;
  globalThis.__gwaLoaded = true;

  const MIN = 40;
  const MAX = 100;

  let state = { enabled: true, width: 100 };
  let stamp = 0;
  let timer = 0;
  let applying = false;
  let pending = false;
  const watched = new WeakSet();
  const shells = new WeakSet();
  const ro = new ResizeObserver(() => schedule());

  function clamp(value) {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return 100;
    return Math.min(MAX, Math.max(MIN, n));
  }

  function tokenPx() {
    const shell = document.querySelector("[data-chat-width]");
    if (!shell) return 800;
    const raw = shell.style.getPropertyValue("--grok-page-max-width").trim();
    const n = parseFloat(raw);
    if (Number.isFinite(n) && raw.endsWith("px") && !shell.style.getPropertyPriority("--grok-page-max-width")) return n;
    const fallback = shell.getAttribute("data-gwa-token");
    if (fallback) return parseFloat(fallback) || 800;
    return 800;
  }

  function liveCss(px) {
    let tag = document.getElementById("gwa-live");
    if (!px) {
      if (tag) tag.textContent = "";
      return;
    }
    if (!tag) {
      tag = document.createElement("style");
      tag.id = "gwa-live";
      (document.head || document.documentElement).appendChild(tag);
    }
    const rule =
      'html[data-gwa="on"],html[data-gwa="on"] [data-chat-width],html[data-gwa="on"] [data-chat-width] *,html[data-gwa="on"] #grok-content-area,html[data-gwa="on"] #grok-content-area *,html[data-gwa="on"] .gwa-root,html[data-gwa="on"] .gwa-root *{--grok-page-max-width:' +
      px +
      "px !important;--gwa-px:" +
      px +
      "px !important}";
    if (tag.textContent !== rule) tag.textContent = rule;
  }

  function watchShell(shell) {
    if (shells.has(shell)) return;
    shells.add(shell);
    new MutationObserver(() => schedule()).observe(shell, {
      attributes: true,
      attributeFilter: ["style"],
    });
  }

  function rememberToken() {
    const shell = document.querySelector("[data-chat-width]");
    if (!shell || shell.hasAttribute("data-gwa-token")) return;
    const raw = shell.style.getPropertyValue("--grok-page-max-width").trim();
    const n = parseFloat(raw);
    if (Number.isFinite(n) && raw.endsWith("px")) shell.setAttribute("data-gwa-token", String(n));
  }

  function roots() {
    const found = [];
    const main = document.getElementById("grok-content-area");
    if (main) found.push(main);
    const composer = document.querySelector("[data-composer]");
    if (composer && (!main || !main.contains(composer))) {
      const host = composer.closest("main, [role='main'], section") || composer.parentElement;
      if (host && !found.includes(host)) found.push(host);
    }
    return found;
  }

  function innerWidth(area) {
    const cs = getComputedStyle(area);
    const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    return Math.max(0, area.clientWidth - pad);
  }

  function watch(area) {
    if (watched.has(area)) return;
    watched.add(area);
    ro.observe(area);
  }

  function clearMarks() {
    document.querySelectorAll("[data-gwa-col], [data-gwa-bubble], .gwa-root").forEach((el) => {
      el.removeAttribute("data-gwa-col");
      el.removeAttribute("data-gwa-bubble");
      el.classList.remove("gwa-root");
      el.style.removeProperty("--gwa-px");
    });
  }

  function isSkipped(el) {
    if (!el || el.nodeType !== 1) return true;
    const tag = el.tagName;
    if (
      tag === "TEXTAREA" ||
      tag === "INPUT" ||
      tag === "BUTTON" ||
      tag === "IMG" ||
      tag === "SVG" ||
      tag === "VIDEO" ||
      tag === "CANVAS" ||
      tag === "PICTURE"
    ) {
      return true;
    }
    if (el.closest("header, nav, footer, [role='dialog']")) return true;
    return false;
  }

  function metrics(el) {
    const cs = getComputedStyle(el);
    if (
      cs.display === "none" ||
      cs.display === "inline" ||
      cs.display === "contents" ||
      cs.visibility === "hidden"
    ) {
      return null;
    }
    if (cs.position === "fixed" || cs.position === "absolute") return null;
    const parent = el.parentElement;
    if (!parent) return null;
    const parentW = parent.clientWidth;
    if (parentW < 200) return null;
    const cap = cs.maxWidth.endsWith("px") ? parseFloat(cs.maxWidth) : NaN;
    const rect = el.getBoundingClientRect();
    return { parentW, cap, rect };
  }

  function near(a, b, tol) {
    return Math.abs(a - b) <= tol;
  }

  function unsafeToCenter(el, rect, parentW) {
    const parent = el.parentElement;
    if (!parent) return false;
    const cs = getComputedStyle(parent);
    if (cs.display !== "flex" && cs.display !== "inline-flex") return false;
    if (cs.flexDirection.startsWith("column")) return false;
    return !(rect.height > 180 && rect.width > parentW * 0.55);
  }

  function markColumns(area, pct, token) {
    const px = parseFloat(getComputedStyle(area).getPropertyValue("--gwa-px")) || 0;
    const nodes = area.querySelectorAll("div, section, article, main, form, ul, ol");
    const candidates = [];
    for (const el of nodes) {
      if (isSkipped(el) || el.id === "grok-content-area") continue;
      const m = metrics(el);
      if (!m) continue;
      const { parentW, cap, rect } = m;
      if (rect.width < 240 || rect.height < 16) continue;
      if (unsafeToCenter(el, rect, parentW)) continue;
      const ratio = rect.width / parentW;
      const atTarget = px > 0 && near(rect.width, Math.min(parentW, px), Math.max(8, parentW * 0.04));
      const areaRect = area.getBoundingClientRect();
      const centered = near((rect.left + rect.right) / 2, (areaRect.left + areaRect.right) / 2, 56);
      const fills = Number.isFinite(cap) ? rect.width >= cap - 28 : false;
      const tokenCap = Number.isFinite(cap) && near(cap, token, 72) && cap <= parentW - 8 && fills;
      const wideCap =
        Number.isFinite(cap) &&
        cap >= 520 &&
        cap <= Math.max(token + 180, px + 8) &&
        cap <= parentW - 8 &&
        fills &&
        centered &&
        !(px > 0 && near(cap, px, 4));
      const stuckLeft = atTarget && !centered && ratio < 0.985;
      if (tokenCap || wideCap || stuckLeft || el.hasAttribute("data-gwa-col")) {
        candidates.push(el);
      }
    }
    const chosen = candidates.filter((el) => !candidates.some((other) => other !== el && other.contains(el)));
    const keep = new Set(chosen);
    area.querySelectorAll("[data-gwa-col]").forEach((el) => {
      if (!keep.has(el)) el.removeAttribute("data-gwa-col");
    });
    for (const el of chosen) {
      el.setAttribute("data-gwa-col", "1");
      el.removeAttribute("data-gwa-bubble");
    }
  }

  function textOf(el) {
    return (el.innerText || "").replace(/\s+/g, " ").trim();
  }

  function markBubbles(area, token) {
    const px = parseFloat(getComputedStyle(area).getPropertyValue("--gwa-px")) || 0;
    const nodes = area.querySelectorAll("div, section, article, p, pre, ul, ol, form");
    for (const el of nodes) {
      if (isSkipped(el) || el.hasAttribute("data-gwa-col")) continue;
      if (el.closest("[data-gwa-col], [data-gwa-bubble='section']")) continue;
      const m = metrics(el);
      if (!m || !Number.isFinite(m.cap)) continue;
      if (m.cap < 320 || m.cap > m.parentW - 2) continue;
      if (px > 0 && m.cap >= px - 2) continue;
      if (m.parentW < area.clientWidth * 0.82) continue;
      if (unsafeToCenter(el, m.rect, m.parentW)) continue;
      const text = textOf(el);
      const mediaOnly = !!el.querySelector("img, video, canvas, svg") && text.length < 24;
      if (mediaOnly) continue;
      const wide = m.rect.width >= Math.min(m.cap, 420) - 12;
      if (!wide && text.length < 100) continue;
      if (el.closest("[data-composer]") && m.cap < 520) continue;
      el.setAttribute("data-gwa-bubble", "section");
    }
    for (const el of nodes) {
      if (isSkipped(el) || el.hasAttribute("data-gwa-col") || el.getAttribute("data-gwa-bubble") === "section") continue;
      if (!el.closest("[data-gwa-col], [data-gwa-bubble='section']")) continue;
      const m = metrics(el);
      if (!m || !Number.isFinite(m.cap)) continue;
      if (m.cap < 320 || m.cap >= m.parentW - 2) continue;
      if (px > 0 && near(m.cap, px, 4)) continue;
      const text = textOf(el);
      const mediaOnly = !!el.querySelector("img, video, canvas, svg") && text.length < 24;
      if (mediaOnly) continue;
      if (text.length < 40 && m.cap < 520 && m.rect.height < 48) continue;
      if (el.closest("[data-composer]") && el.tagName !== "FORM" && m.cap < 520) continue;
      el.setAttribute("data-gwa-bubble", "fill");
    }
  }

  function paintShell(px) {
    const shell = document.querySelector("[data-chat-width]");
    if (!shell) return;
    watchShell(shell);
    if (!px) {
      if (shell.style.getPropertyValue("--grok-page-max-width")) shell.style.removeProperty("--grok-page-max-width");
      if (shell.style.getPropertyValue("--gwa-px")) shell.style.removeProperty("--gwa-px");
      return;
    }
    const next = px + "px";
    if (shell.style.getPropertyValue("--gwa-px") !== next) shell.style.setProperty("--gwa-px", next);
    if (
      shell.style.getPropertyValue("--grok-page-max-width") !== next ||
      shell.style.getPropertyPriority("--grok-page-max-width") !== "important"
    ) {
      shell.style.setProperty("--grok-page-max-width", next, "important");
    }
  }

  function paintNow() {
    rememberToken();
    const doc = document.documentElement;
    if (!state.enabled) {
      doc.dataset.gwa = "off";
      doc.style.removeProperty("--gwa-width");
      doc.style.removeProperty("--gwa-px");
      liveCss(0);
      paintShell(0);
      return false;
    }
    const areas = roots();
    const pct = clamp(state.width);
    const main = document.getElementById("grok-content-area");
    let px = 0;
    for (const area of areas) {
      watch(area);
      const inner = innerWidth(area);
      if (inner < 80) continue;
      const next = Math.max(1, Math.round((inner * pct) / 100));
      area.style.setProperty("--gwa-px", next + "px");
      if (area.id !== "grok-content-area") area.classList.add("gwa-root");
      if (!px || area === main) px = next;
    }
    if (!px) return false;
    doc.style.setProperty("--gwa-width", pct + "%");
    doc.style.setProperty("--gwa-px", px + "px");
    doc.dataset.gwa = "on";
    liveCss(px);
    paintShell(px);
    return true;
  }

  function apply() {
    if (applying) {
      pending = true;
      return;
    }
    applying = true;
    pending = false;
    try {
      if (!state.enabled) {
        paintNow();
        clearMarks();
        document.querySelectorAll("#grok-content-area, .gwa-root").forEach((el) => {
          el.style.removeProperty("--gwa-px");
          el.classList.remove("gwa-root");
        });
        return;
      }
      if (!paintNow()) return;
      const pct = clamp(state.width);
      const token = tokenPx();
      for (const area of roots()) {
        if (innerWidth(area) < 80) continue;
        markColumns(area, pct, token);
        markBubbles(area, token);
      }
    } finally {
      applying = false;
      if (pending) {
        pending = false;
        apply();
      }
    }
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(apply, 80);
  }

  function take(patch) {
    if (!patch) return false;
    if (patch.at != null && patch.at < stamp) return false;
    if (patch.at != null) stamp = patch.at;
    if (typeof patch.enabled === "boolean") state.enabled = patch.enabled;
    if (patch.width != null) state.width = clamp(patch.width);
    return true;
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (!changes.enabled && !changes.width && !changes.at) return;
    const patch = {};
    if (changes.enabled) patch.enabled = changes.enabled.newValue !== false;
    if (changes.width) patch.width = changes.width.newValue;
    if (changes.at) patch.at = changes.at.newValue;
    if (!take(patch)) return;
    paintNow();
    schedule();
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== "gwa-apply") return;
    if (!take(msg)) {
      sendResponse({ ok: true, width: state.width, enabled: state.enabled, stale: true });
      return;
    }
    paintNow();
    schedule();
    sendResponse({ ok: true, width: state.width, enabled: state.enabled });
  });

  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-chat-width"],
  });

  chrome.storage.local.get({ enabled: true, width: 100, at: 0 }, (stored) => {
    if (!take({ enabled: stored.enabled !== false, width: stored.width ?? 100, at: stored.at || 0 })) return;
    apply();
  });

  window.addEventListener("pageshow", apply);
  window.addEventListener("resize", schedule);
})();
