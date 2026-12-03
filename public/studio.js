// studio.js — the editor's new chrome and page tools:
//  · a floating toolbar that shrinks to a slim strip while you work (mouse and keyboard), and its menus
//  · pages: add blank / lined / squared / dotted / graph pages between pages, duplicate, delete, reorder,
//    with a thumbnails rail
//  · a command palette (⌘K) for every action
//  · pictures: insert one, snip part of a page as a picture and paste it anywhere
//  · editing printed text: select words on the paper and retype them in the paper's own font
//  · more ink colours, any size, saved pens, light / dark theme
"use strict";
window.Studio = (() => {
  const LS = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  const editorOn = () => !!doc && !$("#editor").hidden;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const icon = id => `<svg aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const hl = { c: "#f2d21b", w: 9 };
  try { const h = JSON.parse(LS.get("hlPen") || "null"); if (h && h.c) Object.assign(hl, h); } catch (e) {}

  // ================= theme =================
  function setTheme(t) {
    if (t === "light" || t === "dark") document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
    LS.set("theme", t); $$("[data-theme]").forEach(b => { if (b !== document.documentElement) b.classList.toggle("on", b.dataset.theme === t); });
  }
  const theme = () => LS.get("theme") || "auto";

  // ================= popovers =================
  let openPopEl = null;
  function closePops(except) { for (const id of ["morePop", "penPop", "tplPop", "shapePop", "erasePop"]) { const el = $("#" + id); if (el !== except) el.hidden = true; } $$(".menu.smenu").forEach(m => m !== except && m.remove()); if (!except) openPopEl = null; }
  function placePop(pop, anchor, align = "right") {
    pop.hidden = false;
    const r = anchor.getBoundingClientRect(), W = pop.offsetWidth, H = pop.offsetHeight;
    let left = align === "left" ? r.left : align === "centre" ? r.left + r.width / 2 - W / 2 : r.right - W;
    left = clamp(left, 8, innerWidth - W - 8);
    let top = r.bottom + 8; if (top + H > innerHeight - 8 && r.top - H - 8 > 8) top = r.top - H - 8;
    pop.style.left = left + "px"; pop.style.top = clamp(top, 8, Math.max(8, innerHeight - H - 8)) + "px";
  }
  function togglePop(pop, anchor, align) {
    if (!pop.hidden && openPopEl === pop) { closePops(); return false; }
    closePops(pop); expandBar(); placePop(pop, anchor, align); openPopEl = pop; return true;
  }
  document.addEventListener("pointerdown", e => {
    if (!openPopEl && !$(".menu.smenu")) return;
    if (e.target.closest("#morePop,#penPop,#tplPop,#shapePop,.menu.smenu,#moreBtn,#penMoreBtn,#addPageBtn,.addgap,.addbtw,.tmore,.tool[data-tool=shape],#erasePop,.tool[data-tool=eraser]")) return;
    closePops();
  }, true);

  // ================= the bar: full size, or slim while you work =================
  const bar = $("#bar"), editor = $("#editor");
  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  let pinned = LS.get("barPin") === "1", slim = false, hoverOpen = false, lastY = 0, run = 0;
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  let morphUntil = 0, morphAnim = null;
  // stepping back is only a fade now: nothing in the bar moves or changes size
  function morph(change) { change(); morphUntil = performance.now() + 300; }
  // two looks: "compact" (a slim row across the top that stays put) and "float" (the floating glass bar that fades back)
  let barStyle = LS.get("barStyle") || "compact";
  function applyBarStyle() { bar.classList.toggle("compact", barStyle === "compact"); editor.classList.toggle("bar-compact", barStyle === "compact"); }
  function setBarStyle(st) {
    barStyle = st === "float" ? "float" : "compact"; LS.set("barStyle", barStyle);
    if (barStyle === "compact" && slim) { slim = false; bar.classList.toggle("slim", false); }
    applyBarStyle();
    $$("#morePop [data-bar]").forEach(b => b.classList.toggle("on", b.dataset.bar === barStyle));
    $("#pinBtn").hidden = barStyle === "compact";
    if (editorOn()) { layoutBar(true); const keep = currentPage(); requestAnimationFrame(() => { const v = views[keep]; if (v) $("#pages").scrollTop = v.el.offsetTop - parseFloat(getComputedStyle(editor).getPropertyValue("--bar-space")) + 4; }); }
  }
  function setSlim(on) {
    if (on && barStyle === "compact") on = false;
    if (on && (pinned || !fine.matches || !editorOn() || openPopEl || (bar.contains(document.activeElement) && document.activeElement.matches(":focus-visible")))) on = false;
    if (on === slim) return;
    morph(() => { slim = on; bar.classList.toggle("slim", on); });
  }
  function expandBar() { hoverOpen = false; setSlim(false); }
  // one row when everything fits, otherwise two deliberate rows (and the page leaves room for the full bar either way)
  function layoutBar(force) {
    {
      bar.classList.toggle("two", false);
      if (barStyle === "compact") {
        const want = Math.round(bar.offsetHeight + 14), cur = parseFloat(editor.style.getPropertyValue("--bar-space")) || 0;
        if (force || Math.abs(want - cur) > 3) editor.style.setProperty("--bar-space", want + "px");
        placeInd(true); return;
      }
      const avail = editor.clientWidth - parseFloat(getComputedStyle(editor).getPropertyValue("--side-w") || 0) - 24;
      bar.style.maxWidth = "none"; const natural = bar.offsetWidth; bar.style.maxWidth = "";     // its width with everything on one row
      if (natural > avail) bar.classList.add("two");
      // the space kept above the paper: only changed when the bar really changes size (not a few pixels), so the
      // paper never shifts as the bar opens and closes
      const want = Math.round(bar.offsetHeight + bar.offsetTop + 12), cur = parseFloat(editor.style.getPropertyValue("--bar-space")) || 0;
      if (force || Math.abs(want - cur) > 14) editor.style.setProperty("--bar-space", want + "px");
    }
    placeInd(true);
  }
  addEventListener("resize", () => { if (editorOn()) layoutBar(true); });
  // the gradient pill behind the tool you're using, gliding from one tool to the next
  const toolStrip = $(".bar .tools"), ind = document.createElement("i"); ind.className = "ind"; toolStrip.prepend(ind); toolStrip.classList.add("has-ind");
  let indRaf = 0;
  function placeInd(jump) {
    const on = $(".tool.on", toolStrip);
    if (!on || !on.offsetParent) { ind.style.opacity = "0"; return; }
    ind.style.opacity = "";
    if (jump) { ind.style.transition = "none"; }
    ind.style.transform = `translateX(${on.offsetLeft}px)`; ind.style.width = on.offsetWidth + "px";
    if (jump) { void ind.offsetWidth; ind.style.transition = ""; }
  }
  function followInd() {          // the new tool's name is still easing in: keep the pill on it for a moment
    cancelAnimationFrame(indRaf); const t0 = performance.now();
    const step = () => { placeInd(); if (performance.now() - t0 < 520) indRaf = requestAnimationFrame(step); };
    step();
  }
  new MutationObserver(followInd).observe(toolStrip, { attributes: true, subtree: true, attributeFilter: ["class"] });
  $("#pages").addEventListener("scroll", () => {
    const y = $("#pages").scrollTop, dy = y - lastY; lastY = y;
    if (performance.now() < morphUntil) { run = 0; return; }      // the bar is still changing shape: not a scroll by you
    if (y < 30) { if (!hoverOpen) setSlim(false); run = 0; return; }
    run = Math.sign(dy) === Math.sign(run) ? run + dy : dy;
    if (run > 40) setSlim(true);
    else if (run < -140) setSlim(false);
  }, { passive: true });
  document.addEventListener("focusin", e => { if (e.target.classList && e.target.classList.contains("ans")) setSlim(true); else if (bar.contains(e.target) && e.target.matches(":focus-visible")) expandBar(); });
  $("#pages").addEventListener("pointerdown", e => { if (e.pointerType !== "touch" && e.target.closest(".page") && tool !== "boxes") setSlim(true); });
  document.addEventListener("mousemove", e => {
    if (!editorOn() || !fine.matches) return;
    const b = bar.getBoundingClientRect();
    if (performance.now() < morphUntil) return;
    if (slim && e.clientY < b.bottom + 14 && e.clientX > b.left - 120 && e.clientX < b.right + 120) { hoverOpen = true; setSlim(false); }
    else if (hoverOpen && e.clientY > b.bottom + 110 && !openPopEl && !$("#palDlg").open) { hoverOpen = false; setSlim(true); }
  });
  function setPinned(on) { pinned = on; LS.set("barPin", on ? "1" : "0"); $("#pinBtn").classList.toggle("on", on); $("#pinBtn").setAttribute("aria-checked", on); if (on) setSlim(false); }

  // ================= More menu, pen menu =================
  $("#moreBtn").onclick = e => { togglePop($("#morePop"), e.currentTarget); syncMenu(); };
  function syncMenu() {
    $("#hintBtn").setAttribute("aria-checked", $("#pages").classList.contains("hints"));
    $$("#morePop .themeseg button[data-theme]").forEach(b => b.classList.toggle("on", b.dataset.theme === theme()));
    $$("#morePop [data-bar]").forEach(b => b.classList.toggle("on", b.dataset.bar === barStyle));
    $("#pinBtn").hidden = barStyle === "compact";
    $("#pinBtn").classList.toggle("on", pinned);
  }
  $$("#morePop .themeseg button[data-theme]").forEach(b => b.onclick = () => { setTheme(b.dataset.theme); syncMenu(); });
  $$("#morePop [data-bar]").forEach(b => b.onclick = () => setBarStyle(b.dataset.bar));
  $("#pinBtn").onclick = () => setPinned(!pinned);
  $("#paletteBtn").onclick = () => { closePops(); openPalette(); };
  // these open their own panels; the menu steps aside first
  for (const id of ["flagsBtn", "aiBtn"]) $("#" + id).addEventListener("click", () => setTimeout(() => { $("#morePop").hidden = true; openPopEl = null; }, 0));
  $("#hintBtn").addEventListener("click", () => setTimeout(syncMenu, 0));
  $("#imgBtn").onclick = () => { closePops(); $("#imgFile").click(); };
  $("#marksItem").onclick = () => { closePops(); $("#marksBtn").click(); };
  $("#findItem").onclick = () => { closePops(); openFind(); };
  $("#addPageItem").onclick = () => { closePops(); if (canChangePages()) openTpl(currentPage(), $("#moreBtn"), "right"); };
  // Find opens under its own button, or under More when that button is folded away
  function openFind() { $("#findBtn").click(); }

  const COLOURS = [["#111418", "Black"], ["#5c6270", "Grey"], ["#16357a", "Navy"], ["#1f4fbf", "Blue"], ["#2b9be0", "Sky"], ["#0f9c8f", "Teal"], ["#1e8a3c", "Green"], ["#7cc142", "Lime"],
    ["#f2c12e", "Yellow"], ["#f08a1c", "Orange"], ["#c62a1f", "Red"], ["#e8467c", "Pink"], ["#c03fc4", "Magenta"], ["#6b3fb3", "Purple"], ["#8a5a2b", "Brown"], ["#ffffff", "White"]];
  const HLS = [["#f2d21b", "Yellow"], ["#7be08a", "Green"], ["#ff8fc2", "Pink"], ["#7cc4ff", "Blue"], ["#ffb35c", "Orange"], ["#c79bff", "Purple"]];
  const isHl = () => tool === "hl";
  function renderPen() {
    const list = isHl() ? HLS : COLOURS, cur = isHl() ? hl.c : colour;
    $("#swGrid").innerHTML = list.map(([c, n]) => `<button type="button" class="sw${c.toLowerCase() === String(cur).toLowerCase() ? " on" : ""}" data-pc="${c}" style="--c:${c}" title="${n}" aria-label="${n}"></button>`).join("");
    $("#swGrid").style.gridTemplateColumns = `repeat(${isHl() ? 6 : 8},1fr)`;
    $("#penPop .mhead").firstChild.textContent = isHl() ? "Highlighter colours" : "Colours";
    $("#wRange").min = isHl() ? 4 : 0.5; $("#wRange").max = isHl() ? 24 : 6; $("#wRange").step = isHl() ? 1 : 0.1;
    $("#wRange").value = isHl() ? hl.w : width; $("#wOut").textContent = isHl() ? hl.w : (+width).toFixed(1);
    $("#customCol").value = /^#[0-9a-f]{6}$/i.test(cur) ? cur : "#7b3fe4";
    renderFavs();
  }
  function setColour(c) {
    if (isHl()) { hl.c = c; LS.set("hlPen", JSON.stringify(hl)); }
    else { colour = c; $$("#colours .sw").forEach(x => x.classList.toggle("on", x.dataset.c && x.dataset.c.toLowerCase() === c.toLowerCase())); if (!["pen", "smart"].includes(tool)) { toolAuto = false; setTool("pen"); } saveView(); }
    $("#penMoreBtn").style.setProperty("--c", c); renderPen();
  }
  $("#penMoreBtn").onclick = e => { if (togglePop($("#penPop"), e.currentTarget, "centre")) renderPen(); };
  $("#swGrid").addEventListener("click", e => { const b = e.target.closest("[data-pc]"); if (b) setColour(b.dataset.pc); });
  $("#customCol").addEventListener("input", e => setColour(e.target.value));
  $("#wRange").addEventListener("input", e => {
    const v = +e.target.value;
    if (isHl()) { hl.w = v; LS.set("hlPen", JSON.stringify(hl)); } else { width = v; $$(".sz").forEach(x => x.classList.toggle("on", Math.abs(+x.dataset.w - v) < 0.05)); saveView(); }
    $("#wOut").textContent = isHl() ? v : v.toFixed(1);
  });
  const favs = () => { try { return JSON.parse(LS.get("penFavs") || "[]"); } catch (e) { return []; } };
  function renderFavs() {
    $("#favs").innerHTML = favs().map((f, i) => `<button type="button" data-fav="${i}" class="${f.t === "hl" ? "hlfav" : ""}" style="--c:${f.c};--d:${Math.min(5, f.w)}px" title="${f.t === "hl" ? "Highlighter" : "Pen"} ${f.w}"><i></i>${f.t === "hl" ? "HL" : ""} ${f.w}</button>`).join("");
  }
  $("#favAdd").onclick = () => { const f = favs(); f.push(isHl() ? { t: "hl", c: hl.c, w: hl.w } : { t: "pen", c: colour, w: width }); LS.set("penFavs", JSON.stringify(f.slice(-10))); renderFavs(); toast("Pen saved. Tap it any time, or find it in ⌘K."); };
  function useFav(f) {
    if (f.t === "hl") { hl.c = f.c; hl.w = f.w; LS.set("hlPen", JSON.stringify(hl)); toolAuto = false; setTool("hl"); }
    else { colour = f.c; width = f.w; toolAuto = false; setTool("pen"); $$("#colours .sw").forEach(x => x.classList.toggle("on", x.dataset.c === f.c)); $$(".sz").forEach(x => x.classList.toggle("on", +x.dataset.w === f.w)); saveView(); }
    $("#penMoreBtn").style.setProperty("--c", f.c);
  }
  let favHold = 0;
  $("#favs").addEventListener("pointerdown", e => { const b = e.target.closest("[data-fav]"); if (!b) return; favHold = setTimeout(() => { favHold = -1; forgetFav(+b.dataset.fav); }, 650); });
  $("#favs").addEventListener("pointerup", () => { if (favHold > 0) clearTimeout(favHold); });
  $("#favs").addEventListener("click", e => { const b = e.target.closest("[data-fav]"); if (!b) return; if (favHold === -1) { favHold = 0; return; } useFav(favs()[+b.dataset.fav]); renderPen(); });
  $("#favs").addEventListener("contextmenu", e => { const b = e.target.closest("[data-fav]"); if (b) { e.preventDefault(); forgetFav(+b.dataset.fav); } });
  function forgetFav(i) { const f = favs(); f.splice(i, 1); LS.set("penFavs", JSON.stringify(f)); renderFavs(); toast("Saved pen removed."); }

  // ================= pages: add, duplicate, delete, move =================
  // A change shows at once: the new set of pages is laid out straight away (a new ruled page is drawn on screen,
  // copied and moved pages keep their picture), while the PDF is rebuilt in a background worker, the new page's
  // answer lines are found, and it's saved and synced. Nothing waits behind a loading screen.
  const TPL_NAME = { blank: "Blank", lined: "Lined", squared: "Squared", dotted: "Dotted", graph: "Graph" };
  const pageHasWork = p => (doc.strokes[p] || []).length > 0 || (doc.pages[p] && doc.pages[p].regions.some(r => (doc.text[r.id] || "").trim())) || Object.values(doc.edits || {}).some(e => e.p === p);
  const canChangePages = () => { if (!canEdit() || doc.shared) { toast("Only the paper's owner can change its pages."); return false; } return true; };
  let pageUndo = null;           // one step back after a page change: ⌘Z
  let pageJob = Promise.resolve(), pending = null;   // pending: the new pages are showing but their PDF isn't ready yet
  // which page of the PDF that's loaded draws page p (0: a new ruled page, drawn on screen until its PDF is ready)
  window.pageSource = p => pending ? pending.map[p] : p + 1;
  function paintTemplate(ctx, p, k) { const P = doc.pages[p]; TPL.toCanvas(ctx, P.tplKind || "blank", P.w, P.h, k); }
  const pagesReady = () => pageJob;

  function snapshot() {
    return { bytes: doc.bytes, pdf: doc.pdf, pages: doc.pages.map(P => P && { ...P, regions: P.regions.map(cleanRegion) }), strokes: JSON.parse(JSON.stringify(doc.strokes, (k, v) => k === "_live" ? undefined : v)),
      text: { ...doc.text }, fit: { ...doc.fit }, flags: { ...(doc.flags || {}) }, edits: JSON.parse(JSON.stringify(doc.edits || {})), smx: doc.smx ? JSON.parse(JSON.stringify(doc.smx)) : null };
  }
  // the new PDF, made in a worker (or here, if workers aren't available)
  let worker = null, workerBroken = false, wseq = 0; const waits = new Map();
  function buildBytes(bytes, plan) {
    const copy = bytes.slice(0);
    if (!workerBroken && window.Worker) {
      try {
        if (!worker) {
          worker = new Worker("pagesworker.js");
          worker.onmessage = ({ data }) => { const w = waits.get(data.id); if (!w) return; waits.delete(data.id); data.error ? w.rej(new Error(data.error)) : w.res(data.bytes); };
          worker.onerror = () => { workerBroken = true; for (const [, w] of waits) w.fallback(); waits.clear(); };
        }
        return new Promise((res, rej) => { const id = ++wseq; waits.set(id, { res, rej, fallback: () => buildHere(bytes, plan).then(res, rej) }); worker.postMessage({ id, bytes: copy, plan }, [copy]); });
      } catch (e) { workerBroken = true; }
    }
    return buildHere(bytes, plan);
  }
  async function buildHere(bytes, plan) {
    const { PDFDocument } = PDFLib;
    const src = await PDFDocument.load(bytes.slice(0), { ignoreEncryption: true, updateMetadata: false }), out = await PDFDocument.create();
    const keep = [...new Set(plan.filter(e => e.from != null).map(e => e.from))];
    const copied = keep.length ? await out.copyPages(src, keep) : [], byIdx = new Map(keep.map((i, k) => [i, copied[k]])), used = new Set();
    for (const e of plan) {
      if (e.from != null) { let pg = byIdx.get(e.from); if (used.has(e.from)) [pg] = await out.copyPages(src, [e.from]); used.add(e.from); out.addPage(pg); }
      else if (e.dup != null) { const [pg] = await out.copyPages(src, [e.dup]); out.addPage(pg); }
      else { const pg = out.addPage([e.w, e.h]); TPL.toPdf(pg, e.tpl, e.w, e.h); }
    }
    const u8 = await out.save({ useObjectStreams: false });
    return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
  }
  // the paper's state rearranged to match a plan
  function remap(plan, old) {
    const pages = [], strokes = {}, smx = old.smx && old.smx.pages ? [] : null, gone = new Set(old.pages.map((P, i) => i)), fresh = [];
    const text = { ...doc.text }, fit = { ...doc.fit }, flags = { ...(doc.flags || {}) }, edits = {};
    plan.forEach((e, i) => {
      if (e.from != null) {
        gone.delete(e.from); pages[i] = doc.pages[e.from]; strokes[i] = doc.strokes[e.from] || [];
        if (smx) smx[i] = old.smx.pages[e.from];
        for (const [id, ed] of Object.entries(old.edits)) if (ed.p === e.from) edits[id] = { ...ed, p: i };
      } else if (e.dup != null) {
        const P = doc.pages[e.dup], ids = new Map();
        const regions = P.regions.map(r => { const n = { ...cleanRegion(r), id: `${i}:c${rid8()}` }; ids.set(r.id, n.id); delete n.next; delete n.prev; return n; });
        for (const r of P.regions) { if (doc.text[r.id]) text[ids.get(r.id)] = doc.text[r.id]; }
        const gaps = {}; for (const [k, v] of Object.entries(P.gaps || {})) if (ids.has(k)) gaps[ids.get(k)] = v;
        pages[i] = { ...P, regions, gaps, qs: (P.qs || []).map(q => ({ ...q })) };
        strokes[i] = (doc.strokes[e.dup] || []).map(s => { const { _live, ...c } = s; const n = JSON.parse(JSON.stringify(c)); n.id = rid8(); n.pts = n.pts.map(q => q.length > 2 && ids.has(q[2]) ? [q[0], q[1], ids.get(q[2])] : q); return n; });
        if (smx) smx[i] = old.smx.pages[e.dup];
        for (const ed of Object.values(old.edits)) if (ed.p === e.dup) { const id = rid8(); edits[id] = { ...ed, id, p: i }; }
      } else {
        pages[i] = { w: e.w, h: e.h, rot: 0, regions: [], items: [], gaps: {}, hasText: false, tpl: 1, tplKind: e.tpl, qs: [] };
        strokes[i] = []; fresh.push(i); if (smx) smx[i] = { role: "blank", type: "", sec: null };
      }
    });
    for (const g of gone) for (const r of doc.pages[g].regions) { delete text[r.id]; delete fit[r.id]; delete flags[r.id]; }
    return { pages, strokes, text, fit, flags, edits, smx, fresh };
  }
  // show a new set of pages: the state, the views (reusing what's already drawn, so nothing flashes white)
  function install(st, srcOf, entering) {
    const oldViews = views.slice();
    doc.pages = st.pages; doc.strokes = st.strokes; doc.text = st.text; doc.fit = st.fit; doc.flags = st.flags; doc.edits = st.edits;
    if (st.smx && doc.smx) doc.smx.pages = st.smx;
    for (const P of doc.pages) for (const r of P.regions) { r._el = null; r._shape = null; r._lockTag = null; }
    undoS.length = redoS.length = 0;
    linkChoicesAcrossPages(); linkContinuations();
    buildViews(); setZoom(zoom);
    views.forEach((v, i) => {
      const j = srcOf ? srcOf[i] : -1, o = j >= 0 ? oldViews[j] : null;
      if (o && o.pg.width && o.pg.height) { v.pg.width = o.pg.width; v.pg.height = o.pg.height; v.pg.style.width = o.pg.style.width; v.pg.style.height = o.pg.style.height; v.pg.getContext("2d").drawImage(o.pg, 0, 0); }
      if (entering && entering.includes(i)) { v.el.classList.add("pagein"); setTimeout(() => v.el.classList.remove("pagein"), 700); }
    });
    updateCount(); renderFlags(); if (window.Marking) Marking.refresh();
    drawAllEdits(); renderSide();
  }
  // tell the account and the other devices: everything first, the new PDF last (so they have the pages when they fetch it)
  async function syncPages(before) {
    if (!(window.Sync && Sync.user && !doc.shared)) return;
    const n = Math.max(before.pages.length, doc.pages.length);
    for (let i = 0; i < n; i++) emit("page:" + i);
    for (const [p, arr] of Object.entries(before.strokes)) for (const s of arr || []) emit(`s:${p}:${s.id}`);
    for (const [p, arr] of Object.entries(doc.strokes)) for (const s of arr || []) emit(`s:${p}:${s.id}`);
    for (const k of new Set([...Object.keys(before.text), ...Object.keys(doc.text)])) if (before.text[k] !== doc.text[k]) emit("text:" + k);
    for (const k of new Set([...Object.keys(before.flags), ...Object.keys(doc.flags)])) if (!!before.flags[k] !== !!doc.flags[k]) emit("flag:" + k);
    for (const k of new Set([...Object.keys(before.edits), ...Object.keys(doc.edits)])) emit("edit:" + k);
    await Sync.uploadPdf(doc, true);
    delete doc.dirty.pdf; emit("pdf");
  }
  const glideTo = p => requestAnimationFrame(() => { const v = views[clamp(p, 0, views.length - 1)]; if (!v) return; const host = $("#pages"), top = v.el.offsetTop - parseFloat(getComputedStyle(editor).getPropertyValue("--bar-space")) + 4; host.scrollTo({ top, behavior: Math.abs(host.scrollTop - top) < host.clientHeight * 2 && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" }); pageIndicator(); });
  // plan: one entry per page of the new paper: {from: i} keeps page i, {dup: i} copies it, {tpl, w, h} is a new page
  function applyPlan(plan, focusAt, msg) {
    if (!canChangePages()) return Promise.resolve();
    const job = pageJob.then(() => runPlan(plan, focusAt, msg));
    pageJob = job.catch(e => { console.error(e); pending = null; toast("Couldn't change the pages: " + (e.message || e), 6000); });
    return pageJob;
  }
  async function runPlan(plan, focusAt, msg) {
    const a = document.activeElement; if (a && a.blur) a.blur();
    clearInkSel(); hideFlagFloat(); hideHandles(); closeEditor(true);
    if (boxMode) setBoxMode(false);
    const doc0 = doc, before = snapshot(), srcBytes = doc.bytes, st = remap(plan, before);
    pageUndo = before;
    pending = { map: plan.map(e => e.from != null ? e.from + 1 : e.dup != null ? e.dup + 1 : 0) };
    install(st, plan.map(e => e.from != null ? e.from : e.dup != null ? e.dup : -1), plan.map((e, i) => e.from == null ? i : -1).filter(i => i >= 0));
    glideTo(focusAt);
    if (msg) toast(msg + "  ⌘/Ctrl+Z puts it back.", 3800);
    // ---- in the background ----
    const bytes = await buildBytes(srcBytes, plan);
    if (doc !== doc0) return;                                  // the paper was closed meanwhile
    await loadPdfBytes(bytes, await sha(bytes));
    doc.pdfv = (doc.pdfv || 0) + 1; pending = null;
    for (const i of st.fresh) {                                // the new pages' answer lines (a lined page gets lines to type on)
      const P = await detectPage(i, null); P.regions.forEach(r => { r.id = `${i}:d${rid8()}`; }); P.tpl = 1; P.tplKind = doc.pages[i].tplKind;
      doc.pages[i] = P; if (views[i]) rebuildPageFields(i);
    }
    linkContinuations(); updateCount();
    scheduleSave();
    syncPages(before).catch(e => console.warn("sync pages", e));
    const idle = window.requestIdleCallback || (f => setTimeout(f, 200));
    idle(() => { if (doc === doc0) findQuestions().then(() => { linkContinuations(); renderSide(); }).catch(e => console.warn("questions", e)); });
  }
  function undoPages() {
    const b = pageUndo; if (!b) return Promise.resolve(false); pageUndo = null;
    const job = pageJob.then(async () => {
      const before = snapshot(), keep = currentPage();
      await loadPdfBytes(b.bytes, b.pdf); doc.pdfv = (doc.pdfv || 0) + 1; pending = null;
      install({ pages: b.pages.map(P => ({ ...P, regions: P.regions.map(r => ({ ...r })) })), strokes: b.strokes, text: b.text, fit: b.fit, flags: b.flags, edits: b.edits, smx: b.smx && b.smx.pages }, null, null);
      glideTo(Math.min(keep, views.length - 1));
      toast("Pages put back as they were.");
      scheduleSave(); syncPages(before).catch(e => console.warn("sync pages", e));
    });
    pageJob = job.catch(e => { console.error(e); toast("Couldn't put the pages back: " + (e.message || e)); });
    return pageJob.then(() => true);
  }
  // never save half a change (new pages, old PDF): saving waits until the PDF is ready
  const _saveNow = window.saveNow;
  window.saveNow = async function () { if (pending) { await pageJob; } return _saveNow(); };
  const ident = () => doc.pages.map((P, i) => ({ from: i }));
  function addPage(after, tpl) {
    const ref = doc.pages[clamp(after, 0, doc.pages.length - 1)];
    const plan = ident();
    plan.splice(after + 1, 0, tpl === "dup" ? { dup: after } : { tpl, w: ref.w, h: ref.h });
    applyPlan(plan, after + 1, tpl === "dup" ? `Page ${after + 1} copied.` : `${TPL_NAME[tpl]} page added after page ${after + 1}.`);
  }
  function deletePage(p) {
    if (doc.pages.length < 2) { toast("A paper needs at least one page."); return; }
    if (pageHasWork(p) && !confirm(`Delete page ${p + 1}? What you've written and drawn on it goes too (⌘/Ctrl+Z straight after brings it back).`)) return;
    const plan = ident(); plan.splice(p, 1); applyPlan(plan, Math.min(p, plan.length - 1), `Page ${p + 1} deleted.`);
  }
  function movePage(p, to) {
    to = clamp(to, 0, doc.pages.length - 1); if (to === p) return;
    const plan = ident(); const [e] = plan.splice(p, 1); plan.splice(to, 0, e);
    applyPlan(plan, to, `Page ${p + 1} moved to ${to + 1}.`);
  }
  // the template picker
  let tplAfter = 0;
  function openTpl(after, anchor, align) {
    tplAfter = after; $("#tplHead").textContent = `Add a page after page ${after + 1}`;
    togglePop($("#tplPop"), anchor, align);
  }
  $("#addPageBtn").onclick = e => openTpl(currentPage(), e.currentTarget, "centre");
  $("#tpls").addEventListener("click", e => { const b = e.target.closest("[data-tpl]"); if (!b) return; closePops(); if (!canChangePages()) return; addPageAt(tplAfter, b.dataset.tpl); });

  // ================= views: the + between pages, blank page tags =================
  const _buildViews = buildViews;
  // the Flag, Code and ✨ buttons live on the page you're typing on: keep them safe while the pages are rebuilt
  const floats = ["#flagFloat", "#codeFloat", "#aiFloat"].map(id => $(id)).filter(Boolean);
  window.buildViews = function () {
    for (const f of floats) { if (f.parentElement !== editor) { f.hidden = true; editor.appendChild(f); } }
    _buildViews();
    views.forEach((v, p) => {
      const P = doc.pages[p];
      v.el.classList.toggle("blankpg", !!P.tpl); if (P.tpl) v.el.dataset.tpl = "added";
      if (canEdit() && !doc.shared) {
        const b = document.createElement("button"); b.type = "button"; b.className = "addgap"; b.innerHTML = `<i>+</i>Add page`; b.title = `Add a page after page ${p + 1}`;
        b.addEventListener("pointerdown", e => e.stopPropagation());
        b.onclick = e => { e.stopPropagation(); openTpl(p, b, "centre"); };
        v.el.appendChild(b);
      }
    });
    drawAllEdits();
    renderSide();
  };
  const _layoutPage = layoutPage;
  window.layoutPage = function (p, m) { _layoutPage(p, m); drawEdits(p); };
  const _drawInk = drawInk;
  window.drawInk = function (p) { _drawInk(p); sideDirty(p); };

  // ================= thumbnails rail =================
  let sideOn = LS.get("sideOn") === "1", thumbIo = null, thumbQ = new Set(), thumbT = 0, curThumb = -1;
  function setSide(on) {
    sideOn = on; LS.set("sideOn", on ? "1" : "0");
    editor.classList.toggle("side-open", on); $("#side").hidden = !on; $("#sideBtn").classList.toggle("on", on); $("#sideBtn").setAttribute("aria-pressed", on);
    if (editorOn()) { const keep = currentPage(); layoutBar(); setTimeout(() => { layoutBar(); setZoom(Math.abs(zoom - fitZoom) < 0.01 ? fitWidthZoom() : zoom); const v = views[keep]; if (v) $("#pages").scrollTop = v.el.offsetTop - 80; }, 320); }
    if (on) renderSide();
  }
  $("#sideBtn").onclick = () => setSide(!sideOn);
  $("#sideClose").onclick = () => setSide(false);
  function renderSide() {
    if (!sideOn || !editorOn()) return;
    const ol = $("#thumbs"); ol.innerHTML = ""; thumbIo && thumbIo.disconnect();
    thumbIo = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { const p = +e.target.dataset.p; if (!e.target.dataset.done) drawThumb(p); } }), { root: ol, rootMargin: "300px 0px" });
    $("#sideCount").textContent = `${doc.pages.length}`;
    const editable = canEdit() && !doc.shared;
    doc.pages.forEach((P, p) => {
      if (p === 0 && editable) ol.appendChild(addBtw(-1));
      const li = document.createElement("li"); li.dataset.p = p; li.tabIndex = 0; li.draggable = editable; li.setAttribute("aria-label", `Page ${p + 1}${P.tpl ? " (added)" : ""}`); li.setAttribute("role", "button");
      li.innerHTML = `<div class="th" style="aspect-ratio:${P.w}/${P.h}"><canvas></canvas></div><span class="tn">${p + 1}</span>${P.tpl ? '<span class="tag">Added</span>' : ""}${editable ? `<button class="tmore" type="button" aria-label="Page ${p + 1} options">${icon("more")}</button>` : ""}`;
      li.onclick = e => { if (e.target.closest(".tmore")) return; scrollToPage(p); };
      li.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); scrollToPage(p); } else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const n = li.parentElement.querySelector(`li[data-p="${p + (e.key === "ArrowDown" ? 1 : -1)}"]`); if (n) n.focus(); } else if ((e.key === "Delete" || e.key === "Backspace") && editable) deletePage(p); };
      li.oncontextmenu = e => { if (!editable) return; e.preventDefault(); pageMenu(p, { x: e.clientX, y: e.clientY }); };
      const m = $(".tmore", li); if (m) m.onclick = e => { e.stopPropagation(); pageMenu(p, m); };
      // drag to reorder
      li.addEventListener("dragstart", e => { e.dataTransfer.setData("text/x-page", String(p)); e.dataTransfer.effectAllowed = "move"; li.classList.add("drag"); });
      li.addEventListener("dragend", () => { li.classList.remove("drag"); $$(".thumbs li").forEach(x => x.classList.remove("dropbefore", "dropafter")); });
      li.addEventListener("dragover", e => { if (!e.dataTransfer.types.includes("text/x-page")) return; e.preventDefault(); const r = li.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2; li.classList.toggle("dropafter", after); li.classList.toggle("dropbefore", !after); });
      li.addEventListener("dragleave", () => li.classList.remove("dropbefore", "dropafter"));
      li.addEventListener("drop", e => {
        e.preventDefault(); const from = +e.dataTransfer.getData("text/x-page"), after = li.classList.contains("dropafter"); li.classList.remove("dropbefore", "dropafter");
        let to = p + (after ? 1 : 0); if (from < to) to--; movePage(from, to);
      });
      ol.appendChild(li); thumbIo.observe(li);
      if (editable) ol.appendChild(addBtw(p));
    });
    curThumb = -1; markCurrent();
  }
  function addBtw(after) {
    const d = document.createElement("div"); d.className = "addbtw";
    d.innerHTML = `<button type="button" aria-label="Add a page ${after < 0 ? "at the start" : "after page " + (after + 1)}" title="Add a page here">${icon("plus")}</button>`;
    $("button", d).onclick = e => { e.stopPropagation(); openTpl(Math.max(after, 0), e.currentTarget, "left"); if (after < 0) { tplAfter = -1; $("#tplHead").textContent = "Add a page at the start"; } };
    return d;
  }
  // after = -1: a page before the first one
  function addPageAt(after, tpl) {
    if (after >= 0) return addPage(after, tpl);
    const ref = doc.pages[0], plan = ident(); plan.unshift(tpl === "dup" ? { dup: 0 } : { tpl, w: ref.w, h: ref.h });
    applyPlan(plan, 0, `${tpl === "dup" ? "Copy of page 1" : TPL_NAME[tpl] + " page"} added at the start.`);
  }
  async function drawThumb(p) {
    const li = $(`#thumbs li[data-p="${p}"]`); if (!li || !doc || !pdf) return;
    const c = $("canvas", li), P = doc.pages[p], W = 180 * Math.min(2, devicePixelRatio || 1), k = W / P.w;
    li.dataset.done = "1";
    try {
      const srcN = window.pageSource(p), t = document.createElement("canvas"); let g;
      if (!srcN) { t.width = Math.ceil(P.w * k); t.height = Math.ceil(P.h * k); g = t.getContext("2d"); paintTemplate(g, p, k); }
      else {
        const page = await pdf.getPage(srcN), vp = page.getViewport({ scale: k });
        t.width = Math.ceil(vp.width); t.height = Math.ceil(vp.height);
        g = t.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, t.width, t.height);
        await page.render({ canvasContext: g, viewport: vp }).promise;
      }
      rasterEdits(g, p, k);
      for (const pass of ["img", "hl", "pen"]) for (const s of doc.strokes[p] || []) if ((s.t === "img" ? "img" : s.t === "hl" ? "hl" : "pen") === pass) { const pts = dispPts(p, s).map(q => [q[0], src(p, q[1])]); drawStroke(g, s, pts, k); }
      // typed answers as faint bars, so you can see which pages you've answered
      g.fillStyle = "rgba(91,76,255,.55)";
      for (const r of P.regions) { const t2 = (doc.text[r.id] || "").trim(); if (!t2 || r.kind === "choice") continue; const y = r.kind === "lines" ? r.ys[0] : r.y0 + 6; g.fillRect(r.x0 * k, (y - 4) * k, Math.min(r.x1 - r.x0, t2.length * 4.5) * k, 3 * k); }
      c.width = t.width; c.height = t.height; c.getContext("2d").drawImage(t, 0, 0); t.width = 0;
    } catch (e) { console.warn("thumb", e); delete li.dataset.done; }
  }
  function sideDirty(p) { if (!sideOn) return; thumbQ.add(p); clearTimeout(thumbT); thumbT = setTimeout(() => { for (const q of thumbQ) drawThumb(q); thumbQ.clear(); }, 900); }
  function markCurrent() {
    if (!sideOn || !views.length) return;
    const p = currentPage(); if (p === curThumb) return; curThumb = p;
    $$("#thumbs li").forEach(li => { const on = +li.dataset.p === p; li.classList.toggle("cur", on); li.setAttribute("aria-current", on ? "page" : "false"); });
    const li = $(`#thumbs li[data-p="${p}"]`); if (li) { const ol = $("#thumbs"), r = li.getBoundingClientRect(), o = ol.getBoundingClientRect(); if (r.top < o.top || r.bottom > o.bottom) ol.scrollTop += r.top - o.top - o.height / 3; }
  }
  $("#pages").addEventListener("scroll", () => requestAnimationFrame(markCurrent), { passive: true });
  function scrollToPage(p) { const v = views[p]; if (!v) return; const host = $("#pages"); host.scrollTo({ top: v.el.offsetTop - parseFloat(getComputedStyle(editor).getPropertyValue("--bar-space")) + 4, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
  function pageMenu(p, at) {
    closePops();
    const m = document.createElement("div"); m.className = "menu smenu"; m.setAttribute("role", "menu");
    const items = [["addpage", "Add a page after…", () => openTpl(p, at.getBoundingClientRect ? at : $(`#thumbs li[data-p="${p}"]`) || $("#sideBtn"), "left")],
      ["dup", "Duplicate", () => addPage(p, "dup")], ["up", "Move up", () => movePage(p, p - 1), p === 0], ["down", "Move down", () => movePage(p, p + 1), p === doc.pages.length - 1],
      ["trash", "Delete page", () => deletePage(p), doc.pages.length < 2, "danger"]];
    for (const [ic, label, fn, dis, cls] of items) {
      const b = document.createElement("button"); b.type = "button"; b.setAttribute("role", "menuitem"); b.disabled = !!dis; if (cls) b.className = cls;
      b.innerHTML = icon(ic) + `<span>${label}</span>`; b.onclick = () => { m.remove(); fn(); }; m.appendChild(b);
    }
    document.body.appendChild(m);
    const r = at.getBoundingClientRect ? at.getBoundingClientRect() : { left: at.x, right: at.x, top: at.y, bottom: at.y };
    m.style.left = clamp(r.right - 10, 8, innerWidth - m.offsetWidth - 8) + "px"; m.style.top = clamp(r.bottom + 4, 8, innerHeight - m.offsetHeight - 8) + "px";
    $("button:not(:disabled)", m).focus();
    m.addEventListener("keydown", e => { if (e.key === "Escape") { m.remove(); } const bs = $$("button:not(:disabled)", m), i = bs.indexOf(document.activeElement); if (e.key === "ArrowDown") { e.preventDefault(); bs[(i + 1) % bs.length].focus(); } if (e.key === "ArrowUp") { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); } });
  }
  function pagesChanged() { renderSide(); }

  // ================= command palette =================
  const tools = [["text", "Text tool", "text", "T"], ["pen", "Pen", "pen", "P"], ["smart", "Smart tool (type and draw)", "smart", "M"], ["hl", "Highlighter", "hl", "H"], ["eraser", "Eraser", "eraser", "E"],
    ["select", "Select and move drawings", "select", "S"], ["edit", "Edit printed text", "edtxt", "W"], ["snip", "Snip part of a page as a picture", "snip", "X"], ["tick", "Tick (green, in your answer font's style)", "tick", "K"], ["shape", "Shapes (rectangle, circle, line, arrow, triangle)", "shape", "U"], ["compass", "Compass", "compass", "O"], ["boxes", "Boxes: edit answer spaces", "boxes", "B"]];
  function commands() {
    const cp = currentPage(), C = [];
    const add = (sec, label, ic, keys, run, words = "") => C.push({ sec, label, ic, keys, run, words });
    for (const [t, l, ic, k] of tools) add("Tools", l, ic, k, () => { toolAuto = false; setTool(t); toolFlash(l.split(" ")[0]); }, t);
    add("Tools", "Protractor and ruler", "prot", "R", () => $("#protBtn").click(), "ruler measure angle");
    add("Tools", "Stroke eraser (whole lines)", "eraser", "", () => { setEraseMode("stroke"); toolAuto = false; setTool("eraser"); }, "rubber magic");
    add("Tools", "Precise eraser (only what it touches)", "eraser2", "", () => { setEraseMode("area"); toolAuto = false; setTool("eraser"); }, "rubber partial pixel");
    for (const f of extraCmds) try { f(add); } catch (e) {}
    for (const f of favs()) add("Tools", `Saved ${f.t === "hl" ? "highlighter" : "pen"} · ${f.w}`, f.t === "hl" ? "hl" : "pen", "", () => useFav(f), "favourite preset " + f.c);
    add("Paper", "Go to a question or page…", "goto", "G", () => openJump(), "jump");
    add("Paper", "Next empty answer", "down", "N", () => nextEmpty(), "unanswered");
    add("Paper", "Find in the paper…", "find", "⌘F", () => { expandBar(); requestAnimationFrame(openFind); }, "search");
    add("Paper", "Ask the AI…", "ask", "", () => clickBar("#askBtn"), "help hint");
    add("Paper", "Timer", "timer", "", () => clickBar("#timerBtn"), "clock time");
    add("Paper", "Mark with AI / Export for AI…", "robot", "", () => $("#aiBtn").click(), "claude marking");
    add("Paper", "Marks panel", "marks", "", () => clickBar("#marksBtn"), "score");
    add("Paper", "Export PDF", "export", "", () => $("#exportBtn").click(), "download save");
    add("Paper", "Flagged answers", "flag", "", () => { expandBar(); $("#moreBtn").click(); setTimeout(() => $("#flagsBtn").click(), 30); }, "flags");
    add("Paper", "Insert an image…", "image", "", () => $("#imgFile").click(), "photo picture");
    if (clip) add("Paper", "Paste snippet", "paste", "⌘V", () => pasteClip(), "picture");
    if (canEdit() && !doc.shared) {
      for (const t of ["blank", "lined", "squared", "dotted", "graph"]) add("Pages", `Add a ${TPL_NAME[t].toLowerCase()} page after page ${cp + 1}`, "addpage", "", () => addPage(cp, t), "insert new paper template");
      add("Pages", `Duplicate page ${cp + 1}`, "dup", "", () => addPage(cp, "dup"), "copy");
      if (cp > 0) add("Pages", `Move page ${cp + 1} up`, "up", "", () => movePage(cp, cp - 1), "reorder");
      if (cp < doc.pages.length - 1) add("Pages", `Move page ${cp + 1} down`, "down", "", () => movePage(cp, cp + 1), "reorder");
      if (doc.pages.length > 1) add("Pages", `Delete page ${cp + 1}`, "trash", "", () => deletePage(cp), "remove");
      add("Pages", "Replace this page with one from another PDF…", "dup", "", () => $("#replaceBtn").click(), "swap");
    }
    add("View", sideOn ? "Hide pages" : "Show pages", "side", "L", () => setSide(!sideOn), "thumbnails sidebar");
    add("View", "Show answer spaces", "eye", "", () => $("#hintBtn").click(), "hints");
    add("View", "Two pages side by side", "book", "", () => $("#bookBtn").click(), "book spread");
    add("View", "Zoom in", "plus", "⌘+", () => setZoom(zoom * 1.2)); add("View", "Zoom out", "minus", "⌘−", () => setZoom(zoom / 1.2)); add("View", "Fit width", "export", "⌘0", () => setZoom(fitWidthZoom()), "zoom 100");
    add("View", "Light theme", "sun", "", () => setTheme("light")); add("View", "Dark theme", "sun", "", () => setTheme("dark"), "night"); add("View", "Theme follows the system", "sun", "", () => setTheme("auto"), "auto");
    add("View", barStyle === "compact" ? "Floating toolbar (fades while you work)" : "Compact toolbar (slim, across the top)", "side", "", () => setBarStyle(barStyle === "compact" ? "float" : "compact"), "toolbar style notion slim");
    add("View", pinned ? "Let the toolbar fade while I work" : "Keep the toolbar fully visible", "pin", "", () => setPinned(!pinned), "collapse");
    add("General", "Undo", "undo", "⌘Z", () => { if (!undoS.length && pageUndo) undoPages(); else undo(); });
    add("General", "Redo", "redo", "⇧⌘Z", () => redo());
    add("General", "All papers (home)", "home", "", () => showHome(), "back library");
    if (!$("#shareBtn").hidden) add("General", "Share this paper…", "share", "", () => $("#shareBtn").click(), "collaborate");
    return C;
  }
  function clickBar(sel) { expandBar(); requestAnimationFrame(() => $(sel).click()); }
  let palItems = [], palAt = 0;
  function score(q, c) {
    const hay = (c.label + " " + c.words + " " + c.sec).toLowerCase(); q = q.toLowerCase().trim(); if (!q) return 1;
    if (hay.includes(q)) return 100 - hay.indexOf(q) + (c.label.toLowerCase().startsWith(q) ? 50 : 0);
    const ws = q.split(/\s+/); if (ws.every(w => hay.includes(w))) return 40;
    let i = 0; for (const ch of q) { i = hay.indexOf(ch, i); if (i < 0) return 0; i++; } return 10;
  }
  function renderPalette() {
    const q = $("#palIn").value, list = $("#palList");
    let items = commands().map(c => ({ c, s: score(q, c) })).filter(x => x.s > 0);
    if (q.trim()) items.sort((a, b) => b.s - a.s);
    items = items.map(x => x.c);
    const m = q.trim().match(/^p(?:age)?\s*(\d+)$/i) || q.trim().match(/^(\d+)$/);
    const dyn = [];
    if (m && +m[1] >= 1 && +m[1] <= views.length) dyn.push({ sec: "Jump", label: `Go to page ${+m[1]}`, ic: "goto", keys: "", run: () => goToPage(+m[1]) });
    if (q.trim() && /^[a-z]?\d+[a-z]?(\(?[ivx]+\)?)?(\.\d+)?$/i.test(q.trim())) dyn.push({ sec: "Jump", label: `Go to question ${q.trim()}`, ic: "goto", keys: "", run: () => jumpTo(q.trim()) });
    palItems = [...dyn, ...items].slice(0, 60); palAt = 0;
    let html = "", sec = "";
    palItems.forEach((c, i) => {
      if (!q.trim() && c.sec !== sec) { sec = c.sec; html += `<li class="palsec" role="presentation">${esc(sec)}</li>`; }
      html += `<li role="option" data-i="${i}" id="pal${i}">${icon(c.ic)}<span>${esc(c.label)}</span>${c.keys ? `<kbd>${esc(c.keys)}</kbd>` : ""}</li>`;
    });
    list.innerHTML = html || `<li class="palsec">Nothing matches. Try “page”, “pen” or a question like 4b.</li>`;
    markPal();
  }
  function markPal() { $$("#palList li[data-i]").forEach(li => li.classList.toggle("on", +li.dataset.i === palAt)); const on = $(`#palList li[data-i="${palAt}"]`); if (on) { on.scrollIntoView({ block: "nearest" }); $("#palIn").setAttribute("aria-activedescendant", on.id); } }
  function openPalette() {
    if (!editorOn()) return;
    closePops(); const d = $("#palDlg"); if (d.open) { d.close(); return; }
    $("#palIn").value = ""; renderPalette(); d.showModal(); $("#palIn").focus();
  }
  function runPal(i) { const c = palItems[i]; if (!c) return; $("#palDlg").close(); setTimeout(() => c.run(), 10); }
  $("#palIn").addEventListener("input", renderPalette);
  $("#palIn").addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { e.preventDefault(); palAt = Math.min(palItems.length - 1, palAt + 1); markPal(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); palAt = Math.max(0, palAt - 1); markPal(); }
    else if (e.key === "Enter") { e.preventDefault(); runPal(palAt); }
  });
  $("#palList").addEventListener("click", e => { const li = e.target.closest("li[data-i]"); if (li) runPal(+li.dataset.i); });
  $("#palList").addEventListener("mousemove", e => { const li = e.target.closest("li[data-i]"); if (li && +li.dataset.i !== palAt) { palAt = +li.dataset.i; markPal(); } });
  $("#palDlg").addEventListener("click", e => { if (e.target === $("#palDlg")) $("#palDlg").close(); });

  // ================= pictures: insert, paste, snip =================
  const imgCache = new Map();
  function imgOf(s) {
    let im = imgCache.get(s.src);
    if (!im) { im = new Image(); im.decoding = "async"; im.src = s.src; imgCache.set(s.src, im); im.onload = () => { views.forEach((v, p) => { if ((doc.strokes[p] || []).some(q => q.src === s.src)) _drawInk(p); }); }; }
    return im;
  }
  function drawImage(ctx, s, pts, k, ox = 0, oy = 0) {
    if (!pts || pts.length < 2) return;
    const im = imgOf(s), x0 = Math.min(pts[0][0], pts[1][0]), y0 = Math.min(pts[0][1], pts[1][1]), w = Math.abs(pts[1][0] - pts[0][0]), h = Math.abs(pts[1][1] - pts[0][1]);
    if (im.complete && im.naturalWidth) ctx.drawImage(im, (x0 - ox) * k, (y0 - oy) * k, w * k, h * k);
    else { ctx.save(); ctx.fillStyle = "rgba(91,76,255,.08)"; ctx.fillRect((x0 - ox) * k, (y0 - oy) * k, w * k, h * k); ctx.restore(); }
  }
  async function blobToPicture(blob, max = 1600) {
    const url = URL.createObjectURL(blob);
    try {
      const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("that isn't a picture this browser can open")); i.src = url; });
      const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
      const g = c.getContext("2d"), png = /png|gif|webp|svg/.test(blob.type);
      if (!png) { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
      g.drawImage(im, 0, 0, c.width, c.height);
      let data = png ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.85);
      if (data.length > 1_100_000) { g.globalCompositeOperation = "destination-over"; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); for (let q = 0.8; q > 0.35 && (data = c.toDataURL("image/jpeg", q)).length > 1_100_000; q -= 0.12); }
      return { src: data, w: c.width, h: c.height };
    } finally { URL.revokeObjectURL(url); }
  }
  // a picture on page p (the one you're looking at), selected so it can be moved and resized straight away
  function placePicture(pic, p = currentPage(), at = null) {
    if (!canEdit()) return;
    const P = doc.pages[p], host = $("#pages"), v = views[p];
    let w = Math.min(P.w * 0.6, pic.dw || pic.w * 0.6), h = w * pic.h / pic.w;
    if (h > P.h * 0.6) { h = P.h * 0.6; w = h * pic.w / pic.h; }
    let cx, cy;
    if (at) [cx, cy] = at;
    else { const r = v.el.getBoundingClientRect(), hr = host.getBoundingClientRect(); cx = P.w / 2; cy = clamp(((hr.top + hr.bottom) / 2 - r.top) / zoom, h / 2 + 10, pageDispH(p) - h / 2 - 10); }
    const x0 = clamp(cx - w / 2, 4, P.w - w - 4), y0 = Math.max(4, cy - h / 2);
    const s = { id: rid8(), t: "img", c: "#000", w: 0, src: pic.src, pts: [toAnchor(p, x0, y0), toAnchor(p, x0 + w, y0 + h)] };
    (doc.strokes[p] ||= []).push(s); pushUndo({ t: "add", p, s }); emit(`s:${p}:${s.id}`); scheduleSave();
    mountPage(p); toolAuto = false; setTool("select"); _drawInk(p);
    inkSel = { p, ids: new Set([s.id]) }; placeInkSel();
    toast("Picture added. Drag to move it, a corner to resize, Delete to remove.", 3200);
  }
  $("#imgFile").addEventListener("change", async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try { placePicture(await blobToPicture(f)); } catch (err) { toast("Couldn't add that picture: " + err.message); }
  });
  let clip = null;     // the last snip: {src, w, h, dw}
  async function pasteClip() { if (clip) placePicture(clip); }
  document.addEventListener("paste", async e => {
    if (!editorOn()) return;
    const a = document.activeElement; if (a && /^(TEXTAREA|INPUT)$/.test(a.tagName)) return;
    const files = [...(e.clipboardData?.files || [])], img = files.find(f => /^image\//.test(f.type));
    if (img) { e.preventDefault(); e.stopImmediatePropagation(); try { const pic = await blobToPicture(img); if (clip && clip.blobSize === img.size) pic.dw = clip.dw; placePicture(pic); } catch (err) { toast("Couldn't paste that picture: " + err.message); } return; }
    if (clip && !files.length && !(e.clipboardData?.getData("text") || "").trim()) { e.preventDefault(); e.stopImmediatePropagation(); pasteClip(); }
  }, true);
  // snip: drag a box, get a picture of what's inside (the paper, your drawings and printed-text edits)
  function rubber(p, e, cls, done) {
    const v = views[p], b = () => v.ink.getBoundingClientRect(), pos = ev => [clamp((ev.clientX - b().left) / zoom, 0, doc.pages[p].w), clamp((ev.clientY - b().top) / zoom, 0, pageDispH(p))];
    e.preventDefault(); try { v.ink.setPointerCapture(e.pointerId); } catch (err) {}
    const s0 = pos(e), el = document.createElement("div"); el.className = cls; v.el.appendChild(el); let q = s0;
    const mv = ev => { if (ev.pointerId !== e.pointerId) return; q = pos(ev); Object.assign(el.style, { left: Math.min(s0[0], q[0]) * zoom + "px", top: Math.min(s0[1], q[1]) * zoom + "px", width: Math.abs(q[0] - s0[0]) * zoom + "px", height: Math.abs(q[1] - s0[1]) * zoom + "px" }); };
    const up = ev => { if (ev.pointerId !== e.pointerId) return; v.ink.removeEventListener("pointermove", mv); v.ink.removeEventListener("pointerup", up); v.ink.removeEventListener("pointercancel", up); el.remove();
      done({ x0: Math.min(s0[0], q[0]), x1: Math.max(s0[0], q[0]), y0: Math.min(s0[1], q[1]), y1: Math.max(s0[1], q[1]), tap: Math.hypot(q[0] - s0[0], q[1] - s0[1]) * zoom < 5, at: s0 }, ev); };
    v.ink.addEventListener("pointermove", mv); v.ink.addEventListener("pointerup", up); v.ink.addEventListener("pointercancel", up);
  }
  async function snip(p, R) {
    if (R.x1 - R.x0 < 6 || R.y1 - R.y0 < 6) { toast("Drag a box over the part you want to snip."); return; }
    busy(true, "Snipping…");
    try {
      const scale = 3, full = await pageRaster(p, scale, true);
      // typed answers too, as they look on screen
      const g = full.getContext("2d"); paintTyped(g, p, scale);
      const c = document.createElement("canvas"); c.width = Math.round((R.x1 - R.x0) * scale); c.height = Math.round((R.y1 - R.y0) * scale);
      c.getContext("2d").drawImage(full, R.x0 * scale, R.y0 * scale, c.width, c.height, 0, 0, c.width, c.height); full.width = 0;
      const blob = await new Promise(r => c.toBlob(r, "image/png"));
      clip = { src: c.toDataURL("image/png"), w: c.width, h: c.height, dw: R.x1 - R.x0, blobSize: blob.size };
      let copied = false;
      try { if (navigator.clipboard && window.ClipboardItem) { await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]); copied = true; } } catch (e) {}
      busy(false); showSnipPill(copied);
    } catch (e) { console.error(e); busy(false); toast("Couldn't snip that: " + (e.message || e)); }
  }
  function paintTyped(g, p, scale) {
    const P = doc.pages[p], st = ansStyle();
    for (const r of P.regions) {
      const raw = doc.text[r.id]; if (!raw || !raw.trim() || r.kind === "choice") continue;
      const ta = r._el; if (!ta) continue;
      const f = fitOf(r), fs = f.fs * fontScale(r), top = fieldTop(p, r, f);
      g.save(); g.fillStyle = st.c; g.font = `${st.bold ? "700 " : ""}${fs * scale}px ${r.code ? '"PaperMono"' : getComputedStyle($("#pages")).getPropertyValue("--ans-font") || "sans-serif"}`; g.textBaseline = "alphabetic";
      const lines = []; const words = raw.split("\n");
      const maxW = (r.x1 - r.x0 - (r.kind === "box" ? 8 : 0)) * scale;
      for (const para of words) { let line = ""; for (const w of para.split(/(\s+)/)) { if (g.measureText(line + w).width > maxW && line.trim()) { lines.push(line); line = w.trimStart(); } else line += w; } lines.push(line); }
      lines.forEach((ln, i) => g.fillText(ln, (r.x0 + (r.kind === "box" ? 4 : 0)) * scale, (top + i * f.L + baseInLine(f.fs, f.L)) * scale));
      g.restore();
    }
  }
  let pillT = 0;
  function showSnipPill(copied) {
    let pill = $("#snipPill");
    if (!pill) { pill = document.createElement("div"); pill.id = "snipPill"; pill.className = "snippill"; pill.setAttribute("role", "status"); document.body.appendChild(pill); }
    pill.innerHTML = `<img alt="" src="${clip.src}"><span><b>Snipped</b><small>${copied ? "Copied to your clipboard too." : "Ready to paste."} Paste with ⌘/Ctrl+V</small></span><button type="button" class="primary">${icon("paste")}Paste</button><button type="button" class="ib" aria-label="Dismiss">${icon("x")}</button>`;
    pill.hidden = false; pill.classList.remove("show"); void pill.offsetWidth; pill.classList.add("show");
    $(".primary", pill).onclick = () => { pasteClip(); };
    $(".ib", pill).onclick = () => { pill.classList.remove("show"); };
    clearTimeout(pillT); pillT = setTimeout(() => pill.classList.remove("show"), 9000);
  }
  async function exportImage(out, page, p, s, tx, ty) {
    const pts = dispPts(p, s); if (pts.length < 2) return;
    out._tpImgs ||= new Map();
    let em = out._tpImgs.get(s.src);
    if (!em) { const bytes = await (await fetch(s.src)).arrayBuffer(); em = /^data:image\/png/.test(s.src) ? await out.embedPng(bytes) : await out.embedJpg(bytes); out._tpImgs.set(s.src, em); }
    const x0 = Math.min(pts[0][0], pts[1][0]), x1 = Math.max(pts[0][0], pts[1][0]), y0 = Math.min(pts[0][1], pts[1][1]), y1 = Math.max(pts[0][1], pts[1][1]);
    page.drawImage(em, { x: tx(x0), y: ty(y1), width: x1 - x0, height: y1 - y0 });
  }

  // ================= editing printed text =================
  // words of a page with their positions and the font they're printed in
  const wordCache = new Map();   // p -> Promise<[{s, x0, x1, base, fs, key, b, it, line}]>
  function fontKeyFor(f, name) {
    const k = matchFont(name);
    if (k) return k;
    const fb = f && f.fallbackName;
    if (f && f.isMonospace || fb === "monospace") return "courier";
    if (f && f.isSerifFont || fb === "serif") return "times";
    return "arial";
  }
  const measureCtx = document.createElement("canvas").getContext("2d");
  function cssFont(key, b, it, px) { return `${it ? "italic " : ""}${b ? "700 " : "400 "}${px}px "TP-${key}", sans-serif`; }
  function pageWords(p) {
    const key = p + ":" + doc.pdf;
    if (wordCache.has(key)) return wordCache.get(key);
    const pr = (async () => {
      const page = await pdf.getPage(p + 1), vp = page.getViewport({ scale: 1 });
      await page.getOperatorList();
      const tc = await page.getTextContent(), fonts = {};
      const fontOf = fn => fonts[fn] || (fonts[fn] = (() => {
        let f = null; try { f = page.commonObjs.get(fn); } catch (e) {}
        const name = ((f && (f.name || f.loadedName)) || "") + " " + ((tc.styles[fn] || {}).fontFamily || "");
        return { key: fontKeyFor(f, name), b: !!(f && (f.bold || f.black)) || /bold|black|heavy|semibold|demi/i.test(name), it: !!(f && f.italic) || /italic|oblique/i.test(name), name };
      })());
      await Promise.all(Object.keys(FONTS).map(k => document.fonts.load(`16px "TP-${k}"`).catch(() => {})));
      const out = []; let line = 0, lastBase = null;
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const t = Detect.textItems({ items: [it] }, vp)[0]; if (!t || !(t.x1 > t.x)) continue;
        const f = fontOf(it.fontName), fs = t.fh;
        if (lastBase === null || Math.abs(t.base - lastBase) > fs * 0.5) line++; lastBase = t.base;
        measureCtx.font = cssFont(f.key, f.b, f.it, 100);
        const full = measureCtx.measureText(t.str).width || 1, k = (t.x1 - t.x) / full;
        const re = /\S+/g; let m;
        while ((m = re.exec(t.str))) {
          const a = measureCtx.measureText(t.str.slice(0, m.index)).width * k, b = measureCtx.measureText(t.str.slice(0, m.index + m[0].length)).width * k;
          out.push({ s: m[0], x0: t.x + a, x1: t.x + b, base: t.base, fs, key: f.key, b: f.b, it: f.it, line, sp: measureCtx.measureText(" ").width * k });
        }
      }
      return out;
    })();
    wordCache.set(key, pr); pr.catch(() => wordCache.delete(key));
    return pr;
  }
  const wordBox = w => ({ x0: w.x0, x1: w.x1, y0: w.base - w.fs * 0.86, y1: w.base + w.fs * 0.24 });
  // the colour of the printing and of the paper behind it, read from the page itself
  async function sampleColours(p, words) {
    try {
      const S = 2, page = await pdf.getPage(p + 1), vp = page.getViewport({ scale: S });
      const bx = words.map(wordBox), X0 = Math.min(...bx.map(b => b.x0)) - 2, X1 = Math.max(...bx.map(b => b.x1)) + 2, Y0 = Math.min(...bx.map(b => b.y0)) - 2, Y1 = Math.max(...bx.map(b => b.y1)) + 2;
      const c = document.createElement("canvas"); c.width = Math.ceil((X1 - X0) * S); c.height = Math.ceil((Y1 - Y0) * S);
      const g = c.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: g, viewport: vp, transform: [1, 0, 0, 1, -X0 * S, -Y0 * S] }).promise;
      const d = g.getImageData(0, 0, c.width, c.height).data; c.width = 0;
      const px = []; for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2], (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000]);
      px.sort((a, b) => a[3] - b[3]);
      const avg = list => list.reduce((s, q) => [s[0] + q[0], s[1] + q[1], s[2] + q[2]], [0, 0, 0]).map(v => Math.round(v / Math.max(1, list.length)));
      const dark = px.slice(0, Math.max(1, Math.floor(px.length * 0.04))), light = px.slice(Math.floor(px.length * 0.5));
      const hex = a => "#" + a.map(v => v.toString(16).padStart(2, "0")).join("");
      const ink = avg(dark), bg = avg(light);
      return { col: (ink[0] + ink[1] + ink[2]) / 3 > 150 ? "#111111" : hex(ink), bg: hex(bg) };
    } catch (e) { return { col: "#111111", bg: "#ffffff" }; }
  }
  // overlays: the new words over the old ones
  function drawEdits(p) {
    const v = views[p]; if (!v) return;
    $$(".tedit", v.el).forEach(e => e.remove());
    for (const ed of Object.values(doc.edits || {})) if (ed.p === p) v.el.appendChild(editEl(p, ed));
  }
  function drawAllEdits() { views.forEach((v, p) => drawEdits(p)); }
  function editEl(p, ed) {
    const el = document.createElement("div"); el.className = "tedit"; el.dataset.id = ed.id;
    const f = FONTS[ed.key] || FONTS.arial, lh = ed.lh || ed.fs * 1.2, z = zoom;
    const top = disp(p, ed.base) - ((lh - (f.asc + f.desc) * ed.fs) / 2 + f.asc * ed.fs);
    Object.assign(el.style, { left: (ed.x0 - 1) * z + "px", top: top * z + "px", font: cssFont(ed.key, ed.b, ed.it, ed.fs * z), lineHeight: lh * z + "px", color: ed.col, paddingLeft: z + "px" });
    el.style.setProperty("--tbg", ed.bg || "#fff");          // the paper's own colour behind the new words
    el.textContent = ed.text;
    // what it covers: the old words (cover) and the new ones
    const cov = document.createElement("i"); cov.className = "tcover";
    Object.assign(cov.style, { left: 0, top: (disp(p, ed.y0) - top) * z + "px", width: (ed.x1 - ed.x0 + 2) * z + "px", height: (ed.y1 - ed.y0) * z + "px" });
    el.prepend(cov);
    el.title = `Was: “${ed.orig}”`;
    el.addEventListener("pointerdown", e => { if (tool !== "edit") return; e.preventDefault(); e.stopPropagation(); openEditor(p, ed); });
    return el;
  }
  let editing = null;   // {p, ed, ta, isNew}
  function openEditor(p, ed, isNew) {
    closeEditor();
    const v = views[p]; if (!v) return;
    const f = FONTS[ed.key] || FONTS.arial, lh = ed.lh || ed.fs * 1.2, z = zoom;
    const top = disp(p, ed.base) - ((lh - (f.asc + f.desc) * ed.fs) / 2 + f.asc * ed.fs);
    const wrap = document.createElement("div"); wrap.className = "teditor";
    Object.assign(wrap.style, { left: (ed.x0 - 3) * z + "px", top: (top - 2) * z + "px" });
    const cov = document.createElement("i"); cov.className = "tcover"; Object.assign(cov.style, { left: 2 * z + "px", top: (disp(p, ed.y0) - top + 2) * z + "px", width: (ed.x1 - ed.x0 + 2) * z + "px", height: (ed.y1 - ed.y0) * z + "px", background: ed.bg });
    const ta = document.createElement("textarea"); ta.value = ed.text; ta.spellcheck = true; ta.rows = 1; ta.setAttribute("aria-label", "New wording");
    Object.assign(ta.style, { font: cssFont(ed.key, ed.b, ed.it, ed.fs * z), lineHeight: lh * z + "px", color: ed.col, background: ed.bg, padding: `${2 * z}px ${2 * z}px` });
    const bar2 = document.createElement("div"); bar2.className = "tebar";
    bar2.innerHTML = `<span>${esc(FONTS[ed.key].label.replace(/ style$/, ""))} · ${Math.round(ed.fs * 10) / 10} pt${ed.b ? " · bold" : ""}${ed.it ? " · italic" : ""}</span><button type="button" data-a="bold" class="${ed.b ? "on" : ""}" title="Bold"><b>B</b></button><button type="button" data-a="italic" class="${ed.it ? "on" : ""}" title="Italic"><i>I</i></button>${isNew ? "" : '<button type="button" data-a="restore" title="Put the original wording back">Restore</button>'}<button type="button" data-a="ok" class="primary">Done</button>`;
    wrap.append(cov, ta, bar2); v.el.appendChild(wrap);
    const old = v.el.querySelector(`.tedit[data-id="${ed.id}"]`); if (old) old.style.visibility = "hidden";
    const grow = () => { ta.style.width = "10px"; ta.style.height = "10px"; ta.style.width = Math.max((ed.x1 - ed.x0 + 6) * z, ta.scrollWidth + 4) + "px"; ta.style.height = ta.scrollHeight + "px"; };
    ta.addEventListener("input", grow); grow();
    ta.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); closeEditor(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeEditor(true); }
      e.stopPropagation();
    });
    ta.addEventListener("blur", () => setTimeout(() => { if (editing && editing.ta === ta && !wrap.contains(document.activeElement)) closeEditor(); }, 120));
    bar2.addEventListener("pointerdown", e => e.preventDefault());
    bar2.addEventListener("click", e => {
      const b = e.target.closest("[data-a]"); if (!b) return;
      if (b.dataset.a === "ok") closeEditor();
      else if (b.dataset.a === "restore") { ta.value = ed.orig; closeEditor(); }
      else { const k = b.dataset.a === "bold" ? "b" : "it"; editing.style[k] = !editing.style[k]; b.classList.toggle("on", editing.style[k]); ta.style.font = cssFont(ed.key, editing.style.b, editing.style.it, ed.fs * z); ta.style.lineHeight = lh * z + "px"; grow(); }
    });
    editing = { p, ed, ta, wrap, isNew, style: { b: ed.b, it: ed.it } };
    setTimeout(() => { ta.focus(); ta.select(); }, 0);
  }
  function closeEditor(cancel) {
    const E = editing; if (!E) return; editing = null;
    const { p, ed, ta, wrap } = E; wrap.remove();
    const v = views[p]; const old = v && v.el.querySelector(`.tedit[data-id="${ed.id}"]`); if (old) old.style.visibility = "";
    if (cancel) return;
    const text = ta.value.replace(/\s+$/, ""), before = doc.edits[ed.id] ? { ...doc.edits[ed.id] } : null;
    let after = null;
    if (text !== ed.orig || E.style.b !== ed.b0 || E.style.it !== ed.it0) after = { ...ed, text, b: E.style.b, it: E.style.it };
    if (!text.trim() && ed.orig.trim()) after = { ...ed, text: "", b: E.style.b, it: E.style.it };     // emptied: the words are covered (deleted)
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    setEdit(ed.id, after);
    pushUndo({ t: "edit", id: ed.id, before, after });
    if (after) toast(after.text ? "Printed text changed. Click it with Edit text to change it again." : "Printed words removed.", 2600);
  }
  function setEdit(id, val) {
    const was = doc.edits[id];
    if (val) doc.edits[id] = val; else delete doc.edits[id];
    emit("edit:" + id); scheduleSave();
    if (was) drawEdits(was.p); if (val && (!was || was.p !== val.p)) drawEdits(val.p);
    sideDirty(val ? val.p : was ? was.p : 0);
  }
  function undoEdit(a, which) { setEdit(a.id, a[which] ? { ...a[which] } : null); }
  async function startEdit(p, R, tap) {
    let words;
    try { words = await pageWords(p); } catch (e) { toast("Couldn't read the printed text on this page."); return; }
    if (!words.length) { toast("This page has no printed text to edit (it may be a scan). Use Boxes or the pen instead.", 4000); return; }
    const y0 = src(p, R.y0), y1 = src(p, R.y1);
    let pick;
    if (tap) { const pt = [R.x0, y0]; const w = words.find(w => { const b = wordBox(w); return pt[0] >= b.x0 - 1.5 && pt[0] <= b.x1 + 1.5 && pt[1] >= b.y0 - 1 && pt[1] <= b.y1 + 1; }); pick = w ? [w] : []; }
    else pick = words.filter(w => { const b = wordBox(w); return b.x1 > R.x0 && b.x0 < R.x1 && b.y1 > y0 + 1 && b.y0 < y1 - 1; });
    if (!pick.length) { toast(tap ? "Click a printed word, or drag across the words you want to change." : "No printed words in that box.", 2200); return; }
    // never edit over an existing edit: open that one instead
    const hit = Object.values(doc.edits).find(ed => ed.p === p && pick.some(w => w.x0 < ed.x1 && w.x1 > ed.x0 && w.base > ed.y0 && w.base - w.fs < ed.y1));
    if (hit) { openEditor(p, hit); return; }
    pick.sort((a, b) => a.line - b.line || a.x0 - b.x0);
    const lines = []; for (const w of pick) { const L = lines[lines.length - 1]; if (L && Math.abs(L[0].base - w.base) < w.fs * 0.5) L.push(w); else lines.push([w]); }
    const main = pick.reduce((m, w) => (w.x1 - w.x0) > (m.x1 - m.x0) ? w : m, pick[0]);
    const text = lines.map(L => L.map((w, i) => (i && w.x0 - L[i - 1].x1 > w.sp * 0.35 ? " " : "") + w.s).join("")).join("\n");
    const bx = pick.map(wordBox), { col, bg } = await sampleColours(p, pick);
    const ed = { id: rid8(), p, x0: Math.min(...bx.map(b => b.x0)), x1: Math.max(...bx.map(b => b.x1)), y0: Math.min(...bx.map(b => b.y0)), y1: Math.max(...bx.map(b => b.y1)),
      base: lines[0][0].base, lh: lines.length > 1 ? (lines[lines.length - 1][0].base - lines[0][0].base) / (lines.length - 1) : main.fs * 1.2, fs: main.fs, key: main.key, b: main.b, it: main.it, b0: main.b, it0: main.it, col, bg, orig: text, text };
    openEditor(p, ed, true);
  }
  // hovering with Edit text: the word under the pointer lights up
  let hoverEl = null, hoverP = -1;
  async function hoverWord(p, e) {
    if (tool !== "edit" || editing) return;
    const v = views[p], b = v.ink.getBoundingClientRect(), x = (e.clientX - b.left) / zoom, y = src(p, (e.clientY - b.top) / zoom);
    let words; try { words = await pageWords(p); } catch (err) { return; }
    const w = words.find(w => { const q = wordBox(w); return x >= q.x0 - 1 && x <= q.x1 + 1 && y >= q.y0 && y <= q.y1; });
    if (!hoverEl) { hoverEl = document.createElement("div"); hoverEl.className = "twhover"; }
    if (!w) { hoverEl.hidden = true; return; }
    if (hoverP !== p || hoverEl.parentElement !== v.el) { v.el.appendChild(hoverEl); hoverP = p; }
    const q = wordBox(w); hoverEl.hidden = false;
    Object.assign(hoverEl.style, { left: (q.x0 - 1) * zoom + "px", top: (disp(p, q.y0) - 1) * zoom + "px", width: (q.x1 - q.x0 + 2) * zoom + "px", height: (q.y1 - q.y0 + 2) * zoom + "px" });
  }
  document.addEventListener("pointermove", e => {
    if (tool !== "edit" || e.buttons || !editorOn()) return;
    const pg = e.target.closest && e.target.closest(".page"); if (!pg) { if (hoverEl) hoverEl.hidden = true; return; }
    hoverWord(+pg.dataset.p, e);
  }, { passive: true });
  async function rasterEdits(g, p, scale) {
    for (const ed of Object.values(doc.edits || {})) {
      if (ed.p !== p) continue;
      await document.fonts.load(cssFont(ed.key, ed.b, ed.it, 20)).catch(() => {});
      const lh = ed.lh || ed.fs * 1.2, lines = ed.text.split("\n");
      g.save(); g.font = cssFont(ed.key, ed.b, ed.it, ed.fs * scale);
      const wmax = Math.max(0, ...lines.map(l => g.measureText(l).width)) / scale;
      g.fillStyle = ed.bg; g.fillRect((ed.x0 - 1) * scale, disp(p, ed.y0) * scale, (Math.max(ed.x1 - ed.x0, wmax) + 2) * scale, Math.max(ed.y1 - ed.y0, (lines.length - 1) * lh + ed.fs * 1.12) * scale);
      g.fillStyle = ed.col; g.textBaseline = "alphabetic";
      lines.forEach((l, i) => g.fillText(l, ed.x0 * scale, disp(p, ed.base + i * lh) * scale));
      g.restore();
    }
  }
  async function exportEdits(out, page, p, tx, ty) {
    const list = Object.values(doc.edits || {}).filter(ed => ed.p === p); if (!list.length) return;
    const { rgb, degrees } = PDFLib;
    const hex = c => { const n = parseInt(String(c).slice(1), 16); return rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };
    out._tpFonts ||= {};
    for (const ed of list) {
      const key = FONTS[ed.key] ? ed.key : "arial";
      out._tpFonts[key] ||= await out.embedFont(await fontFile(FONTS[key].file), { subset: true });
      const font = out._tpFonts[key], ok = new Set(font.getCharacterSet()), lh = ed.lh || ed.fs * 1.2;
      const lines = ed.text.split("\n").map(l => [...l].map(ch => ok.has(ch.codePointAt(0)) ? ch : "?").join(""));
      const wmax = Math.max(0, ...lines.map(l => font.widthOfTextAtSize(l, ed.fs)));
      const h = Math.max(ed.y1 - ed.y0, (lines.length - 1) * lh + ed.fs * 1.12);
      page.drawRectangle({ x: tx(ed.x0 - 1), y: ty(disp(p, ed.y0) + h), width: Math.max(ed.x1 - ed.x0, wmax) + 2, height: h, color: hex(ed.bg) });
      lines.forEach((l, i) => {
        if (!l) return;
        const o = { x: tx(ed.x0), y: ty(disp(p, ed.base + i * lh)), size: ed.fs, font, color: hex(ed.col) };
        if (ed.it) o.xSkew = degrees(12);
        page.drawText(l, o);
        if (ed.b && !/bold/i.test(FONTS[key].file)) page.drawText(l, { ...o, x: o.x + ed.fs * 0.04 });
      });
    }
  }

  // ================= tools that live here =================
  // ---------- ticks: a green tick where you tap, drawn like the answer font would write it ----------
  // handwriting: a teacher's quick tick (a little hook in, a curved flick up that overshoots); serif fonts: an
  // elegant curved tick; everything else: a clean geometric one. It's an ordinary pen stroke, so it can be
  // erased, selected, moved, synced and exported like any writing.
  const TICK_GREEN = "#14873a";
  function tickShape(key) {
    const q = (a, c, b, n) => { const out = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]); } return out; };
    if (key === "hand") {
      const r = () => (Math.random() - 0.5) * 0.05;       // no two ticks quite the same
      return { pts: [[-0.5, -0.47 + r()], ...q([-0.44, -0.41], [-0.2, -0.16 + r()], [0.02, 0.02], 7), ...q([0.02, 0.02], [0.22 + r(), -0.5], [0.8 + r(), -1.05 + r()], 10).slice(1)], w: 2.0, h: 17 };
    }
    if (key === "times" || key === "cambria") return { pts: [...q([-0.36, -0.36], [-0.2, -0.17], [0, 0], 6), ...q([0, 0], [0.24, -0.52], [0.64, -0.94], 9).slice(1)], w: 1.55, h: 15 };
    return { pts: [[-0.36, -0.36], [0, 0], [0.62, -0.88]], w: 1.8, h: 14, sharp: true };
  }
  function placeTick(p, x, y) {
    if (!canEdit()) return;
    const key = (doc.font && doc.font.key) || "clear", T = tickShape(key), H = T.h;
    const s = { id: rid8(), t: "pen", c: TICK_GREEN, w: T.w, pts: T.pts.map(([a, b]) => toAnchor(p, x + a * H, y + b * H)) };
    if (T.sharp) s.sh = 1;
    (doc.strokes[p] ||= []).push(s); pushUndo({ t: "add", p, s }); emit(`s:${p}:${s.id}`); scheduleSave(); _drawInk(p); sideDirty(p);
  }
  // ---------- shapes: drag out a rectangle, circle, line, arrow or triangle, in the pen's colour and size ----------
  // It snaps when you're close to something tidy (a square, a circle, a level / upright / 45° line, an equilateral
  // triangle), says so in the label with its size in cm, and is an ordinary stroke afterwards (undo, erase, select).
  let shapeKind = LS.get("shapeKind") || "rect";
  const shapeBtn = $('.tools .tool[data-tool="shape"]'), shapePop = $("#shapePop");
  function markShape() { $$("#shapePop [data-shape]").forEach(b => { b.classList.toggle("on", b.dataset.shape === shapeKind); b.setAttribute("aria-checked", b.dataset.shape === shapeKind); }); shapeBtn.querySelector("use").setAttribute("href", "#s-" + shapeKind); }
  shapeBtn.addEventListener("click", () => { if (tool === "shape") { markShape(); togglePop(shapePop, shapeBtn, "centre"); } });
  shapePop.addEventListener("click", e => { const b = e.target.closest("[data-shape]"); if (!b) return; shapeKind = b.dataset.shape; LS.set("shapeKind", shapeKind); markShape(); closePops(); toolAuto = false; if (tool !== "shape") setTool("shape"); });
  markShape();
  function shapeFrom(kind, a, b, shift, alt) {
    let [x0, y0] = a, [x1, y1] = b, snapped = "";
    const SNAP = 0.09;
    if (kind === "line" || kind === "arrow") {
      const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), ang = Math.atan2(dy, dx), step = Math.PI / 4, near = Math.round(ang / step) * step;
      if (shift || Math.abs(ang - near) < 5 * Math.PI / 180) { x1 = x0 + L * Math.cos(near); y1 = y0 + L * Math.sin(near); const d = Math.round(Math.abs(near * 180 / Math.PI)) % 180; snapped = d === 0 ? "level" : d === 90 ? "upright" : "45°"; }
      return { s: { kind, a: [x0, y0], b: [x1, y1] }, snapped };
    }
    let w = x1 - x0, h = y1 - y0;
    if (alt) { x0 -= w; y0 -= h; w *= 2; h *= 2; }
    const aw = Math.abs(w), ah = Math.abs(h);
    if (kind === "rect" || kind === "ellipse" || kind === "rtri") {
      if (shift || (Math.max(aw, ah) > 8 && Math.abs(aw - ah) < SNAP * Math.max(aw, ah))) { const m = Math.max(aw, ah); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; snapped = kind === "rect" ? "square" : kind === "ellipse" ? "circle" : "isosceles"; }
    } else if (kind === "tri") {
      const eq = aw * Math.sqrt(3) / 2;
      if (shift || (aw > 8 && Math.abs(ah - eq) < SNAP * eq)) { h = Math.sign(h || 1) * eq; snapped = "equilateral"; }
    }
    const X0 = Math.min(x0, x0 + w), X1 = Math.max(x0, x0 + w), Y0 = Math.min(y0, y0 + h), Y1 = Math.max(y0, y0 + h);
    if (kind === "rect") return { s: { kind: "poly", rect: true, pts: [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]] }, snapped };
    if (kind === "ellipse") { const rx = (X1 - X0) / 2, ry = (Y1 - Y0) / 2; return { s: { kind: "ellipse", cx: X0 + rx, cy: Y0 + ry, rx, ry: snapped ? rx : ry, rot: 0 }, snapped }; }
    const down = h >= 0;                     // the point goes the way you drag
    if (kind === "tri") return { s: { kind: "poly", pts: down ? [[(X0 + X1) / 2, Y0], [X1, Y1], [X0, Y1]] : [[(X0 + X1) / 2, Y1], [X1, Y0], [X0, Y0]] }, snapped };
    return { s: { kind: "poly", pts: [[x0, y0 + h], [x0, y0], [x0 + w, y0 + h]].map(q => [q[0], q[1]]) }, snapped };
  }
  function shapeLabelOf(s, snapped, kind) {
    const base = kind === "tri" || kind === "rtri" ? (kind === "rtri" ? "Right-angled triangle" : "Triangle") : Geo.shapeLabel(s);
    return snapped ? `${base}  ·  ${snapped} ✓` : base;
  }
  function drawShape(p, e) {
    if (!canEdit()) return;
    e.preventDefault();
    const v = views[p], box = () => v.ink.getBoundingClientRect(), pos = ev => [(ev.clientX - box().left) / zoom, (ev.clientY - box().top) / zoom];
    try { v.ink.setPointerCapture(e.pointerId); } catch (err) {}
    const a = pos(e), kind = shapeKind, stroke = { id: rid8(), t: "pen", c: colour, w: width, sh: 1, pts: [], _live: [a] };
    (doc.strokes[p] ||= []).push(stroke); v.drawing = true;
    let last = null, lastSnap = "";
    const mv = ev => {
      if (ev.pointerId !== e.pointerId) return;
      const q = pos(ev); if (Math.hypot(q[0] - a[0], q[1] - a[1]) * zoom < 3) return;
      const r = shapeFrom(kind, a, q, ev.shiftKey, ev.altKey); last = r;
      stroke._live = Shapes.points(r.s, width);
      if (r.snapped && r.snapped !== lastSnap && navigator.vibrate) try { navigator.vibrate(6); } catch (err) {}
      lastSnap = r.snapped;
      Geo.tag(p, q, shapeLabelOf(r.s, r.snapped, kind)); _drawInk(p);
    };
    const up = ev => {
      if (ev.pointerId !== e.pointerId) return;
      v.ink.removeEventListener("pointermove", mv); v.ink.removeEventListener("pointerup", up); v.ink.removeEventListener("pointercancel", up);
      Geo.tag(); v.drawing = false;
      const arr = doc.strokes[p];
      if (!last) { arr.splice(arr.indexOf(stroke), 1); _drawInk(p); return; }       // just a tap
      stroke.pts = stroke._live.map(q => toAnchor(p, q[0], q[1])); delete stroke._live;
      pushUndo({ t: "add", p, s: stroke }); emit(`s:${p}:${stroke.id}`); scheduleSave(); _drawInk(p); sideDirty(p);
    };
    v.ink.addEventListener("pointermove", mv); v.ink.addEventListener("pointerup", up); v.ink.addEventListener("pointercancel", up);
  }
  // ---------- two erasers: the stroke eraser (a whole line at a touch) and the precise one (only what it touches) ----------
  let eraseMode = LS.get("eraseMode") === "area" ? "area" : "stroke";
  const eraseBtn = $('.tools .tool[data-tool="eraser"]'), erasePop = $("#erasePop");
  function markErase() { $$("#erasePop [data-erase]").forEach(b => { b.classList.toggle("on", b.dataset.erase === eraseMode); b.setAttribute("aria-checked", b.dataset.erase === eraseMode); }); eraseBtn.querySelector("use").setAttribute("href", eraseMode === "area" ? "#i-eraser2" : "#i-eraser"); eraseBtn.querySelector(".lbl").textContent = eraseMode === "area" ? "Precise" : "Eraser"; }
  function setEraseMode(m) { eraseMode = m === "area" ? "area" : "stroke"; LS.set("eraseMode", eraseMode); markErase(); }
  eraseBtn.addEventListener("click", () => { if (tool === "eraser" && eraseBtn.dataset.was === "1") { markErase(); togglePop(erasePop, eraseBtn, "centre"); } eraseBtn.dataset.was = "1"; });
  eraseBtn.addEventListener("pointerdown", () => { eraseBtn.dataset.was = tool === "eraser" ? "1" : "0"; });
  erasePop.addEventListener("click", e => { const b = e.target.closest("[data-erase]"); if (!b) return; setEraseMode(b.dataset.erase); closePops(); toolAuto = false; if (tool !== "eraser") setTool("eraser"); });
  markErase();
  // the precise eraser: lines are cut where it passes and only the touched part goes. Each cut piece is a stroke of
  // its own (a "split" undo puts the original back in one step)
  function eraseArea(p, q, out) {
    const arr = doc.strokes[p] || [], R = 5.5 / Math.max(0.6, Math.min(1.6, zoom / 1.5)); let hit = false;
    out.added ||= [];
    for (let i = arr.length - 1; i >= 0; i--) {
      const s = arr[i]; if (!s || s.t === "img" || s._live) continue;
      const pts = dispPts(p, s); if (!pts.length) continue;
      const reach = R + s.w / 2;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const t of pts) { x0 = Math.min(x0, t[0]); y0 = Math.min(y0, t[1]); x1 = Math.max(x1, t[0]); y1 = Math.max(y1, t[1]); }
      if (q[0] < x0 - reach || q[0] > x1 + reach || q[1] < y0 - reach || q[1] > y1 + reach) continue;
      const dense = [];
      for (let k = 0; k < pts.length; k++) {
        dense.push(pts[k]); if (k === pts.length - 1) break;
        const a = pts[k], b = pts[k + 1], d = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.ceil(d / 1.2);
        for (let j = 1; j < m; j++) dense.push([a[0] + (b[0] - a[0]) * j / m, a[1] + (b[1] - a[1]) * j / m]);
      }
      const keep = dense.map(t => Math.hypot(t[0] - q[0], t[1] - q[1]) > reach);
      if (keep.every(Boolean)) continue;
      hit = true; arr.splice(i, 1);
      const ai = out.added.indexOf(s); if (ai >= 0) out.added.splice(ai, 1); else out.push(s);
      let run = []; const pieces = [];
      const flush = () => { if (run.length >= 2) { const n = { ...s, id: rid8(), pts: run.map(t => toAnchor(p, t[0], t[1])) }; delete n.pr; delete n._live; delete n._pr; pieces.push(n); } run = []; };
      dense.forEach((t, k) => keep[k] ? run.push(t) : flush()); flush();
      arr.splice(i, 0, ...pieces); out.added.push(...pieces);
    }
    if (hit) _drawInk(p);
  }
  function pointerDown(p, e, t) {
    if (t === "shape") { drawShape(p, e); return; }
    if (t === "tick") {
      e.preventDefault(); const v = views[p], r = v.ink.getBoundingClientRect();
      placeTick(p, (e.clientX - r.left) / zoom, (e.clientY - r.top) / zoom);
      if (doc && !doc._tickTip) { doc._tickTip = 1; toast("Tap anywhere to tick it. Ticks are ordinary ink: Undo, the eraser or Select remove them.", 3600); }
      return;
    }
    if (e.pointerType === "touch" && t === "edit") { /* a finger: tap a word */ }
    if (t === "snip") { rubber(p, e, "rubber snipbox", R => { if (R.tap) { toast("Drag a box over the part you want to snip."); return; } snip(p, R); }); return; }
    if (t === "edit") { if (editing) { closeEditor(); return; } rubber(p, e, "rubber editbox", R => startEdit(p, R, R.tap)); }
  }
  function toolChanged(t) {
    if (t !== "edit") { closeEditor(); if (hoverEl) hoverEl.hidden = true; }
    $("#editor").classList.toggle("editing-text", t === "edit");
    if (t === "edit" && doc && !doc._editTip) { doc._editTip = 1; toast("Edit text: click a printed word, or drag across several, then type the new wording.", 4200); }
    if (t === "shape") { markShape(); if (doc && !doc._shapeTip) { doc._shapeTip = 1; setTimeout(() => { if (tool === "shape" && shapeBtn.offsetParent) togglePop(shapePop, shapeBtn, "centre"); }, 0); } }
    if (t === "snip" && doc && !doc._snipTip) { doc._snipTip = 1; toast("Snip: drag a box over what you want as a picture.", 3200); }
    const on = $(`.tools .tool[data-tool="${t}"]`); if (on && on.scrollIntoView && slim) on.scrollIntoView({ block: "nearest", inline: "nearest" });
  }


  // ================= exponents and subscripts in typed answers =================
  // ⌘/Ctrl+Shift+= superscript, ⌘/Ctrl+Shift+− subscript: turns the selection into ² or ₂, or (nothing selected)
  // switches a mode on for what you type next. Typing x10^-6, ^2, ^{n+1} or H_2O formats itself when you carry on.
  const SUP = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "−": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", "n": "ⁿ", "i": "ⁱ", "a": "ᵃ", "b": "ᵇ", "c": "ᶜ", "d": "ᵈ", "e": "ᵉ", "f": "ᶠ", "g": "ᵍ", "h": "ʰ", "j": "ʲ", "k": "ᵏ", "l": "ˡ", "m": "ᵐ", "o": "ᵒ", "p": "ᵖ", "r": "ʳ", "s": "ˢ", "t": "ᵗ", "u": "ᵘ", "v": "ᵛ", "w": "ʷ", "x": "ˣ", "y": "ʸ", "z": "ᶻ", "T": "ᵀ" };
  const SUB = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "−": "₋", "=": "₌", "(": "₍", ")": "₎", "a": "ₐ", "e": "ₑ", "o": "ₒ", "x": "ₓ", "h": "ₕ", "k": "ₖ", "l": "ₗ", "m": "ₘ", "n": "ₙ", "p": "ₚ", "s": "ₛ", "t": "ₜ", "i": "ᵢ", "r": "ᵣ", "u": "ᵤ", "v": "ᵥ", "j": "ⱼ" };
  const UNSUP = Object.fromEntries(Object.entries(SUP).map(([a, b]) => [b, a])), UNSUB = Object.fromEntries(Object.entries(SUB).map(([a, b]) => [b, a]));
  const conv = (t, map) => [...t].map(ch => map[ch] || ch).join("");
  const canConv = (t, map) => [...t].every(ch => map[ch] || /\s/.test(ch));
  let scriptMode = null;          // { ta, kind: "sup" | "sub" }
  function putText(ta, a, b, text, caret) {
    ta.setRangeText(text, a, b, "end"); if (caret != null) ta.setSelectionRange(caret, caret);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function setScriptMode(ta, kind) {
    scriptMode = kind ? { ta, kind } : null;
    let tag = $("#scriptTag");
    if (!tag) { tag = document.createElement("div"); tag.id = "scriptTag"; tag.className = "scripttag"; tag.setAttribute("role", "status"); document.body.appendChild(tag); }
    if (!kind) { tag.hidden = true; return; }
    tag.innerHTML = kind === "sup" ? "x<sup>2</sup> Superscript on" : "x<sub>2</sub> Subscript on"; tag.innerHTML += ` <small>${navigator.platform.includes("Mac") ? "⌘" : "Ctrl"}⇧${kind === "sup" ? "=" : "−"} or Space to stop</small>`;
    const r = ta.getBoundingClientRect(); tag.hidden = false; tag.style.left = clamp(r.left, 8, innerWidth - 240) + "px"; tag.style.top = Math.max(8, r.top - 34) + "px";
  }
  document.addEventListener("keydown", e => {
    const ta = e.target; if (!(ta && ta.classList && ta.classList.contains("ans"))) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.shiftKey && (e.code === "Equal" || e.code === "Minus" || e.code === "NumpadAdd" || e.code === "NumpadSubtract")) {
      e.preventDefault(); e.stopPropagation();
      const kind = e.code === "Equal" || e.code === "NumpadAdd" ? "sup" : "sub", map = kind === "sup" ? SUP : SUB, back = kind === "sup" ? UNSUP : UNSUB;
      const a = ta.selectionStart, b = ta.selectionEnd, t = ta.value.slice(a, b);
      if (a !== b) {
        const done = [...t].every(ch => back[ch] || /\s/.test(ch));
        const out = done ? conv(t, back) : conv(t, map);
        if (!done && !canConv(t, map)) toast("Some of those characters have no " + (kind === "sup" ? "superscript" : "subscript") + " form, so they stay as they are.", 2400);
        putText(ta, a, b, out); ta.setSelectionRange(a, a + out.length);
        return;
      }
      setScriptMode(ta, scriptMode && scriptMode.ta === ta && scriptMode.kind === kind ? null : kind);
      return;
    }
    // ^ and _ work straight away: ^ then -4 types ⁻⁴ as you go (x10 before it becomes ×10), _ after a letter then 2 types ₂.
    // The first other key carries on as normal text. ^^ or __ types the character itself; { after it starts a ^{…} group.
    if (!mod && !e.altKey && !ta.classList.contains("code")) {
      if (auto && auto.ta === ta) {
        const k = e.key, map = auto.kind === "sup" ? SUP : SUB, own = auto.kind === "sup" ? "^" : "_";
        const stop = () => { auto = null; showAuto(null); };
        if (k === "Shift" || k === "CapsLock") return;
        if (!auto.n && k === own) { e.preventDefault(); e.stopPropagation(); stop(); putText(ta, ta.selectionStart, ta.selectionEnd, own); return; }
        if (!auto.n && k === "{") { e.preventDefault(); e.stopPropagation(); stop(); putText(ta, ta.selectionStart, ta.selectionEnd, own + "{"); return; }
        if (!auto.n && (k === "Backspace" || k === "Escape")) { e.preventDefault(); e.stopPropagation(); stop(); return; }
        const digit = /^[0-9]$/.test(k), sign = !auto.n && /^[+\-−]$/.test(k), letter = !auto.n && /^[a-zA-Z]$/.test(k) && map[k];
        if (digit || sign || letter) {
          e.preventDefault(); e.stopPropagation();
          putText(ta, ta.selectionStart, ta.selectionEnd, map[k]); auto.n++;
          if (letter) stop();
          timesTen(ta); return;
        }
        stop();                     // anything else: back to normal writing, and the key types as usual
      }
      if (e.key === "^" || (e.key === "_" && /[A-Za-z0-9)\]]$/.test(ta.value.slice(0, ta.selectionStart)))) {
        e.preventDefault(); e.stopPropagation(); auto = { ta, kind: e.key === "^" ? "sup" : "sub", n: 0 }; showAuto(auto); return;
      }
    }
    if (scriptMode && scriptMode.ta === ta && !mod && !e.altKey) {
      if (e.key === " " || e.key === "Enter" || e.key === "Escape" || e.key === "Tab") { setScriptMode(null); if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); } return; }
      if (e.key.length === 1) { const m = (scriptMode.kind === "sup" ? SUP : SUB)[e.key]; if (m) { e.preventDefault(); e.stopPropagation(); putText(ta, ta.selectionStart, ta.selectionEnd, m); if (scriptMode.kind === "sup") timesTen(ta); } }
    }
  }, true);
  document.addEventListener("focusout", e => { if (scriptMode && e.target === scriptMode.ta) setScriptMode(null); if (auto && e.target === auto.ta) { auto = null; showAuto(null); } });
  let auto = null;      // { ta, kind, n }: just after ^ or _
  function showAuto(a) {
    let tag = $("#scriptTag");
    if (!tag) { tag = document.createElement("div"); tag.id = "scriptTag"; tag.className = "scripttag"; tag.setAttribute("role", "status"); document.body.appendChild(tag); }
    if (!a) { if (!scriptMode) tag.hidden = true; return; }
    tag.innerHTML = a.kind === "sup" ? "x<sup>n</sup> Power: type it" : "x<sub>n</sub> Subscript: type it";
    tag.innerHTML += ` <small>${a.kind === "sup" ? "^^" : "__"} for the character itself</small>`;
    const r = caretBox(a.ta); tag.hidden = false; tag.style.left = clamp(r.left - 10, 8, innerWidth - 260) + "px"; tag.style.top = Math.max(8, r.top - 34) + "px";
  }
  // where the caret is on screen (the custom caret if it's showing, else the box)
  function caretBox(ta) { const c = document.querySelector(".page .tcaret:not([hidden])"); return (c || ta).getBoundingClientRect(); }
  // 5.5x10⁻⁴ → 5.5×10⁻⁴ as soon as the power starts
  function timesTen(ta) {
    const c = ta.selectionStart, before = ta.value.slice(0, c), m = before.match(/(\d)\s*[xX*]\s*10([⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)$/);
    if (!m) return;
    const out = `${m[1]}×10${m[2]}`; putText(ta, m.index, c, out, m.index + out.length);
  }

  // {name} → symbol, as soon as the } is typed: {theta} θ, {Delta} Δ, {deg} °, {>=} ≥, {->} →, {ohm} Ω …
  const SYMS = {
    alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", eps: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ", iota: "ι", kappa: "κ", lambda: "λ", lamda: "λ", mu: "μ", nu: "ν", xi: "ξ", omicron: "ο", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", upsilon: "υ", phi: "φ", varphi: "ϕ", chi: "χ", psi: "ψ", omega: "ω",
    Alpha: "Α", Beta: "Β", Gamma: "Γ", Delta: "Δ", Epsilon: "Ε", Zeta: "Ζ", Eta: "Η", Theta: "Θ", Iota: "Ι", Kappa: "Κ", Lambda: "Λ", Mu: "Μ", Nu: "Ν", Xi: "Ξ", Pi: "Π", Rho: "Ρ", Sigma: "Σ", Tau: "Τ", Upsilon: "Υ", Phi: "Φ", Chi: "Χ", Psi: "Ψ", Omega: "Ω",
    times: "×", x: "×", div: "÷", pm: "±", "+-": "±", mp: "∓", "-+": "∓", cdot: "·", dot: "·", deg: "°", degree: "°", degrees: "°", degc: "°C", degC: "°C", degf: "°F", sqrt: "√", root: "√", cbrt: "∛", qrt: "∜", inf: "∞", infinity: "∞", infty: "∞",
    approx: "≈", "~": "≈", "~=": "≈", ne: "≠", neq: "≠", "!=": "≠", "=/=": "≠", le: "≤", leq: "≤", "<=": "≤", ge: "≥", geq: "≥", ">=": "≥", ll: "≪", "<<": "≪", gg: "≫", ">>": "≫", equiv: "≡", "===": "≡", propto: "∝", prop: "∝", sim: "∼",
    sum: "∑", prod: "∏", int: "∫", integral: "∫", oint: "∮", iint: "∬", partial: "∂", d: "∂", nabla: "∇", grad: "∇", del: "∇", "->": "→", to: "→", rightarrow: "→", "<-": "←", leftarrow: "←", "<->": "↔", "=>": "⇒", implies: "⇒", "<=>": "⇔", iff: "⇔", up: "↑", down: "↓", uparrow: "↑", downarrow: "↓", eq: "⇌", rightleftharpoons: "⇌", equilibrium: "⇌",
    therefore: "∴", because: "∵", since: "∵", in: "∈", notin: "∉", subset: "⊂", subseteq: "⊆", supset: "⊃", union: "∪", cup: "∪", intersect: "∩", cap: "∩", forall: "∀", exists: "∃", empty: "∅", emptyset: "∅", not: "¬", and: "∧", or: "∨", xor: "⊕",
    angle: "∠", perp: "⊥", parallel: "∥", par: "∥", triangle: "△", tri: "△", square: "□", circ: "∘", prime: "′", "'": "′", dprime: "″", "''": "″",
    hbar: "ħ", ohm: "Ω", ohms: "Ω", micro: "µ", u: "µ", angstrom: "Å", ell: "ℓ", planck: "ħ", permil: "‰", per: "‰",
    half: "½", third: "⅓", quarter: "¼", "1/2": "½", "1/3": "⅓", "2/3": "⅔", "1/4": "¼", "3/4": "¾", "1/8": "⅛",
    R: "ℝ", real: "ℝ", reals: "ℝ", N: "ℕ", naturals: "ℕ", Z: "ℤ", integers: "ℤ", Q: "ℚ", rationals: "ℚ", C: "ℂ", complex: "ℂ", aleph: "ℵ",
    bar: "‾", hat: "^", vec: "⃗", overline: "‾", ldots: "…", dots: "…", "...": "…", cdots: "⋯", deg2: "²", sq: "²", cubed: "³",
    euro: "€", pound: "£", check: "✓", tick: "✓", cross: "✗", star: "★", heart: "♥", bullet: "•", section: "§", copyright: "©", tm: "™",
  };
  const symOf = n => SYMS[n] ?? SYMS[n.toLowerCase()] ?? null;
  // formats itself once you type past it: 3.2x10^-6 → 3.2×10⁻⁶, x^2 → x², e^{-kt} → e⁻ᵏᵗ, H_2O → H₂O, v_{max} → vₘₐₓ
  document.addEventListener("input", e => {
    const ta = e.target; if (!(ta && ta.classList && ta.classList.contains("ans")) || ta.classList.contains("code") || !e.isTrusted) return;
    if (!e.inputType || !/^insert(Text|FromPaste)?$/.test(e.inputType) && e.inputType !== "insertText") return;
    const c = ta.selectionStart; if (c !== ta.selectionEnd) return;
    const before = ta.value.slice(0, c);
    let m, out = null, from = 0;
    if ((m = before.match(/(\d)\s*[xX*×]\s*10\s*\^\s*\(?([+\-−]?\d+)\)?([^\d)])$/))) { from = m.index; out = `${m[1]}×10${conv(m[2], SUP)}${m[3]}`; }
    else if ((m = before.match(/\^\{([^{}]{1,12})\}$/)) && canConv(m[1], SUP)) { from = m.index; out = conv(m[1], SUP); }
    else if ((m = before.match(/\^\(?([+\-−]?\d+(?:\.\d+)?)\)?([^\d.)])$/))) { from = m.index; out = conv(m[1], SUP).replace(".", "·") + m[2]; }
    else if ((m = before.match(/\^([a-zA-Z])([^a-zA-Z])$/)) && SUP[m[1]]) { from = m.index; out = SUP[m[1]] + m[2]; }
    else if ((m = before.match(/_\{([^{}]{1,12})\}$/)) && canConv(m[1], SUB)) { from = m.index; out = conv(m[1], SUB); }
    else if ((m = before.match(/\{\s*(sqrt|root|cbrt|cuberoot|qrt|4rt)\s*(?:\((.*?)\)|([^{}()]*?))\s*\}$/i)) && (m[2] ?? m[3] ?? "").trim()) {
      // roots: {sqrt(10)} → √10, {sqrt(x+1)} → √(x+1), {cbrt 8} → ∛8
      const sign = /^(cbrt|cuberoot)$/i.test(m[1]) ? "∛" : /^(qrt|4rt)$/i.test(m[1]) ? "∜" : "√", inner = (m[2] ?? m[3]).trim();
      from = m.index; out = sign + (/^[\w.·]+$/.test(inner) ? inner : `(${inner})`);
    }
    else if ((m = before.match(/\{([^{}\s]{1,16})\}$/)) && symOf(m[1]) != null) { from = m.index; out = symOf(m[1]); }
    else if ((m = before.match(/([A-Za-z)\]])_(\d+)(\D)$/))) { from = m.index + m[1].length; out = conv(m[2], SUB) + m[3]; }
    if (out == null) return;
    const o = ta.value.slice(from, c);
    putText(ta, from, c, out, from + out.length);
    // ⌘Z right after puts back what you typed
    lastAuto = { ta, from, out, o, at: Date.now() };
  });
  let lastAuto = null;
  document.addEventListener("keydown", e => {
    const ta = e.target; if (!lastAuto || lastAuto.ta !== ta || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z" || e.shiftKey) return;
    if (Date.now() - lastAuto.at > 4000 || ta.value.slice(lastAuto.from, lastAuto.from + lastAuto.out.length) !== lastAuto.out) { lastAuto = null; return; }
    e.preventDefault(); e.stopPropagation(); const L = lastAuto; lastAuto = null; putText(ta, L.from, L.from + L.out.length, L.o, L.from + L.o.length);
  }, true);

  // ================= keyboard =================
  const TOOL_KEYS = { u: "shape", k: "tick", t: "text", p: "pen", m: "smart", h: "hl", e: "eraser", s: "select", w: "edit", x: "snip", o: "compass", b: "boxes" };
  document.addEventListener("keydown", e => {
    if (!editorOn()) return;
    const a = document.activeElement, typing = a && (/^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName) || a.isContentEditable), mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); openPalette(); return; }
    if ($("#palDlg").open) return;
    if (mod && !e.shiftKey && e.key.toLowerCase() === "z" && !typing && !undoS.length && pageUndo) { e.preventDefault(); undoPages(); return; }
    if (typing || mod || e.altKey) { return; }
    const k = e.key.toLowerCase();
    if (e.key === "Escape" && (openPopEl || $(".menu.smenu"))) { closePops(); e.preventDefault(); return; }
    if (e.key === "Escape" && slim) { expandBar(); return; }
    if (e.key === "/" ) { e.preventDefault(); openPalette(); return; }
    if (boxMode && k !== "b") return;
    if (k === "e" && tool === "eraser" && !e.shiftKey) { e.preventDefault(); setEraseMode(eraseMode === "area" ? "stroke" : "area"); toolFlash(eraseMode === "area" ? "Precise eraser" : "Stroke eraser"); return; }
    if (TOOL_KEYS[k] && !e.shiftKey) { e.preventDefault(); toolAuto = false; setTool(TOOL_KEYS[k]); toolFlash($(`.tools .tool[data-tool="${TOOL_KEYS[k]}"] .lbl`).textContent); return; }
    if (k === "r") { e.preventDefault(); $("#protBtn").click(); return; }
    if (k === "l") { e.preventDefault(); setSide(!sideOn); return; }
    if (k === "[" || k === "]") { e.preventDefault(); scrollToPage(clamp(currentPage() + (k === "]" ? 1 : -1), 0, views.length - 1)); return; }
  }, true);

  // ================= opening and leaving a paper =================
  const _showHome = showHome;
  window.showHome = async function (force) { await pageJob; closePops(); closeEditor(); if ($("#palDlg").open) $("#palDlg").close(); pageUndo = null; wordCache.clear(); await _showHome(force); };
  const _openDoc = openDoc;
  window.openDoc = async function (d, fresh) {
    pageUndo = null; wordCache.clear(); slim = false; bar.classList.remove("slim"); lastY = 0;
    await _openDoc(d, fresh);
    editor.classList.toggle("side-open", sideOn); $("#side").hidden = !sideOn; $("#sideBtn").classList.toggle("on", sideOn);
    if (sideOn) setZoom(fitWidthZoom());
    $("#penMoreBtn").style.setProperty("--c", colour);
    applyBarStyle();
    layoutBar(true); renderSide(); drawAllEdits();
  };
  setTheme(theme());
  $$("#home [data-theme]").forEach(b => b.addEventListener("click", () => setTheme(b.dataset.theme)));
  setPinned(pinned);
  applyBarStyle();

  const extraCmds = [];
  // ---------- a space made by a click and left empty: you didn't mean it, so it goes ----------
  document.addEventListener("input", e => { const ta = e.target; if (ta.classList && ta.classList.contains("ans") && ta.value.trim()) { const r = findRegion(ta.dataset.rid); if (r) delete r._auto; } });
  document.addEventListener("focusout", e => {
    const ta = e.target; if (!(ta.classList && ta.classList.contains("ans"))) return;
    const r = findRegion(ta.dataset.rid); if (!r || !r._auto) return;
    setTimeout(() => {
      if (!document.hasFocus() || document.activeElement === ta || !r._auto) return;      // switched app or window: not "clicked off"
      if (ta.value.trim() || (doc.text[r.id] || "").trim()) { delete r._auto; return; }
      const p = pageOfRegion(r); if (p >= 0) removeRegion(p, r);
    }, 0);
  });
  // ---------- Flag and Code in the toolbar (when there's no margin beside the page for them) ----------
  const ctxGrp = $("#ctxGrp");
  for (const [id, target] of [["#ctxFlag", "#flagFloat"], ["#ctxCode", "#codeFloat"], ["#ctxAi", "#aiFloat"]]) {
    const b = $(id); b.addEventListener("pointerdown", e => e.preventDefault());      // keep the cursor in the answer
    b.addEventListener("click", () => { $(target).click(); });
  }
  function ctx(show, flagged, code, codeOk) {
    if (!ctxGrp) return;
    if (!show) { ctxGrp.hidden = true; return; }
    ctxGrp.hidden = false; $("#ctxFlag").classList.toggle("on", !!flagged); $("#ctxFlag .lbl").textContent = flagged ? "Flagged" : "Flag";
    $("#ctxCode").hidden = !codeOk; $("#ctxCode").classList.toggle("on", !!code);
    placeInd();
  }
  return { ctx, get eraseMode() { return eraseMode; }, eraseArea, setEraseMode, pagesReady, paintTemplate, addCommands: f => extraCmds.push(f), hl, drawImage, exportImage, exportEdits, rasterEdits, drawEdits, drawAllEdits, pointerDown, toolChanged, undoEdit, pagesChanged, setTheme, openPalette, addPage, deletePage, movePage, setSide, get slim() { return slim; }, setSlim };
})();
