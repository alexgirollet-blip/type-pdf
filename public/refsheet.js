// refsheet.js — the formula sheet beside the paper. On a physics paper a Formulae button (or F, or ⌘K) opens AQA's
// A-level Physics data and formulae booklet in a panel on the right: the paper moves over to make room (neither covers
// the other), the panel can be widened or narrowed by its edge, and the sheet zooms (+ −, ⌘/Ctrl+scroll, pinch,
// double-click) and pans (scroll, or drag it) on its own. Open or shut, its width and zoom are remembered.
"use strict";
window.RefSheet = (() => {
  const LS = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  const editor = $("#editor"), pane = $("#refPane"), box = $("#refPages"), btn = $("#refBtn");
  let sheet = null, loading = null, open = false, k = +LS.get("refZoom") || 0, renderT = 0, tilesK = 0;
  const MIN_W = 280;
  const clampW = w => clamp(w, MIN_W, Math.max(MIN_W, Math.round(innerWidth * 0.7)));
  let width = clampW(+LS.get("refW") || Math.round(innerWidth * 0.38));

  // ---------- is this a physics paper? ----------
  function isPhysics() {
    if (!doc) return false;
    if (/physic|\b740[78]\b|\b7408[123]\b|\b7407[12]\b/i.test(doc.name || "")) return true;
    if (doc.smx && doc.smx.pages) return true;                    // topic practice papers are physics
    const words = doc.pages.slice(0, 4).map(P => (P && P.items || []).map(i => i.s).join(" ")).join(" ");
    if (/\bphysics\b/i.test(words)) return true;
    const hits = (words.match(/\b(capacitor|resistor|momentum|wavelength|photon|electron|joule|newton|velocity|acceleration|potential difference|charge|current|frequency|nucleus|radioactive|gravitational|magnetic flux|refractive)\b/gi) || []).length;
    return hits >= 3;
  }
  function refreshButton() { if (btn) btn.hidden = !isPhysics(); }

  // ---------- the panel ----------
  function layout() {
    editor.style.setProperty("--ref-w", open ? width + "px" : "0px");
    editor.classList.toggle("ref-open", open);
  }
  async function load() {
    if (sheet) return sheet;
    if (loading) return loading;
    box.innerHTML = `<p class="refnote">Getting the formula sheet…</p>`;
    loading = (async () => {
      const r = await fetch("/api/formula-sheet?s=aqa-physics");
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || "the formula sheet isn't available just now"); }
      const buf = await r.arrayBuffer();
      sheet = await pdfjsLib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
      return sheet;
    })();
    try { return await loading; } catch (e) { loading = null; box.innerHTML = `<p class="refnote err">Couldn't open it: ${String(e.message || e).replace(/</g, "&lt;")}. <button type="button" class="linkish" id="refRetry">Try again</button></p>`; $("#refRetry").onclick = () => show(); throw e; }
  }
  const fitK = () => sheet ? (box.clientWidth - 24) / pageW : 1;
  let pageW = 595, pages = [];
  async function build() {
    const s = await load();
    const p1 = await s.getPage(1); pageW = p1.getViewport({ scale: 1 }).width;
    box.innerHTML = ""; pages = [];
    for (let i = 1; i <= s.numPages; i++) {
      const pg = await s.getPage(i), vp = pg.getViewport({ scale: 1 });
      const d = document.createElement("div"); d.className = "refpage"; d.dataset.n = i;
      const c = document.createElement("canvas"); d.appendChild(c); box.appendChild(d);
      pages.push({ pg, w: vp.width, h: vp.height, d, c, k: 0 });
    }
    if (!k) k = fitK();
    size(); paint();
  }
  // lay the pages out at zoom k (instant), then draw them sharp (after a moment, while zooming)
  function size() {
    for (const P of pages) { P.d.style.width = P.w * k + "px"; P.d.style.height = P.h * k + "px"; P.c.style.width = P.w * k + "px"; P.c.style.height = P.h * k + "px"; }
    $("#refZoomTxt").textContent = Math.round(k / fitK() * 100) + "%";
  }
  function paint() {
    clearTimeout(renderT);
    renderT = setTimeout(async () => {
      const dpr = Math.min(3, devicePixelRatio || 1), top = box.scrollTop, bottom = top + box.clientHeight;
      for (const P of pages) {
        const near = P.d.offsetTop < bottom + 800 && P.d.offsetTop + P.d.offsetHeight > top - 800;
        if (!near || P.k === k) continue;
        P.k = k;
        const vp = P.pg.getViewport({ scale: k * dpr }), t = document.createElement("canvas");
        t.width = Math.ceil(vp.width); t.height = Math.ceil(vp.height);
        const g = t.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, t.width, t.height);
        try { await P.pg.render({ canvasContext: g, viewport: vp }).promise; } catch (e) { P.k = 0; continue; }
        if (P.k !== k) continue;                                   // zoomed again meanwhile
        P.c.width = t.width; P.c.height = t.height; P.c.getContext("2d").drawImage(t, 0, 0); t.width = 0;
      }
    }, 120);
  }
  // zoom about a point on screen (the pointer, or the middle), keeping that spot of the sheet under it
  function zoomTo(nk, cx, cy) {
    nk = clamp(nk, fitK() * 0.5, fitK() * 5); if (!sheet || Math.abs(nk - k) < 1e-4) return;
    const r = box.getBoundingClientRect(); cx ??= r.left + r.width / 2; cy ??= r.top + r.height / 2;
    const fx = (box.scrollLeft + cx - r.left) / k, fy = (box.scrollTop + cy - r.top) / k;
    k = nk; size();
    box.scrollLeft = fx * k - (cx - r.left); box.scrollTop = fy * k - (cy - r.top);
    LS.set("refZoom", String(k)); paint();
  }
  async function show() {
    open = true; LS.set("refOpen", "1"); pane.hidden = false; layout(); btn && btn.classList.add("on");
    refit();
    try { if (!pages.length) await build(); else { size(); paint(); } } catch (e) { console.warn("formula sheet", e); }
  }
  function hide() { open = false; LS.set("refOpen", "0"); pane.hidden = true; layout(); btn && btn.classList.remove("on"); refit(); }
  function toggle() { open ? hide() : show(); }
  // the paper fits its narrower (or wider) space
  function refit() {
    if (typeof doc === "undefined" || !doc || $("#editor").hidden) return;
    const wasFit = Math.abs(zoom - fitZoom) < 0.01, keep = currentPage();
    setTimeout(() => { setZoom(wasFit ? fitWidthZoom() : zoom); const v = views[keep]; if (v) $("#pages").scrollTop = v.el.offsetTop - 80; if (window.Studio) window.dispatchEvent(new Event("resize")); }, 340);
  }

  // ---------- controls ----------
  $("#refIn").onclick = () => zoomTo(k * 1.25);
  $("#refOut").onclick = () => zoomTo(k / 1.25);
  $("#refFit").onclick = () => zoomTo(fitK());
  $("#refClose").onclick = hide;
  if (btn) btn.onclick = toggle;
  box.addEventListener("wheel", e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomTo(k * Math.exp(-clamp(e.deltaY, -60, 60) * 0.01), e.clientX, e.clientY); }, { passive: false });
  box.addEventListener("scroll", () => paint(), { passive: true });
  box.addEventListener("dblclick", e => { e.preventDefault(); zoomTo(k < fitK() * 1.6 ? k * 2 : fitK(), e.clientX, e.clientY); });
  // drag to pan (mouse or pen); two fingers pinch to zoom
  const pts = new Map(); let pan = null, pinch = null;
  box.addEventListener("pointerdown", e => {
    if (e.target.closest("button")) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), k }; pan = null; return; }
    if (e.pointerType === "touch") return;                      // one finger scrolls natively
    pan = { x: e.clientX, y: e.clientY, l: box.scrollLeft, t: box.scrollTop }; box.setPointerCapture(e.pointerId); box.classList.add("panning");
  });
  box.addEventListener("pointermove", e => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; zoomTo(pinch.k * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); return; }
    if (pan) { box.scrollLeft = pan.l - (e.clientX - pan.x); box.scrollTop = pan.t - (e.clientY - pan.y); }
  });
  const end = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (pan) { pan = null; box.classList.remove("panning"); } };
  box.addEventListener("pointerup", end); box.addEventListener("pointercancel", end);
  box.addEventListener("keydown", e => {
    if (e.key === "+" || e.key === "=") { e.preventDefault(); zoomTo(k * 1.25); } else if (e.key === "-") { e.preventDefault(); zoomTo(k / 1.25); } else if (e.key === "0") { e.preventDefault(); zoomTo(fitK()); }
  });
  // the edge: drag to make the panel wider or narrower (the sheet keeps its fit if it was fitted)
  $("#refGrip").addEventListener("pointerdown", e => {
    e.preventDefault(); const g = e.currentTarget; g.setPointerCapture(e.pointerId); editor.classList.add("ref-resizing");
    const x0 = e.clientX, w0 = width, wasFit = sheet && Math.abs(k - fitK()) < 0.01;
    const mv = ev => { width = clampW(w0 - (ev.clientX - x0)); layout(); if (wasFit) { k = fitK(); size(); } };
    const up = () => { g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); editor.classList.remove("ref-resizing"); LS.set("refW", String(width)); if (wasFit) { k = fitK(); size(); LS.set("refZoom", String(k)); } paint(); refit(); };
    g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up);
  });
  $("#refGrip").addEventListener("dblclick", () => { width = clampW(Math.round(innerWidth * 0.38)); LS.set("refW", String(width)); layout(); k = fitK(); size(); paint(); refit(); });
  addEventListener("resize", () => { const w = clampW(width); if (w !== width) { width = w; layout(); } });

  // ---------- keys, palette, opening a paper ----------
  document.addEventListener("keydown", e => {
    if (!doc || $("#editor").hidden || e.metaKey || e.ctrlKey || e.altKey) return;
    const a = document.activeElement; if (a && (/^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
    if (e.key.toLowerCase() === "f" && !e.shiftKey) { e.preventDefault(); toggle(); }
  }, true);
  if (window.Studio && Studio.addCommands) Studio.addCommands(add => add("Paper", open ? "Hide the formula sheet" : "Formula sheet (AQA A-level Physics)", "book", "F", toggle, "formulae data booklet equations constants physics aqa"));
  const _openDoc = window.openDoc;
  window.openDoc = async function (d, fresh) {
    await _openDoc(d, fresh);
    refreshButton();
    if (LS.get("refOpen") === "1" && isPhysics()) show(); else if (open) hide();
  };
  const _showHome = window.showHome;
  window.showHome = async function (force) { if (open) { open = false; pane.hidden = true; layout(); } return _showHome(force); };
  layout();
  return { show, hide, toggle, isPhysics, get open() { return open; }, get zoom() { return k; }, zoomTo };
})();
