// maths.js — calculator-style maths in typed answers.
//
//  · Roots and fractions you type into: {sqrt makes √ with a box to type in, a bar over it shows exactly where the
//    root ends, and the arrow keys step in and out of it the way a calculator does. {cbrt ∛, {4rt ∜, {frac a fraction
//    (top in small raised figures, bottom in small lowered ones: ¹²⁄₃₄), ↑ ↓ between top and bottom.
//    In the text a box is an invisible "start" (U+2061) and "end" (U+2063) mark, so answers stay plain text: they
//    sync, export and go to the AI like any other answer.
//  · Maths working: when what's just before the cursor is a sum TypePDF can work out, a faint "= answer" shows;
//    Tab writes it in. Nothing shows (and Tab does what it always does) unless it really is a sum.
"use strict";
window.Maths = (() => {
  const O = "⁡", C = "⁣", ROOTS = "√∛∜", FR = "⁄";
  const LS = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  const SUP = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "−": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", "n": "ⁿ", "i": "ⁱ", "a": "ᵃ", "b": "ᵇ", "c": "ᶜ", "d": "ᵈ", "e": "ᵉ", "f": "ᶠ", "g": "ᵍ", "h": "ʰ", "j": "ʲ", "k": "ᵏ", "l": "ˡ", "m": "ᵐ", "o": "ᵒ", "p": "ᵖ", "r": "ʳ", "s": "ˢ", "t": "ᵗ", "u": "ᵘ", "v": "ᵛ", "w": "ʷ", "x": "ˣ", "y": "ʸ", "z": "ᶻ" };
  const SUB = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "−": "₋", "=": "₌", "(": "₍", ")": "₎", "a": "ₐ", "e": "ₑ", "o": "ₒ", "x": "ₓ", "h": "ₕ", "k": "ₖ", "l": "ₗ", "m": "ₘ", "n": "ₙ", "p": "ₚ", "s": "ₛ", "t": "ₜ", "i": "ᵢ", "r": "ᵣ", "u": "ᵤ", "v": "ᵥ", "j": "ⱼ" };
  const UNSUP = Object.fromEntries(Object.entries(SUP).map(([a, b]) => [b, a])), UNSUB = Object.fromEntries(Object.entries(SUB).map(([a, b]) => [b, a]));
  UNSUP["⁻"] = "-"; UNSUB["₋"] = "-";
  const isAns = el => el && el.classList && el.classList.contains("ans") && !el.classList.contains("code");
  function put(ta, a, b, text, caret) {
    ta.setRangeText(text, a, b, "end"); if (caret != null) ta.setSelectionRange(caret, caret);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  }
  // ---------- the boxes in a piece of text ----------
  function closeOf(v, s) { let d = 0; for (let j = s + 1; j < v.length; j++) { if (v[j] === O) d++; else if (v[j] === C) { if (!d) return j; d--; } } return -1; }
  function openOf(v, e) { let d = 0; for (let j = e - 1; j >= 0; j--) { if (v[j] === C) d++; else if (v[j] === O) { if (!d) return j; d--; } } return -1; }
  // the box the caret is in: {s: index of its start mark, e: its end mark, kind: root | num | den | box}
  function slotAt(v, i) {
    let d = 0;
    for (let j = i - 1; j >= 0; j--) {
      if (v[j] === C) d++;
      else if (v[j] === O) { if (d) { d--; continue; } const e = closeOf(v, j); if (e < i) return null; return { s: j, e, kind: kindOf(v, j, e) }; }
    }
    return null;
  }
  function kindOf(v, s, e) { if (ROOTS.includes(v[s - 1])) return "root"; if (v[e + 1] === FR) return "num"; if (v[s - 1] === FR) return "den"; return "box"; }
  function structures(v) { const out = []; for (let s = 0; s < v.length; s++) if (v[s] === O) { const e = closeOf(v, s); if (e > 0) out.push({ s, e, kind: kindOf(v, s, e), depth: depthAt(v, s) }); } return out; }
  function depthAt(v, i) { let d = 0; for (let j = 0; j < i; j++) { if (v[j] === O) d++; else if (v[j] === C) d--; } return d; }

  // ---------- making them: {sqrt {root {cbrt {4rt {frac ----------
  const MAKERS = [[/\{(?:sqrt|root)$/i, "√"], [/\{(?:cbrt|cuberoot)$/i, "∛"], [/\{(?:4rt|qrt|fourthroot)$/i, "∜"], [/\{frac$/i, "frac"]];
  document.addEventListener("input", e => {
    const ta = e.target; if (!isAns(ta) || !e.isTrusted || !/^insert/.test(e.inputType || "")) return;
    const c = ta.selectionStart; if (c !== ta.selectionEnd) return;
    const before = ta.value.slice(0, c);
    for (const [re, what] of MAKERS) {
      const m = before.match(re); if (!m) continue;
      const a = c - m[0].length;
      if (what === "frac") put(ta, a, c, O + C + FR + O + C, a + 1);
      else put(ta, a, c, what + O + C, a + 2);
      hint(ta, what === "frac" ? "Fraction: type the top, ↓ or → for the bottom, → again to leave it" : "Type what goes under the root. → leaves it, ← steps back in");
      return;
    }
  });
  let hintT = 0, hinted = new Set(LS.get("mathHints") ? JSON.parse(LS.get("mathHints")) : []);
  function hint(ta, msg) { if (hinted.has(msg)) return; hinted.add(msg); LS.set("mathHints", JSON.stringify([...hinted])); clearTimeout(hintT); hintT = setTimeout(() => toast(msg, 4200), 60); }

  // ---------- keys inside them ----------
  document.addEventListener("keydown", e => {
    const ta = e.target; if (!isAns(ta) || e.metaKey || e.ctrlKey || e.altKey) return;
    const v = ta.value, i = ta.selectionStart, collapsed = i === ta.selectionEnd;
    const go = (n, ev = e) => { ev.preventDefault(); ev.stopPropagation(); ta.setSelectionRange(n, n); };
    if (e.key === "Tab" && !e.shiftKey && ghost.on && ghost.ta === ta) { e.preventDefault(); e.stopPropagation(); acceptGhost(); return; }
    if (e.key === "Escape" && ghost.on && ghost.ta === ta) { e.preventDefault(); e.stopPropagation(); ghost.dismissed = ghost.key; hideGhost(); return; }
    if (!v.includes(O) && !v.includes(C)) return;
    if (!collapsed || e.shiftKey) {
      if (e.key === "Backspace" || e.key === "Delete") return;        // a selection is deleted as usual; stray marks are tidied below
      return;
    }
    const slot = slotAt(v, i);
    if (e.key === "ArrowRight") {
      if (v[i] === C) return go(v[i + 1] === FR && v[i + 2] === O ? i + 3 : i + 1);
      if (v[i] === O) return go(i + 1);
      if (ROOTS.includes(v[i]) && v[i + 1] === O) return go(i + 2);
    }
    if (e.key === "ArrowLeft") {
      if (v[i - 1] === O) { if (v[i - 2] === FR && v[i - 3] === C) return go(i - 3); if (ROOTS.includes(v[i - 2])) return go(i - 2); return go(i - 1); }
      if (v[i - 1] === C) return go(i - 1);
    }
    if (e.key === "ArrowDown" && slot && slot.kind === "num") return go(slot.e + 3);
    if (e.key === "ArrowUp" && slot && slot.kind === "den") return go(slot.s - 2);
    if (e.key === "Home" || e.key === "End") return;
    if (e.key === "Backspace") {
      if (v[i - 1] === C) return go(i - 1);                                       // just behind a box: step into it
      if (v[i - 1] === O && slot) {                                               // at the start of a box
        e.preventDefault(); e.stopPropagation();
        if (slot.kind === "den") { ta.setSelectionRange(slot.s - 2, slot.s - 2); return; }   // bottom → top
        if (slot.kind === "num") {
          const ds = slot.e + 2, de = closeOf(v, ds), top = v.slice(slot.s + 1, slot.e), bot = v.slice(ds + 1, de);
          const plain = (top || bot) ? conv(top, UNSUP) + "/" + conv(bot, UNSUB) : "";
          put(ta, slot.s, de + 1, plain, slot.s + (top ? conv(top, UNSUP).length : 0));
          return;
        }
        const from = slot.kind === "root" ? slot.s - 1 : slot.s, inner = v.slice(slot.s + 1, slot.e);
        put(ta, from, slot.e + 1, inner, from);                                   // a root goes; what was under it stays
        return;
      }
    }
    if (e.key === "Delete" && (v[i] === O || v[i] === C || (ROOTS.includes(v[i]) && v[i + 1] === O))) return go(v[i] === C ? i + 1 : i + (v[i] === O ? 1 : 2));
    // old habits: {sqrt(10)} and {frac} still come out right. A ( or space straight after {sqrt is dropped (the box is the
    // bracket), and ) or } at the end of a box steps out of it
    if (slot && i === slot.s + 1 && slot.e === slot.s + 1 && (e.key === "(" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); if (e.key === "(") parenOpened.set(ta, slot.s); return; }
    if (slot && i === slot.e && (e.key === "}" || (e.key === ")" && parenOpened.get(ta) === slot.s))) { e.preventDefault(); e.stopPropagation(); if (e.key === ")") { parenOpened.delete(ta); closedAt.set(ta, slot.e + 1); } ta.setSelectionRange(slot.e + 1, slot.e + 1); return; }
    if (e.key === "}" && closedAt.get(ta) === i) { e.preventDefault(); e.stopPropagation(); closedAt.delete(ta); return; }   // the } of {sqrt(10)}
    // typing in the top or bottom of a fraction: small raised / lowered figures where they exist
    if (slot && (slot.kind === "num" || slot.kind === "den") && e.key.length === 1) {
      const m = (slot.kind === "num" ? SUP : SUB)[e.key];
      if (m) { e.preventDefault(); e.stopPropagation(); put(ta, i, i, m, i + 1); }
    }
  }, true);
  const conv = (t, map) => [...t].map(ch => map[ch] || ch).join("");
  const parenOpened = new WeakMap(), closedAt = new WeakMap();

  // ---------- drawing: the bar over a root, the box you're typing in ----------
  function clearFx(ta) { const host = ta.parentElement; if (!host) return; host.querySelectorAll(`.mfx[data-rid="${ta.dataset.rid}"]`).forEach(x => x.remove()); }
  function drawFx(ta, active) {
    clearFx(ta);
    const v = ta.value; if (!v.includes(O) || !ta.parentElement) return;
    const host = ta.parentElement, fs = parseFloat(getComputedStyle(ta).fontSize) || 12, col = getComputedStyle(ta).color, caret = active ? ta.selectionStart : -1;
    const mk = (cls, st) => { const d = document.createElement("i"); d.className = "mfx " + cls; d.dataset.rid = ta.dataset.rid; Object.assign(d.style, st); host.appendChild(d); return d; };
    for (const S of structures(v)) {
      const a = caretRect(ta, S.s + 1), b = caretRect(ta, S.e);
      if (Math.abs(a.y - b.y) > 2) continue;                      // runs over a line break: no bar
      const inside = caret > S.s && caret <= S.e, empty = S.e === S.s + 1;
      const top = a.y + a.h * 0.5 - fs * 0.62 - S.depth * fs * 0.09;
      if (S.kind === "root") {
        const r0 = caretRect(ta, S.s);                            // just before the start mark = right edge of the √
        mk("mbar" + (inside ? " on" : ""), { left: r0.x - fs * 0.04 + "px", top: top + "px", width: Math.max(b.x - r0.x + fs * 0.12, empty ? fs * 0.6 : 0) + "px", height: Math.max(1, fs * 0.065) + "px", background: inside ? "" : col });
      }
      if (inside) mk("mslot", { left: a.x - 1 + "px", top: (S.kind === "num" ? top - fs * 0.05 : S.kind === "den" ? a.y + a.h * 0.5 - fs * 0.15 : top + fs * 0.08) + "px", width: Math.max(b.x - a.x + 2, fs * 0.55) + "px", height: (S.kind === "root" ? fs * 0.98 : fs * 0.62) + "px" });
      else if (empty) mk("mph", { left: a.x + "px", top: (S.kind === "den" ? a.y + a.h * 0.5 - fs * 0.1 : top + fs * 0.1) + "px", width: fs * 0.5 + "px", height: (S.kind === "root" ? fs * 0.8 : fs * 0.55) + "px" });
    }
  }
  function drawPage(p) { const P = doc && doc.pages[p]; if (!P) return; for (const r of P.regions) if (r._el && (doc.text[r.id] || "").includes(O)) drawFx(r._el, r._el === document.activeElement); }
  const _layoutPage = window.layoutPage; window.layoutPage = function (p, m) { _layoutPage(p, m); try { drawPage(p); } catch (e) {} };
  const _fitRegion = window.fitRegion; window.fitRegion = function (p, r) { const out = _fitRegion(p, r); try { if (r._el && (r._el.value || "").includes(O)) drawFx(r._el, r._el === document.activeElement); } catch (e) {} return out; };
  document.addEventListener("focusout", e => { if (isAns(e.target)) { const ta = e.target; setTimeout(() => { drawFx(ta, false); if (ghost.ta === ta) hideGhost(); }, 0); } });

  // ---------- maths working: "= answer" on Tab ----------
  let working = LS.get("mathWork") !== "0";
  const ghost = { on: false, ta: null, el: null, text: "", key: "", dismissed: "", res: null };
  const answers = new WeakMap();     // answer box → the answers Tab wrote in it, with their full values (for "ans")
  function setWorking(on) { working = on; LS.set("mathWork", on ? "1" : "0"); const b = $("#mathBtn"); if (b) { b.classList.toggle("on", on); b.setAttribute("aria-checked", on); } if (!on) hideGhost(); }
  function hideGhost() { ghost.on = false; if (ghost.el) ghost.el.hidden = true; }
  function acceptGhost() {
    const ta = ghost.ta, i = ta.selectionStart, res = ghost.res; hideGhost();
    if (res) { const list = answers.get(ta) || []; list.push({ str: res.out, v: res.v, sf: res.sf }); answers.set(ta, list.slice(-30)); }
    put(ta, i, i, ghost.text, i + ghost.text.length);
  }
  // "ans": the last answer worked out before this point in the box ("… = 0.0093"), at its full value if Tab wrote it
  function lastAnswer(ta, v, upto) {
    const re = /=\s*(−?-?\d[\d.,]*(?:\s*×\s*10[⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)?)/g; let m, last = null;
    const head = v.slice(0, upto); while ((m = re.exec(head))) last = m[1].trim();
    if (!last) return null;
    const mine = (answers.get(ta) || []).slice().reverse().find(a => a.str === last);
    if (mine) return { v: mine.v, sf: mine.sf };
    const n = parseFloat(last.replace(/−/g, "-").replace(/,/g, "").replace(/\s*×\s*10([⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)/, (x, e) => "e" + conv(e, UNSUP)));
    return isFinite(n) ? { v: n, sf: sigOf(last.replace(/\s*×.*/, "").replace(/[−,]/g, "")) } : null;
  }
  function suggest(ta) {
    if (!working || !ta || ta.selectionStart !== ta.selectionEnd) return null;
    const v = ta.value, i = ta.selectionStart;
    if (i < v.length && v[i] !== "\n" && v.slice(i).trim() !== "" && !/^[\s]*\n/.test(v.slice(i))) return null;   // only at the end of a line
    const line = v.slice(v.lastIndexOf("\n", i - 1) + 1, i);
    if (line.length > 160 || !/[\dA-Za-zθ]/.test(line)) return null;
    const eq = line.lastIndexOf("="), tail = eq >= 0 ? line.slice(eq + 1) : line;
    let src, prefix, off = 0;                                   // off: where src starts in the line
    if (eq >= 0 && !tail.trim()) { src = line.slice(0, eq); const before = src.lastIndexOf("="); if (before >= 0) { src = src.slice(before + 1); off = before + 1; } prefix = /\s$/.test(line) ? "" : " "; }
    else { src = tail; off = eq >= 0 ? eq + 1 : 0; prefix = /\s$/.test(line) ? "= " : " = "; }
    const lineStart = v.lastIndexOf("\n", i - 1) + 1, srcAt = lineStart + off;
    const vars = varsBefore(v, srcAt);
    if (!/\d/.test(line) && !Object.keys(vars).length) return null;
    const res = evalTail(src, k => lastAnswer(ta, v, srcAt + k), vars); if (!res) return null;
    const out = fmtSf(res); if (out == null) return null;
    ghost.res = { ...res, out };
    return prefix + out;
  }
  // significant figures in a number as written: 1.4 → 2, 0.0050 → 2, 150 → 2, 9.81 → 3
  function sigOf(t) {
    t = String(t).replace(/^[-+]/, "");
    if (t.includes(".")) { const d = t.replace(".", "").replace(/^0+/, ""); return Math.max(1, d.length); }
    return Math.max(1, t.replace(/^0+/, "").replace(/0+$/, "").length);
  }
  // the answer to the fewest significant figures in the data (2 to 6), in standard form below 0.01 or from 100 000
  // (9.3×10⁻³, 2.2×10⁵). Small whole numbers (the 2 in 2 × 9.81, a count,
  // a power) count as exact; a sum of whole numbers with a whole answer stays exact
  function fmtSf(res) {
    const v = res.v; if (!isFinite(v)) return null;
    if (Math.abs(v) < 1e-12) return "0";
    if (res.exact && Number.isInteger(v) && Math.abs(v) < 1e12) return String(v).replace(/^-/, "−");
    const sf = res.sf, a = Math.abs(v);
    if (a >= 0.01 && a < 1e5) { let t = v.toPrecision(sf); if (/e/.test(t)) t = String(Number(t)); return t.replace(/^-/, "−"); }   // small or large: standard form
    const ex = Math.floor(Math.log10(a)), m = (v / Math.pow(10, ex)).toPrecision(sf);
    return `${m.replace(/^-/, "−")}×10${conv(String(ex), SUP)}`;
  }
  // the longest stretch at the end of the line that's a sum (it may start after some words: "so the area is 3×4")
  // letters given a value earlier in the box: "x = 3", "so y = 2x + 1 = 7", "a = 4, b = −2.5"
  function varsBefore(v, upto) {
    const vars = {};
    for (const line of v.slice(0, upto).split("\n")) for (const clause of line.split(/[,;]\s+|\s+and\s+|\s{3,}/)) {
      const m = /^\s*(?:[A-Za-z]{2,}\s+)*([a-zA-Zθ])\s*=([^=].*)$/.exec(clause); if (!m) continue;
      const name = m[1].toLowerCase(); if (name === "e" || name === "i") continue;
      const last = m[2].split("=").pop().trim();
      let val = null;
      const plain = /^[−-]?\d[\d,]*(?:\.\d+)?$/.exec(last);
      if (plain) { const t = last.replace(/−/g, "-").replace(/,/g, ""); val = { v: parseFloat(t), sf: t.includes(".") ? sigOf(t) : 99, int: !t.includes(".") }; }
      else { const r = evaluateFull(last, null, vars); if (r) val = { v: r.v, sf: r.exact ? 99 : r.sf, int: !!r.exact }; }
      if (val && isFinite(val.v)) vars[name] = val; else delete vars[name];
    }
    return vars;
  }
  function evalTail(src, ansAt, vars) {
    src = src.replace(/\s+$/, "");
    const starts = [0]; for (let k = 1; k < src.length; k++) if (/[\s(]/.test(src[k - 1]) || /[\s:,]/.test(src[k - 1])) starts.push(k);
    for (const k of starts) {
      const piece = src.slice(k).trim(); if (!piece) continue;
      if (!/\d|\bans\b/i.test(piece) && !(vars && Object.keys(vars).length)) continue;
      const r = evaluateFull(piece, ansAt ? () => ansAt(k) : null, vars); if (r != null) return r;
    }
    return null;
  }
  function prep(s, keepX) {
    // fractions (small figures over small figures), roots, boxes
    for (let n = 0; n < 6; n++) {
      const t = s.replace(new RegExp(`${O}([^${O}${C}]*)${C}${FR}${O}([^${O}${C}]*)${C}`, "g"), (m, a, b) => `((${conv(a, UNSUP)})/(${conv(b, UNSUB)}))`);
      if (t === s) break; s = t;
    }
    s = s.replace(new RegExp(O, "g"), "(").replace(new RegExp(C, "g"), ")");
    // powers written small: 3² 10⁻⁴ (letters raised = a variable: not a sum)
    s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾]+/g, m => `^(${conv(m, UNSUP)})`);
    if (/[ᵃ-ᶻⁱⁿʰʲʳˡˢʷˣʸ₀-₎ₐ-ₜ]/.test(s)) return null;
    s = s.replace(/(\d)\s*·\s*(\d)/g, "$1.$2")                         // 3·5 is 3.5 on UK papers
      .replace(/(\d),(\d{3})(?!\d)/g, "$1$2")
      .replace(keepX ? /(\d|\))\s+[xX]\s+(?=\d)/g : /(\d|\))\s*[xX]\s*(?=[\d(√∛∜π])/g, "$1*")   // with x in use, only a spaced "3 x 4" is times
      .replace(/[×·∙]/g, "*").replace(/[÷⁄]/g, "/").replace(/[−–—]/g, "-").replace(/°/g, "").replace(/\*\*/g, "^");
    return s;
  }
  function evaluate(piece) { const r = evaluateFull(piece, null); return r ? r.v : null; }
  function evaluateFull(piece, getAns, vars) {
    vars = vars || {}; const V = t => t.length === 1 && Object.prototype.hasOwnProperty.call(vars, t);
    // things that only look like sums: dates, times, ranges (pages 3-5), phone numbers
    const pt = piece.trim();
    if (/\d\s*\/\s*\d+\s*\/\s*\d/.test(pt) || /\d:\d/.test(pt) || /^\d+[-–]\d+$/.test(pt) || /^0\d{3,}/.test(pt)) return null;
    const s = prep(piece, V("x")); if (s == null) return null;
    const toks = s.match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|ans|sin|cos|tan|asin|acos|atan|sqrt|ln|log|π|pi|[-+*/^()√∛∜!%]|\s+|./gi); if (!toks) return null;
    const T = toks.filter(t => !/^\s+$/.test(t)).map(t => t.toLowerCase());
    if (T.some(t => !V(t) && !/^(\d+\.?\d*(e[+-]?\d+)?|\.\d+|ans|sin|cos|tan|asin|acos|atan|sqrt|ln|log|π|pi|[-+*/^()√∛∜!%])$/.test(t))) return null;
    const used = T.filter(V);
    let ans = null;
    if (T.includes("ans")) { ans = getAns ? getAns() : null; if (!ans) return null; }
    // significant figures: the numbers that are data (not exponents, not the 10 of ×10ⁿ, not small whole numbers)
    let sf = 99, exact = !ans, inExp = 0;
    for (let j = 0; j < T.length; j++) {
      const t = T[j];
      if (t === "^") { if (T[j + 1] === "(") { let d = 0; for (j = j + 1; j < T.length; j++) { if (T[j] === "(") d++; else if (T[j] === ")" && !--d) break; } } else j++; continue; }
      if (!/^[\d.]/.test(t)) continue;
      if (t === "10" && T[j - 1] === "*" && T[j + 1] === "^") continue;
      const dec = t.includes("."); if (dec) exact = false;
      const n = sigOf(t); if (dec || n >= 2) sf = Math.min(sf, n);
    }
    if (ans) sf = Math.min(sf, ans.sf || 3);
    for (const n of used) { const x = vars[n]; if (!x.int) exact = false; if (x.sf < 99) sf = Math.min(sf, Math.max(2, x.sf)); }
    sf = sf === 99 ? 3 : Math.max(2, Math.min(6, sf));
    // a sum: at least one thing done to a number (an operator between numbers, a root, a power, a function)
    const ops = T.filter((t, k) => /^[*/^√∛∜!%]$/.test(t) || /^(sin|cos|tan|asin|acos|atan|sqrt|ln|log)$/.test(t) || ((t === "+" || t === "-") && k > 0 && /[\d)π!%]|pi/.test(T[k - 1])));
    if (!ops.length && !(used.length && T.length > 1)) return null;
    let k = 0;
    const peek = () => T[k], take = () => T[k++];
    const num = t => /^[\d.]/.test(t);
    const D = Math.PI / 180;
    function primary() {
      const t = take(); if (t == null) throw 0;
      if (num(t)) return parseFloat(t);
      if (t === "π" || t === "pi") return Math.PI;
      if (t === "ans") return ans.v;
      if (V(t)) return vars[t].v;
      if (t === "(") { const v = expr(); if (take() !== ")") throw 0; return v; }
      if (t === "√" || t === "sqrt") { const v = unary(); if (v < 0) throw 0; return Math.sqrt(v); }
      if (t === "∛") return Math.cbrt(unary());
      if (t === "∜") { const v = unary(); if (v < 0) throw 0; return Math.pow(v, 0.25); }
      const F = { sin: x => Math.sin(x * D), cos: x => Math.cos(x * D), tan: x => Math.tan(x * D), asin: x => Math.asin(x) / D, acos: x => Math.acos(x) / D, atan: x => Math.atan(x) / D, ln: Math.log, log: Math.log10 };
      if (F[t]) return F[t](unary());
      throw 0;
    }
    function postfix() { let v = primary(); for (;;) { if (peek() === "!") { take(); if (v < 0 || v > 170 || v % 1) throw 0; let f = 1; for (let n = 2; n <= v; n++) f *= n; v = f; } else if (peek() === "%") { take(); v /= 100; } else return v; } }
    function power() { const b = postfix(); if (peek() === "^") { take(); return Math.pow(b, unary()); } return b; }
    function unary() { if (peek() === "-") { take(); return -unary(); } if (peek() === "+") { take(); return unary(); } return power(); }
    function term() {
      let v = unary();
      for (;;) {
        const t = peek();
        if (t === "*") { take(); v *= unary(); }
        else if (t === "/") { take(); const d = unary(); if (d === 0) throw 0; v /= d; }
        else if (t != null && (t === "(" || t === "π" || t === "pi" || t === "ans" || V(t) || /^(√|∛|∜|sqrt|sin|cos|tan|asin|acos|atan|ln|log)$/.test(t) || (num(t) && /[)π]|pi/.test(T[k - 1])))) v *= unary();   // 2π, 3(4+1), 2√3
        else return v;
      }
    }
    function expr() { let v = term(); for (;;) { const t = peek(); if (t === "+") { take(); v += term(); } else if (t === "-") { take(); v -= term(); } else return v; } }
    try { const v = expr(); if (k !== T.length || !isFinite(v)) return null; if (T.some(t => /^(sin|cos|tan|asin|acos|atan|ln|log|√|∛|∜|sqrt|π|pi)$/.test(t))) exact = false; return { v, sf, exact }; } catch (e) { return null; }
  }
  // plain numbers: whole numbers as they are, otherwise up to 6 significant figures (tiny or huge ones in ×10ⁿ)
  function fmt(v) {
    if (!isFinite(v)) return null;
    if (Math.abs(v) < 1e-12) return "0";
    if (Number.isInteger(v) && Math.abs(v) < 1e12) return String(v);
    const a = Math.abs(v);
    if (a >= 1e-4 && a < 1e12) { const s = String(Number(v.toPrecision(6))); if (!/e/.test(s)) return s.replace(/^-/, "−"); }
    const ex = Math.floor(Math.log10(a)), m = Number((v / Math.pow(10, ex)).toPrecision(4));
    return `${String(m).replace(/^-/, "−")}×10${conv(String(ex), SUP)}`;
  }
  function showGhost(ta, text) {
    if (!ghost.el) { ghost.el = document.createElement("span"); ghost.el.className = "mghost"; ghost.el.setAttribute("aria-hidden", "true"); }
    const g = ghost.el, c = caretRect(ta, ta.selectionStart), cs = getComputedStyle(ta);
    if (g.parentElement !== ta.parentElement) ta.parentElement.appendChild(g);
    g.innerHTML = ""; g.append(document.createTextNode(text)); const k = document.createElement("kbd"); k.textContent = "tab"; g.append(k);
    if (ghost.res && !(ghost.res.exact && Number.isInteger(ghost.res.v))) { const f = document.createElement("small"); f.textContent = `${ghost.res.sf} s.f.`; g.append(f); }
    Object.assign(g.style, { left: c.x + "px", top: c.y + "px", height: c.h + "px", lineHeight: c.h + "px", fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight });
    g.hidden = false; ghost.on = true; ghost.ta = ta; ghost.text = text;
  }

  // ---------- every frame: keep the box you're in and the suggestion up to date ----------
  let lastKey = "";
  (function loop() {
    try {
      const ta = document.activeElement;
      if (isAns(ta)) {
        const key = [ta.dataset.rid, ta.value, ta.selectionStart, ta.selectionEnd, ta.style.fontSize, ta.style.width, ta.style.left, ta.style.top, ta.scrollTop, typeof zoom !== "undefined" ? zoom : 1, working].join("|");
        if (key !== lastKey) {
          lastKey = key;
          if (ta.value.includes(O)) drawFx(ta, true); else clearFx(ta);
          const s = suggest(ta), gk = ta.dataset.rid + "|" + ta.value.slice(0, ta.selectionStart);
          ghost.key = gk;
          if (s && gk !== ghost.dismissed) showGhost(ta, s); else hideGhost();
        }
      } else if (ghost.on) hideGhost();
    } catch (e) {}
    requestAnimationFrame(loop);
  })();

  // ---------- the switch (⋯ menu and ⌘K) ----------
  const mb = $("#mathBtn"); if (mb) { mb.onclick = () => { setWorking(!working); toast(working ? "Maths working on: when you've typed a sum, Tab writes = and the answer." : "Maths working off.", 2600); }; mb.classList.toggle("on", working); }
  if (window.Studio && Studio.addCommands) Studio.addCommands(add => add("Typing", working ? "Turn maths working off" : "Turn maths working on (Tab fills in = answer)", "cmd", "", () => mb ? mb.click() : setWorking(!working), "calculator calculate equals answer auto"));

  // ---------- export: the bar over each root, drawn on the PDF ----------
  function pdfBars(page, ln, o, width, color) {
    for (let k = 0; k < ln.length; k++) {
      if (!(ROOTS.includes(ln[k]) && ln[k + 1] === O)) continue;
      let e = closeOf(ln, k + 1); if (e < 0) e = ln.length;
      const x0 = o.x + width(ln.slice(0, k + 1)), x1 = o.x + width(ln.slice(0, e)) + o.size * 0.08, y = o.y + o.size * 0.8 + depthAt(ln, k + 1) * o.size * 0.09;
      page.drawLine({ start: { x: x0 - o.size * 0.03, y }, end: { x: Math.max(x1, x0 + o.size * 0.4), y }, thickness: o.size * 0.06, color });
    }
  }
  const plain = t => String(t || "").replace(/[⁡⁣]/g, "");
  return { O, C, evaluate, evaluateFull, fmtSf, sigOf, fmt, suggest, pdfBars, plain, setWorking, get working() { return working; }, drawFx };
})();
