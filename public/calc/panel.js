// calc/panel.js — the calculator on the paper: a floating window you drag anywhere (or dock beside the paper),
// that shrinks to a small pill when you don't need it. It's linked to the page:
//   · Insert puts the answer into the answer box you were typing in (⌘/Ctrl+Enter), optionally with the working
//   · the question's own rounding ("give your answer to 3 significant figures", "1 decimal place") is read from the
//     paper and offered as a one-tap rounded answer
//   · From page / drag-and-drop / paste put a number or sum from the paper or your answer into the calculator
//   · a history of everything worked out, each one insertable
// Type on the keyboard while the calculator is focused: numbers, + − * /, ^, ( ), sin cos tan ln log sqrt pi ans,
// x y A–F M, Enter =, Backspace DEL, Esc AC, arrows move. "/" makes a fraction, as the ▫⁄▫ key does.
"use strict";
window.CalcPanel = (() => {
  const Core = window.CalcCore, Ed = Core.Ed, E = Core.E, Models = window.CalcModels;
  const LS = { get: k => { try { return localStorage.getItem("calcp:" + k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem("calcp:" + k, v); } catch (e) {} } };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const BLURB = { fx991ex: "ClassWiz · the A-level standard", fx991cw: "ClassWiz · newest layout", fx83gtx: "GCSE scientific", fxcg50: "Colour graphing", ti84ce: "Graphing · TI" };

  // ---------- the window ----------
  const wrap = document.createElement("section");
  wrap.className = "calcp"; wrap.id = "calcPanel"; wrap.hidden = true; wrap.tabIndex = -1;
  wrap.setAttribute("aria-label", "Calculator");
  wrap.innerHTML = `
    <header class="cp-bar" id="cpBar">
      <span class="cp-grip" aria-hidden="true"></span>
      <button type="button" class="cp-model" id="cpModel" aria-haspopup="menu" title="Change calculator"><b></b><svg viewBox="0 0 10 6"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button>
      <span class="grow"></span>
      <button type="button" class="cp-ib" id="cpHist" title="History" aria-label="History"><svg viewBox="0 0 20 20"><path d="M10 4a6 6 0 1 1-5.6 3.9M4 3v4h4M10 7v3.5l2.5 1.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <button type="button" class="cp-ib" id="cpDock" title="Dock beside the paper" aria-label="Dock beside the paper"><svg viewBox="0 0 20 20"><rect x="3" y="4" width="14" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 4v12" stroke="currentColor" stroke-width="1.6"/></svg></button>
      <button type="button" class="cp-ib" id="cpMin" title="Shrink (Esc twice)" aria-label="Shrink"><svg viewBox="0 0 20 20"><path d="M5 10h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>
      <button type="button" class="cp-ib" id="cpClose" title="Close (C)" aria-label="Close the calculator"><svg viewBox="0 0 20 20"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>
    </header>
    <div class="cp-scale" id="cpScale"><div class="cp-dev" id="cpDev"></div></div>
    <footer class="cp-foot" id="cpFoot">
      <div class="cp-ans" id="cpAns" title="The last answer"><span class="cp-al">Ans</span><span class="cp-av" id="cpAv">0</span></div>
      <div class="cp-round" id="cpRound" hidden></div>
      <div class="cp-acts">
        <button type="button" class="cp-btn" id="cpFrom" title="Put the selected text (from the paper or your answer) into the calculator">From page</button>
        <button type="button" class="cp-btn pri" id="cpIns" title="Put the answer in the answer box you were typing in (⌘/Ctrl+Enter)">Insert <kbd>⌘↵</kbd></button>
      </div>
    </footer>
    <div class="cp-hist" id="cpHistBox" hidden><div class="cp-hh"><b>History</b><span class="grow"></span><label class="cp-chk"><input type="checkbox" id="cpWork"> insert working too</label></div><ol id="cpHistList"></ol></div>
    <div class="cp-menu" id="cpMenu" role="menu" hidden></div>
    <span class="cp-size" id="cpSize" title="Drag to resize"></span>
    <div class="cp-buf" id="cpBuf" hidden></div>`;
  document.body.appendChild(wrap);
  const pill = document.createElement("button");
  pill.type = "button"; pill.className = "calcpill"; pill.id = "calcPill"; pill.hidden = true;
  pill.innerHTML = `<span class="cpp-ico"></span><span class="cpp-t">Ans</span><b class="cpp-v" id="cpPillV">0</b>`;
  pill.title = "Open the calculator";
  document.body.appendChild(pill);
  const $p = id => wrap.querySelector("#" + id);

  let state = LS.get("state") || "closed";          // open | min | closed
  let docked = LS.get("docked") === "1";
  let pos = (() => { try { return JSON.parse(LS.get("pos")) || null; } catch (e) { return null; } })();
  let scale = +LS.get("scale") || 0.82;
  const DOCK_MIN = 300;

  // ---------- drawing ----------
  let lastHtml = "";
  function draw() {
    const dev = $p("cpDev");
    const want = Core.deviceHtml();
    if (want !== lastHtml) {
      // keep the keys (and a held key) if only the screen changed
      const scr = dev.querySelector(".cx-screen"), keysSame = scr && lastHtml.replace(/<div class="cx-lcd">[\s\S]*?<div class="cx-keys">/, "") === want.replace(/<div class="cx-lcd">[\s\S]*?<div class="cx-keys">/, "");
      if (keysSame) scr.innerHTML = Core.screenHtml(); else dev.innerHTML = want;
      lastHtml = want;
    }
    const cv = dev.querySelector("canvas[data-graph]"); const t = Core.top(); if (cv && t && t.draw) t.draw(cv);
    $p("cpModel").querySelector("b").textContent = Core.model().name;
    wrap.dataset.skin = Core.model().skin;
    wrap.classList.toggle("shift", Core.S.shift); wrap.classList.toggle("alpha", Core.S.alpha);
  }
  Core.listeners.add(draw);
  Core.onLast(l => { showAns(l); });
  function showAns(l) {
    const t = l.text || "";
    $p("cpAv").textContent = t || "—"; pill.querySelector(".cpp-v").textContent = shorten(t) || "0";
    if (l.text && l.v !== undefined) addHist(l);
    refreshRound();
  }
  const shorten = t => t.length > 14 ? t.slice(0, 13) + "…" : t;

  // ---------- history ----------
  const hist = [];
  function addHist(l) {
    const src = l.src ? pretty(l.src) : "";
    if (hist.length && hist[0].text === l.text && hist[0].src === src) return;
    hist.unshift({ text: l.text, src, v: l.v }); if (hist.length > 40) hist.pop();
    if (!$p("cpHistBox").hidden) drawHist();
  }
  // the engine's syntax back to something readable for the answer box
  function pretty(s) {
    return s.replace(/frac\(([^,()]+),([^,()]+)\)/g, "($1)/($2)").replace(/sqrt\(/g, "√(").replace(/cbrt\(/g, "∛(").replace(/\^\(([^()]*)\)/g, (m, a) => /^[\d−]+$/.test(a) ? "^" + a : "^(" + a + ")")
      .replace(/ᴇ\(([^()]*)\)/g, "×10^$1").replace(/Ⓟ/g, "P").replace(/Ⓒ/g, "C").replace(/asin\(/g, "sin⁻¹(").replace(/acos\(/g, "cos⁻¹(").replace(/atan\(/g, "tan⁻¹(").replace(/logb\(([^,]+),/g, "log_$1(")
      .replace(/integ\(([^,]+),([^,]+),([^)]+)\)/g, "∫[$2→$3] $1 dx").replace(/\(([\d.]+)\)/g, "$1");
  }
  function drawHist() {
    const ol = $p("cpHistList");
    ol.innerHTML = hist.length ? hist.map((h, i) => `<li><button type="button" data-i="${i}" title="Insert into the answer box">${h.src ? `<span class="hq">${esc(h.src)}</span>` : ""}<span class="ha">= ${esc(h.text)}</span></button><button type="button" class="hu" data-u="${i}" title="Use in the calculator">↥</button></li>`).join("") : `<li class="empty">Nothing yet. Work something out and it shows here.</li>`;
  }
  $p("cpHistList").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.u != null) { const h = hist[+b.dataset.u]; Core.typeText(h.text.replace(/^[a-zθ0-9]+ = /i, "")); return; }
    const h = hist[+b.dataset.i]; if (h) insert(h.text, h.src);
  });
  $p("cpHist").onclick = () => { const box = $p("cpHistBox"); box.hidden = !box.hidden; $p("cpHist").classList.toggle("on", !box.hidden); if (!box.hidden) drawHist(); };
  $p("cpWork").checked = LS.get("work") === "1";
  $p("cpWork").onchange = e => LS.set("work", e.target.checked ? "1" : "0");

  // ---------- the answer box you were typing in ----------
  let lastBox = null, lastSel = null;
  document.addEventListener("focusin", e => { const t = e.target; if (t && t.classList && t.classList.contains("ans") && t.tagName === "TEXTAREA") { lastBox = t; refreshRound(); } }, true);
  document.addEventListener("selectionchange", () => {
    const a = document.activeElement;
    if (a && a.tagName === "TEXTAREA" && a.classList.contains("ans")) { lastSel = { box: a, s: a.selectionStart, e: a.selectionEnd }; }
  });
  function boxAlive() { return lastBox && document.contains(lastBox) ? lastBox : null; }
  function insert(text, src) {
    const ta = boxAlive();
    if (!ta) { copy(text); window.toast && toast("Click into an answer space first. The answer's been copied, so you can also paste it.", 3600); return; }
    const withWork = $p("cpWork").checked && src;
    let put = withWork ? `${src} = ${text}` : text;
    const s = lastSel && lastSel.box === ta ? lastSel.s : ta.value.length, e2 = lastSel && lastSel.box === ta ? lastSel.e : s;
    const before = ta.value.slice(0, s);
    if (before && !/[\s(=]$/.test(before)) put = " " + put;
    ta.focus();
    ta.setRangeText(put, s, e2, "end");
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    lastSel = { box: ta, s: ta.selectionStart, e: ta.selectionEnd };
    flash($p("cpIns"));
  }
  function copy(t) { try { navigator.clipboard.writeText(t); } catch (e) {} }
  const flash = el => { el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); };
  $p("cpIns").onclick = () => { const l = Core.last; insert(roundPick || l.text, l.src ? pretty(l.src) : ""); };

  // ---------- the question's rounding ----------
  let roundPick = null;
  function questionText() {
    const ta = boxAlive(); if (!ta || typeof doc === "undefined" || !doc) return "";
    const id = ta.dataset.rid || "", p = +id.split(":")[0]; const P = doc.pages[p]; if (!P) return "";
    const r = P.regions.find(q => q.id === id); if (!r) return "";
    const items = (P.items || []).filter(i => i.y < r.y0 + 6 && i.y > r.y0 - 320).sort((a, b) => a.y - b.y || a.x - b.x);
    return items.slice(-60).map(i => i.s).join(" ").replace(/\s+/g, " ");
  }
  const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
  function roundingRule(q) {
    let m = q.match(/(\d|one|two|three|four|five|six)\s+(significant\s+figures?|s\.?\s?f\.?)/i);
    if (m) return { sf: WORDS[m[1].toLowerCase()] || +m[1] };
    m = q.match(/(\d|one|two|three|four|five|six)\s+(decimal\s+places?|d\.?\s?p\.?)/i);
    if (m) return { dp: WORDS[m[1].toLowerCase()] || +m[1] };
    if (/nearest\s+(whole\s+number|integer)/i.test(q)) return { dp: 0 };
    m = q.match(/nearest\s+(0\.\d+|10+)/i); if (m) return { step: +m[1] };
    if (/(standard\s+form)/i.test(q)) return { std: 3 };
    if (/exact\s+(value|form|answer)|simplest\s+form|in\s+the\s+form\s+[a-z]\s*√/i.test(q)) return { exact: true };
    return null;
  }
  function roundValue(v, rule) {
    if (typeof v !== "number" || !isFinite(v) || !rule || rule.exact) return null;
    if (rule.sf) { if (v === 0) return "0"; const a = Math.abs(v); if (a >= 1e6 || a < 1e-4) { const ex = Math.floor(Math.log10(a)); return `${(v / 10 ** ex).toPrecision(rule.sf)}×10^${ex}`; } let t = Number(v.toPrecision(rule.sf)).toString(); const digs = t.replace(/^-|\./g, "").replace(/^0+/, ""); if (t.includes(".") || digs.length < rule.sf) { const need = rule.sf - digs.length; if (need > 0) t = (t.includes(".") ? t : t + ".") + "0".repeat(need); } return t.replace(/^-/, "−"); }
    if (rule.dp != null) return v.toFixed(rule.dp).replace(/^-/, "−");
    if (rule.step) return String(Number((Math.round(v / rule.step) * rule.step).toPrecision(12))).replace(/^-/, "−");
    if (rule.std) { const ex = Math.floor(Math.log10(Math.abs(v))); return `${(v / 10 ** ex).toPrecision(rule.std)}×10^${ex}`; }
    return null;
  }
  function refreshRound() {
    const box = $p("cpRound"), l = Core.last;
    const rule = roundingRule(questionText());
    const r = rule ? roundValue(l.v, rule) : null;
    roundPick = null;
    if (!rule || r == null || r === l.text) { box.hidden = true; return; }
    const what = rule.sf ? `${rule.sf} s.f.` : rule.dp != null ? (rule.dp ? `${rule.dp} d.p.` : "nearest whole") : rule.step ? `nearest ${rule.step}` : "standard form";
    box.hidden = false;
    box.innerHTML = `<span>Question wants <b>${what}</b></span><button type="button" class="cp-btn sm" id="cpRoundIns">${esc(r)}</button>`;
    box.querySelector("#cpRoundIns").onclick = () => { insert(r, l.src ? pretty(l.src) : ""); };
  }

  // ---------- from the page ----------
  function selectionText() {
    const a = document.activeElement;
    if (lastSel && lastSel.box && lastSel.s !== lastSel.e) return lastSel.box.value.slice(lastSel.s, lastSel.e);
    if (a && a.tagName === "TEXTAREA" && a.selectionStart !== a.selectionEnd) return a.value.slice(a.selectionStart, a.selectionEnd);
    const s = String(window.getSelection ? getSelection() : ""); if (s.trim()) return s;
    // nothing selected: the sum at the end of the current line of the answer box
    const ta = boxAlive(); if (ta) { const v = ta.value.slice(0, lastSel && lastSel.box === ta ? lastSel.s : ta.value.length); const line = v.slice(v.lastIndexOf("\n") + 1); const m = line.match(/([\d.()+\-−×÷*/^√π²³⁻¹⁰-⁹\s]+)=?\s*$/); if (m && /\d/.test(m[1])) return m[1]; }
    return "";
  }
  $p("cpFrom").onclick = () => {
    const t = selectionText().trim();
    if (!t) { window.toast && toast("Select a number or sum on the paper (or in your answer) first, then press From page.", 3600); return; }
    Core.typeText(t); focusCalc();
  };
  wrap.addEventListener("dragover", e => { if (e.dataTransfer.types.includes("text/plain")) { e.preventDefault(); wrap.classList.add("drop"); } });
  wrap.addEventListener("dragleave", () => wrap.classList.remove("drop"));
  wrap.addEventListener("drop", e => { wrap.classList.remove("drop"); const t = e.dataTransfer.getData("text/plain"); if (t) { e.preventDefault(); Core.typeText(t); focusCalc(); } });

  // ---------- keys (mouse, touch, pen) ----------
  let holdT = 0;
  $p("cpDev").addEventListener("pointerdown", e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    e.preventDefault(); focusCalc();
    const { act, d } = Core.act(b);
    b.classList.add("down");
    Core.press(act, d);
    // DEL and the arrows repeat while held
    if (/^k:(del|left|right|up|down)$/.test(act)) { clearTimeout(holdT); const rep = () => { Core.press(act, d); holdT = setTimeout(rep, 70); }; holdT = setTimeout(rep, 420); }
    const up = () => { b.classList.remove("down"); clearTimeout(holdT); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); };
    addEventListener("pointerup", up); addEventListener("pointercancel", up);
  });
  // menus on the screen can be tapped
  $p("cpDev").addEventListener("click", e => {
    const it = e.target.closest(".mi,.ml-i"); if (!it || it.dataset.i == null) return;
    const t = Core.top(); if (t && t.pick) { t.pick(+it.dataset.i); Core.changed(); }
  });

  // ---------- keys (keyboard) ----------
  const WORDS_K = { sin: "t:sin(|sin(", cos: "t:cos(|cos(", tan: "t:tan(|tan(", asin: "t:asin(|sin⁻¹(", acos: "t:acos(|cos⁻¹(", atan: "t:atan(|tan⁻¹(", arcsin: "t:asin(|sin⁻¹(", arccos: "t:acos(|cos⁻¹(", arctan: "t:atan(|tan⁻¹(", sinh: "t:sinh(|sinh(", cosh: "t:cosh(|cosh(", tanh: "t:tanh(|tanh(", ln: "t:ln(|ln(", log: "t:log(|log(", sqrt: "T:sqrt", cbrt: "T:cbrt", root: "T:root", abs: "T:abs", ans: "t:Ans|Ans", pi: "t:π|π", e: "t:e|e", exp: "k:epow", int: "T:integ", diff: "T:deriv", sum: "T:sigma", frac: "T:frac", ncr: "t:Ⓒ|C", npr: "t:Ⓟ|P", i: "t:i|i", ran: "t:Ran#|Ran#", gcd: "t:GCD(|GCD(", lcm: "t:LCM(|LCM(", pol: "t:Pol(|Pol(", rec: "t:Rec(|Rec(", preans: "t:PreAns|PreAns" };
  let buf = "", eatParen = false;
  const isPrefix = b => Object.keys(WORDS_K).some(w => w.startsWith(b));
  function flushBuf() {
    if (!buf) return false;
    const w = WORDS_K[buf]; const had = buf; buf = ""; showBuf();
    if (w) { send(w); eatParen = /\($/.test(w); return eatParen; }
    window.toast && toast(`“${had}” isn't a calculator word. Try sin, cos, tan, ln, log, sqrt, pi, ans.`, 2600);
    return false;
  }
  const showBuf = () => { const b = $p("cpBuf"); b.hidden = !buf; b.textContent = buf; };
  function send(act) {
    const m = /^t:([^|]*)\|?(.*)$/.exec(act);
    if (m) Core.press("t:" + m[1], m[2] || m[1]); else Core.press(act);
  }
  function keyAct(e) {
    const k = e.key;
    if (/^[0-9.]$/.test(k)) return "t:" + k;
    const map = { "+": "t:+|+", "-": "t:−|−", "*": "t:×|×", "×": "t:×|×", "÷": "t:÷|÷", "(": "t:(", ")": "t:)", ",": "t:,|,", "^": "T:pow", "!": "t:!|!", "%": "t:%|%", "=": "k:exe", "Enter": "k:exe", "Backspace": "k:del", "Delete": "k:ac", "ArrowLeft": "k:left", "ArrowRight": "k:right", "ArrowUp": "k:up", "ArrowDown": "k:down", "²": "t:²|²", "³": "t:³|³", "π": "t:π|π", "√": "T:sqrt" };
    if (map[k]) return map[k];
    if (/^[A-FM]$/.test(k)) return "v:" + k;
    if (k === "x" || k === "y" || k === "X" || k === "Y") return Core.fam() === "ti" ? "v:" + k.toUpperCase() : "v:" + k.toLowerCase();
    return null;
  }
  // keys go to the calculator before TypePDF's own shortcuts (/, letters for tools …) while it has the focus
  const calcFocused = () => { const a = document.activeElement; return a && (a === wrap || (wrap.contains(a) && !a.closest("input,select,textarea"))); };
  window.addEventListener("keydown", e => { if (calcFocused() && onKey(e) !== false) e.stopImmediatePropagation(); }, true);
  function onKey(e) {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key === "Enter") { e.preventDefault(); $p("cpIns").click(); return; }
    if (mod && e.key.toLowerCase() === "c") { e.preventDefault(); copy(Core.last.text); window.toast && toast("Answer copied.", 1500); return; }
    if (mod) return false;
    if (e.key === "Escape") {
      e.preventDefault(); e.stopPropagation();
      if (buf) { buf = ""; showBuf(); return; }
      if (!$p("cpMenu").hidden) { $p("cpMenu").hidden = true; return; }
      if (Core.S.stack.length > 1) { Core.press("k:back"); return; }
      const now = Date.now(); if (now - (wrap._esc || 0) < 600) { minimise(); return; } wrap._esc = now;
      Core.press("k:ac"); return;
    }
    if (e.key === "Tab" || e.key === "Shift" || e.key === "Alt" || /^F\d+$/.test(e.key)) return false;
    // letters: function words (sin, ln, sqrt, pi, ans …)
    if (/^[a-z]$/.test(e.key) && !(e.key === "x" || e.key === "y") || (buf && /^[a-z]$/.test(e.key))) {
      e.preventDefault(); e.stopPropagation();
      const nb = buf + e.key;
      eatParen = false;
      if (isPrefix(nb)) { buf = nb; showBuf(); if (WORDS_K[buf] && !Object.keys(WORDS_K).some(w => w !== buf && w.startsWith(buf))) flushBuf(); return; }
      flushBuf(); if (isPrefix(e.key)) { buf = e.key; showBuf(); } return;
    }
    // "/" makes a fraction with what you've just typed on top, the way 1/3 reads
    if (e.key === "/") {
      e.preventDefault(); if (buf) flushBuf(); eatParen = false;
      const t = Core.top(); if (t.kind === "calc" && !t.res) { Ed.insertTemplate(t.ed, "frac", 0); Core.changed(); } else Core.press("T:frac");
      return;
    }
    const a = keyAct(e); if (!a) { if (e.key.length === 1) e.preventDefault(); return; }
    e.preventDefault(); e.stopPropagation();
    if (buf) flushBuf();
    const eat = eatParen; eatParen = false;
    if (a === "t:(" && eat) return;
    send(a);
    pressGlow(a);
  }
  // light up the key that matches what was typed
  function pressGlow(a) {
    const want = a.replace(/\|.*$/, "");
    const b = [...$p("cpDev").querySelectorAll(".ck")].find(x => (x.dataset.act || "") === want); if (!b) return;
    b.classList.add("down"); setTimeout(() => b.classList.remove("down"), 110);
  }
  wrap.addEventListener("paste", e => { const t = e.clipboardData && e.clipboardData.getData("text/plain"); if (t && !e.target.closest("input,textarea")) { e.preventDefault(); Core.typeText(t); } });
  function focusCalc() { if (document.activeElement !== wrap && !wrap.contains(document.activeElement)) wrap.focus({ preventScroll: true }); }
  wrap.addEventListener("pointerdown", e => { if (!e.target.closest("button,input,label,ol")) focusCalc(); });

  // ---------- model menu ----------
  $p("cpModel").onclick = e => {
    e.stopPropagation();
    const m = $p("cpMenu");
    if (!m.hidden) { m.hidden = true; return; }
    m.innerHTML = Models.ORDER.map(id => `<button type="button" role="menuitemradio" aria-checked="${id === Core.S.model}" data-m="${id}"><span class="cpm-sw sw-${Models.M[id].skin}"></span><span><b>${esc(Models.M[id].name)}</b><small>${esc(BLURB[id])}</small></span></button>`).join("")
      + `<div class="cpm-sz"><span>Size</span><input type="range" min="0.6" max="1.25" step="0.01" value="${scale}" id="cpSz" aria-label="Calculator size"></div>`
      + `<p class="cpm-tip">Type on your keyboard: numbers, + − * / ^ ( ), <b>sin</b> <b>sqrt</b> <b>pi</b> <b>ans</b>, x y A–F, Enter =, Backspace DEL, Esc AC. ⌘/Ctrl+Enter puts the answer in your answer box.</p>`;
    m.hidden = false;
    m.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { Core.setModel(b.dataset.m); m.hidden = true; lastHtml = ""; draw(); fit(); });
    m.querySelector("#cpSz").oninput = ev => { scale = +ev.target.value; LS.set("scale", String(scale)); fit(); };
  };
  document.addEventListener("pointerdown", e => { if (!e.target.closest("#cpMenu,#cpModel")) $p("cpMenu").hidden = true; });

  // ---------- open, shrink, dock, drag ----------
  function fit() {
    // the device is drawn at a fixed size and scaled to the panel
    const dev = $p("cpDev"), sc = $p("cpScale");
    dev.style.transform = "none";
    const w = dev.offsetWidth, h = dev.offsetHeight;
    let k = scale;
    if (docked) { const room = Math.max(DOCK_MIN, dockW()) - 24; k = Math.min(room / w, (innerHeight - 170) / h); }
    else k = Math.min(scale, (innerHeight - 150) / h);
    dev.style.transform = `scale(${k})`;
    sc.style.width = w * k + "px"; sc.style.height = h * k + "px";
    if (!docked) place();
  }
  function dockW() { return Math.round(Math.min(440, Math.max(DOCK_MIN, innerWidth * 0.3))); }
  function place() {
    const W = wrap.offsetWidth, H = wrap.offsetHeight;
    if (!pos) pos = { x: innerWidth - W - 24, y: Math.max(70, innerHeight - H - 24) };
    pos.x = Math.min(Math.max(8, pos.x), innerWidth - W - 8); pos.y = Math.min(Math.max(8, pos.y), Math.max(8, innerHeight - H - 8));
    wrap.style.left = pos.x + "px"; wrap.style.top = pos.y + "px";
  }
  function layout() {
    const ed = document.getElementById("editor");
    const on = state === "open" && docked && ed && !ed.hidden;
    if (ed) { ed.style.setProperty("--calc-w", on ? dockW() + "px" : "0px"); ed.classList.toggle("calc-docked", on); }
    wrap.classList.toggle("docked", docked);
    if (docked) { wrap.style.left = ""; wrap.style.top = ""; wrap.style.width = on ? dockW() + "px" : ""; }
    else wrap.style.width = "";
    $p("cpDock").title = docked ? "Float over the paper" : "Dock beside the paper";
    $p("cpDock").setAttribute("aria-label", $p("cpDock").title);
    $p("cpDock").classList.toggle("on", docked);
  }
  function refit() {
    if (typeof doc === "undefined" || !doc || typeof setZoom !== "function") return;
    try { const wasFit = Math.abs(zoom - fitZoom) < 0.01; setTimeout(() => { if (wasFit) setZoom(fitWidthZoom()); window.dispatchEvent(new Event("resize")); }, 320); } catch (e) {}
  }
  function open() {
    state = "open"; LS.set("state", state);
    wrap.hidden = false; pill.hidden = true;
    lastHtml = ""; draw(); layout(); fit();
    wrap.classList.remove("in"); void wrap.offsetWidth; wrap.classList.add("in");
    focusCalc(); btnState(); if (docked) refit();
  }
  function minimise() {
    state = "min"; LS.set("state", state);
    wrap.hidden = true; pill.hidden = false; layout(); btnState(); if (docked) refit();
    const r = pos || { x: innerWidth - 200, y: innerHeight - 80 };
    pill.style.left = Math.min(innerWidth - 170, Math.max(8, docked ? innerWidth - 190 : r.x)) + "px"; pill.style.top = Math.min(innerHeight - 56, Math.max(8, docked ? innerHeight - 70 : r.y)) + "px";
    const a = document.activeElement; if (a && wrap.contains(a)) a.blur();
  }
  function close() { state = "closed"; LS.set("state", state); wrap.hidden = true; pill.hidden = true; layout(); btnState(); if (docked) refit(); }
  function toggle() { if (state === "open") close(); else open(); }
  $p("cpMin").onclick = minimise; $p("cpClose").onclick = close; pill.onclick = open;
  $p("cpDock").onclick = () => { docked = !docked; LS.set("docked", docked ? "1" : "0"); layout(); fit(); refit(); };
  // drag by the title bar; drag the pill too
  function dragFrom(el, onMove, onEnd) {
    el.addEventListener("pointerdown", e => {
      if (e.target.closest("button:not(.calcpill),input") && el !== pill) return;
      if (docked && el !== pill && el !== $p("cpSize")) return;
      e.preventDefault(); el.setPointerCapture(e.pointerId);
      const x0 = e.clientX, y0 = e.clientY; let moved = false;
      const mv = ev => { if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) > 3) moved = true; onMove(ev.clientX - x0, ev.clientY - y0, ev); };
      const up = ev => { el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); onEnd && onEnd(moved, ev); };
      el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up);
      onMove(0, 0, e, true);
    });
  }
  let start = null;
  dragFrom($p("cpBar"), (dx, dy, e, first) => { if (first) { start = { ...(pos || { x: wrap.offsetLeft, y: wrap.offsetTop }) }; wrap.classList.add("dragging"); return; } pos = { x: start.x + dx, y: start.y + dy }; place(); }, () => { wrap.classList.remove("dragging"); LS.set("pos", JSON.stringify(pos)); });
  $p("cpBar").addEventListener("dblclick", e => { if (e.target.closest("button")) return; docked = !docked; LS.set("docked", docked ? "1" : "0"); layout(); fit(); refit(); });
  let ps = null;
  dragFrom(pill, (dx, dy, e, first) => { if (first) { ps = { x: pill.offsetLeft, y: pill.offsetTop }; return; } pill.style.left = ps.x + dx + "px"; pill.style.top = ps.y + dy + "px"; }, (moved) => { if (moved) { pill._moved = Date.now(); pos = { x: pill.offsetLeft, y: pill.offsetTop }; LS.set("pos", JSON.stringify(pos)); } });
  pill.addEventListener("click", e => { if (pill._moved && Date.now() - pill._moved < 300) { e.stopImmediatePropagation(); } }, true);
  let s0 = null;
  dragFrom($p("cpSize"), (dx, dy, e, first) => { if (first) { s0 = scale; return; } scale = Math.min(1.25, Math.max(0.55, s0 + (dx + dy) / 900)); fit(); }, () => LS.set("scale", String(scale)));
  addEventListener("resize", () => { if (state === "open") { layout(); fit(); } });

  // ---------- the toolbar button, C, ⌘K ----------
  let btn = null;
  function btnState() { if (btn) { btn.classList.toggle("on", state === "open"); btn.setAttribute("aria-pressed", state === "open"); } }
  function addButton() {
    if (document.getElementById("calcBtn")) { btn = document.getElementById("calcBtn"); btn.onclick = toggle; btnState(); return; }
    const ref = document.getElementById("refBtn") || document.getElementById("jumpBtn");
    if (!ref) return;
    btn = document.createElement("button");
    btn.id = "calcBtn"; btn.className = "tb"; btn.type = "button";
    btn.title = "Calculator: fx-991EX and others, linked to your answers (C)";
    btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="2.8" width="14" height="18.4" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.7"/><rect x="8" y="5.6" width="8" height="3.6" rx="0.8" fill="currentColor" opacity=".35"/><circle cx="9" cy="12.6" r="1.05" fill="currentColor"/><circle cx="12" cy="12.6" r="1.05" fill="currentColor"/><circle cx="15" cy="12.6" r="1.05" fill="currentColor"/><circle cx="9" cy="16.2" r="1.05" fill="currentColor"/><circle cx="12" cy="16.2" r="1.05" fill="currentColor"/><circle cx="15" cy="16.2" r="1.05" fill="currentColor"/></svg><span class="lbl">Calc</span>`;
    ref.parentNode.insertBefore(btn, ref.nextSibling);
    btn.onclick = toggle; btnState();
  }
  addButton();
  document.addEventListener("keydown", e => {
    if (typeof doc === "undefined" || !doc || document.getElementById("editor").hidden || e.metaKey || e.ctrlKey || e.altKey) return;
    const a = document.activeElement; if (a && (/^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName) || a.isContentEditable || wrap.contains(a))) return;
    if (e.key.toLowerCase() === "c" && !e.shiftKey) { e.preventDefault(); toggle(); }
  }, true);
  if (window.Studio && Studio.addCommands) Studio.addCommands(add => {
    add("Paper", state === "open" ? "Hide the calculator" : "Calculator (fx-991EX, CG50, TI-84 …)", "cmd", "C", toggle, "calculator calc casio classwiz fx 991 ti 84 graph graphing scientific equation solver");
    add("Paper", "Put the selected sum into the calculator", "cmd", "", () => { open(); $p("cpFrom").click(); }, "calculator selection send evaluate");
    add("Paper", "Insert the calculator's answer", "cmd", "", () => $p("cpIns").click(), "calculator ans answer insert paste");
  });

  // ---------- maths papers ----------
  function isMaths() {
    if (typeof doc === "undefined" || !doc) return false;
    const name = doc.name || "";
    if (/math|further|statistic|mechanic|\bpure\b|\b(9MA0|8MA0|9FM0|8FM0|4MA1|4PM1|1MA1|8300|8365|H240|H640|H245|7357|7356|WMA1|WST0|WME0|0580|0606)\b/i.test(name)) return true;
    const words = doc.pages.slice(0, 4).map(P => (P && P.items || []).map(i => i.s).join(" ")).join(" ");
    if (/\b(mathematics|further mathematics|statistics|mechanics|pure mathematics)\b/i.test(words)) return true;
    const hits = (words.match(/\b(simplify|solve|expand|factorise|differentiate|integrate|equation|gradient|coordinates|probability|sector|hence|show that|surd|quadratic|simultaneous|significant figures)\b/gi) || []).length;
    return hits >= 5;
  }
  const _openDoc = window.openDoc;
  if (_openDoc) window.openDoc = async function (d, fresh) {
    await _openDoc(d, fresh);
    const maths = isMaths();
    document.getElementById("editor") && document.getElementById("editor").classList.toggle("maths-paper", maths);
    if (btn) btn.classList.toggle("maths", maths);
    if (maths) {
      if (window.Maths && !Maths.working && LS.get("mathAuto") !== "done") { Maths.setWorking(true); LS.set("mathAuto", "done"); }
      if (LS.get("mathsSeen") !== "1") { LS.set("mathsSeen", "1"); window.toast && toast("Maths paper: the calculator is one tap away (C). Its answers go straight into your answer box.", 5200); }
      if (state === "open" || (state !== "closed" && LS.get("autoOpen") !== "0")) open();
      else if (state === "min") minimise();
    } else if (state === "open") open(); else if (state === "min") minimise();
    layout();
  };
  const _showHome = window.showHome;
  if (_showHome) window.showHome = async function (force) { wrap.hidden = true; pill.hidden = true; const ed = document.getElementById("editor"); if (ed) ed.style.setProperty("--calc-w", "0px"); return _showHome(force); };

  draw();
  return { open, close, minimise, toggle, insert, isMaths, get state() { return state; }, roundingRule, roundValue };
})();
