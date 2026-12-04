// calc/editor.js — natural textbook input, as on a ClassWiz in MathI/MathO: fractions, roots, powers, log_a, |x|,
// ∫, d/dx and Σ are boxes you type into, and the cursor steps in and out of them with ◀ ▶ (▲ ▼ between top and
// bottom of a fraction). A line is an array of items:
//   { t: "k", v: "sin(", d: "sin(" }          a key's token: v is the engine's syntax, d what the screen shows
//   { t: "frac", s: [[…], […]] }               a template with slots (arrays of items)
// The cursor is a stack of frames [{ line, i }], the deepest last; frames below say which template the line is in.
"use strict";
window.CalcEditor = (() => {
  const TPL = {
    // name: { slots, ser(slots as text) → engine syntax }
    frac: { n: 2, ser: s => `frac(${s[0]},${s[1]})` },
    mixed: { n: 3, ser: s => `mixed(${s[0]},${s[1]},${s[2]})` },
    sqrt: { n: 1, ser: s => `sqrt(${s[0]})` },
    cbrt: { n: 1, ser: s => `cbrt(${s[0]})` },
    root: { n: 2, ser: s => `root(${s[0]},${s[1]})` },
    pow: { n: 1, ser: s => `^(${s[0]})` },
    logb: { n: 2, ser: s => s[0] === "" ? `log(${s[1]})` : `logb(${s[0]},${s[1]})` },
    abs: { n: 1, ser: s => `abs(${s[0]})` },
    integ: { n: 3, ser: s => `integ(${s[0]},${s[1]},${s[2]})` },          // f, lower, upper
    deriv: { n: 2, ser: s => `deriv(${s[0]},${s[1]})` },                  // f, at
    sigma: { n: 3, ser: s => `sigma(${s[0]},${s[1]},${s[2]})` },          // f, from, to
    prod: { n: 3, ser: s => `prod(${s[0]},${s[1]},${s[2]})` },
    exp10: { n: 1, ser: s => `ᴇ(${s[0]})` },                              // ×10^□
  };
  // the order ◀ ▶ visit a template's slots (what you type first)
  const ORDER = { frac: [0, 1], mixed: [0, 1, 2], root: [0, 1], logb: [0, 1], integ: [1, 2, 0], deriv: [0, 1], sigma: [1, 2, 0], prod: [1, 2, 0] };
  const order = it => ORDER[it.t] || it.s.map((_, i) => i);

  function create() { const root = []; return { root, stack: [{ line: root, i: 0 }], insert: true }; }
  const top = ed => ed.stack[ed.stack.length - 1];
  const isTpl = it => it && it.t !== "k";

  function clear(ed) { ed.root.length = 0; ed.stack = [{ line: ed.root, i: 0 }]; }
  function empty(ed) { return ed.root.length === 0; }

  function insertToken(ed, v, d) {
    const f = top(ed);
    if (!ed.insert && f.i < f.line.length && !isTpl(f.line[f.i])) f.line.splice(f.i, 1);   // overwrite mode
    f.line.splice(f.i, 0, { t: "k", v, d: d == null ? v : d }); f.i++;
  }
  // a template: its first slot (in typing order) gets the cursor. take: what's just before the cursor goes into a slot
  function insertTemplate(ed, name, take) {
    const f = top(ed), def = TPL[name];
    const it = { t: name, s: Array.from({ length: def.n }, () => []) };
    if (take != null) {
      // the operand before the cursor: a number, a bracketed group, a variable (Casio: select then ■/■ … kept simple)
      let j = f.i;
      if (j > 0 && f.line[j - 1].v === ")") { let d = 0; for (j = f.i - 1; j >= 0; j--) { const v = f.line[j].v || ""; if (v.endsWith(")")) d++; if (v.endsWith("(")) { d--; if (!d) break; } } }
      else while (j > 0 && /^[\d.]$/.test(f.line[j - 1].v || "")) j--;
      if (j < f.i && j >= 0) { it.s[take] = f.line.splice(j, f.i - j); f.i = j; }
    }
    f.line.splice(f.i, 0, it);
    const first = order(it).find(k => !it.s[k].length);
    const k = first != null ? first : order(it)[order(it).length - 1];
    if (first == null) { f.i++; return; }
    ed.stack.push({ line: it.s[k], i: 0, item: it, k });
  }
  // ◀ ▶
  function right(ed) {
    const f = top(ed);
    if (f.i < f.line.length) {
      const it = f.line[f.i];
      if (isTpl(it)) { const k = order(it)[0]; ed.stack.push({ line: it.s[k], i: 0, item: it, k }); return; }
      f.i++; return;
    }
    if (ed.stack.length > 1) {
      const it = f.item, o = order(it), p = o.indexOf(f.k);
      if (p < o.length - 1) { const k = o[p + 1]; ed.stack[ed.stack.length - 1] = { line: it.s[k], i: 0, item: it, k }; return; }
      ed.stack.pop(); top(ed).i++; return;
    }
    f.i = 0;   // wrap round to the start, like the Casio
  }
  function left(ed) {
    const f = top(ed);
    if (f.i > 0) {
      const it = f.line[f.i - 1];
      if (isTpl(it)) { f.i--; const o = order(it), k = o[o.length - 1]; ed.stack.push({ line: it.s[k], i: it.s[k].length, item: it, k }); return; }
      f.i--; return;
    }
    if (ed.stack.length > 1) {
      const it = f.item, o = order(it), p = o.indexOf(f.k);
      if (p > 0) { const k = o[p - 1]; ed.stack[ed.stack.length - 1] = { line: it.s[k], i: it.s[k].length, item: it, k }; return; }
      ed.stack.pop(); return;
    }
    f.i = f.line.length;
  }
  // ▲ ▼ inside a fraction (numerator ↔ denominator) or ∫ limits; false when there's nowhere to go
  function vert(ed, dir) {
    for (let d = ed.stack.length - 1; d >= 1; d--) {
      const f = ed.stack[d], it = f.item;
      const pairs = { frac: [[0, 1]], mixed: [[1, 2]], integ: [[1, 2]], sigma: [[1, 2]], prod: [[1, 2]], root: [[0, 1]], logb: [[0, 1]] }[it.t];
      if (!pairs) continue;
      for (const [a, b] of pairs) {
        const want = dir > 0 ? (f.k === a ? b : (it.t === "integ" && f.k === 2 ? 1 : null)) : (f.k === b ? a : null);
        const to = dir > 0 ? (f.k === a ? b : null) : (f.k === b ? a : null);
        if (to != null) { ed.stack.length = d; ed.stack.push({ line: it.s[to], i: Math.min(f.i, it.s[to].length), item: it, k: to }); return true; }
        void want;
      }
    }
    return false;
  }
  function home(ed) { ed.stack = [{ line: ed.root, i: 0 }]; }
  function end(ed) { ed.stack = [{ line: ed.root, i: ed.root.length }]; }
  // DEL: the item before the cursor. At the start of a box: the template goes, its contents stay
  function del(ed) {
    const f = top(ed);
    if (f.i > 0) {
      const it = f.line[f.i - 1];
      if (isTpl(it)) {
        if (it.s.every(s => !s.length)) { f.line.splice(f.i - 1, 1); f.i--; return; }
        left(ed); return del(ed);
      }
      f.line.splice(f.i - 1, 1); f.i--; return;
    }
    if (ed.stack.length > 1) {
      ed.stack.pop(); const p = top(ed), it = p.line[p.i];
      const keep = order(it).flatMap(k => it.s[k]);
      p.line.splice(p.i, 1, ...keep);
    }
  }

  // ---------- engine syntax ----------
  function ser(line) {
    return line.map(it => it.t === "k" ? it.v : TPL[it.t].ser(it.s.map(ser))).join("");
  }
  function serialize(ed) { return ser(ed.root); }
  const usesVar = (line, names) => line.some(it => it.t === "k" ? names.includes(it.v) : it.s.some(s => usesVar(s, names)));

  // ---------- drawing ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // cur: the cursor frame to draw (or null); blink: the cursor's look ("bar" | "under" for overwrite)
  function renderLine(line, cur, opts = {}) {
    let h = "";
    const caret = `<i class="cc${opts.over ? " over" : ""}"></i>`;
    for (let j = 0; j <= line.length; j++) {
      if (cur && cur.line === line && cur.i === j) h += caret;
      if (j === line.length) break;
      const it = line[j];
      if (it.t === "k") { h += tok(it.d); continue; }
      const S = k => `<span class="sl${!it.s[k].length && !(cur && cur.line === it.s[k]) ? " em" : ""}${cur && cur.line === it.s[k] ? " on" : ""}">${renderLine(it.s[k], cur, opts)}</span>`;
      switch (it.t) {
        case "frac": h += `<span class="fr">${S(0)}<span class="fb"></span>${S(1)}</span>`; break;
        case "mixed": h += `<span class="mx">${S(0)}<span class="fr">${S(1)}<span class="fb"></span>${S(2)}</span></span>`; break;
        case "sqrt": h += `<span class="sq"><span class="rs">√</span><span class="ru">${S(0)}</span></span>`; break;
        case "cbrt": h += `<span class="sq"><sup class="ri">3</sup><span class="rs">√</span><span class="ru">${S(0)}</span></span>`; break;
        case "root": h += `<span class="sq"><sup class="ri">${S(0)}</sup><span class="rs">√</span><span class="ru">${S(1)}</span></span>`; break;
        case "pow": h += `<sup class="pw">${S(0)}</sup>`; break;
        case "exp10": h += `<span class="op">×</span>10<sup class="pw">${S(0)}</sup>`; break;
        case "logb": h += `log<sub class="lb">${S(0)}</sub>(${S(1)})`; break;
        case "abs": h += `<span class="ab">|${S(0)}|</span>`; break;
        case "integ": h += `<span class="ig"><span class="is">∫</span><span class="lims"><sup>${S(2)}</sup><sub>${S(1)}</sub></span></span>${S(0)}<i class="dx">dx</i>`; break;
        case "deriv": h += `<span class="fr dd"><span class="sl">d</span><span class="fb"></span><span class="sl">dx</span></span>(${S(0)})<span class="at">|<sub>x=${S(1)}</sub></span>`; break;
        case "sigma": case "prod": h += `<span class="sg"><sup>${S(2)}</sup><span class="ss">${it.t === "sigma" ? "Σ" : "Π"}</span><sub>x=${S(1)}</sub></span>(${S(0)})`; break;
      }
    }
    return h;
  }
  function tok(d) {
    if (d === "×" || d === "÷" || d === "+" || d === "−" || d === "=" || d === "<" || d === ">" || d === "≤" || d === "≥") return `<span class="op">${d}</span>`;
    if (/^[²³]$|^⁻¹$/.test(d)) return `<sup class="pf">${d === "²" ? "2" : d === "³" ? "3" : "−1"}</sup>`;
    if (/^(x|y|z|A|B|C|D|E|F|M|X|Y|T|θ|n)$/.test(d)) return `<i class="vr">${d}</i>`;
    return esc(d);
  }
  function render(ed, showCursor = true) { return renderLine(ed.root, showCursor ? top(ed) : null, { over: !ed.insert }); }

  // ---------- results drawn the same way ----------
  // value → items (exact form or decimal), for the result line
  const K = (v, d) => ({ t: "k", v: v, d: d == null ? v : d });
  const num = n => String(n).replace(/^-/, "−");
  function exactItems(e, mixed) {
    const sgn = n => (n < 0 ? [K("−")] : []);
    if (e.kind === "int") return [K(num(e.n))];
    if (e.kind === "frac") {
      if (mixed && Math.abs(e.n) > e.d) { const w = Math.trunc(Math.abs(e.n) / e.d), r = Math.abs(e.n) % e.d; return [...sgn(e.n), { t: "mixed", s: [[K(String(w))], [K(String(r))], [K(String(e.d))]] }]; }
      return [...sgn(e.n), { t: "frac", s: [[K(String(Math.abs(e.n)))], [K(String(e.d))]] }];
    }
    if (e.kind === "pi") {
      const top = [...(Math.abs(e.n) === 1 ? [] : [K(String(Math.abs(e.n)))]), K("π")];
      return e.d === 1 ? [...sgn(e.n), ...top] : [...sgn(e.n), { t: "frac", s: [top, [K(String(e.d))]] }];
    }
    // surd: (p ± q√r)/s
    const q = Math.abs(e.q), rad = [...(q === 1 ? [] : [K(String(q))]), { t: "sqrt", s: [[K(String(e.r))]] }];
    let topI;
    if (e.p) topI = [K(num(e.p)), K(e.q < 0 ? "−" : "+"), ...rad];
    else topI = rad;
    if (e.s === 1) return [...(!e.p && e.q < 0 ? [K("−")] : []), ...topI];
    if (!e.p) return [...(e.q < 0 ? [K("−")] : []), { t: "frac", s: [rad, [K(String(e.s))]] }];
    return [{ t: "frac", s: [topI, [K(String(e.s))]] }];
  }
  function decItems(d) {
    const out = [K(d.mant)];
    if (d.exp != null) out.push({ t: "exp10", s: [[K(num(d.exp))]] });
    return out;
  }
  // from plain text (pasted, or picked up from the page) to items: 2x^2+3/4, √(5), sin(30), 3.2×10^-6
  function fromText(text) {
    const s = String(text).replace(/\s+/g, "").replace(/\*\*/g, "^");
    const out = []; let i = 0;
    const SUP = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "−" };
    const WORDS = [["sin⁻¹(", "asin(", "sin⁻¹("], ["cos⁻¹(", "acos(", "cos⁻¹("], ["tan⁻¹(", "atan(", "tan⁻¹("], ["arcsin(", "asin(", "sin⁻¹("], ["arccos(", "acos(", "cos⁻¹("], ["arctan(", "atan(", "tan⁻¹("], ["asin(", "asin(", "sin⁻¹("], ["acos(", "acos(", "cos⁻¹("], ["atan(", "atan(", "tan⁻¹("],
      ["sin(", "sin(", "sin("], ["cos(", "cos(", "cos("], ["tan(", "tan(", "tan("], ["ln(", "ln(", "ln("], ["log(", "log(", "log("], ["abs(", "abs(", "Abs("], ["Ans", "Ans", "Ans"], ["ans", "Ans", "Ans"], ["pi", "π", "π"], ["π", "π", "π"]];
    while (i < s.length) {
      const c = s[i];
      const w = WORDS.find(([a]) => s.startsWith(a, i));
      if (w) { out.push(K(w[1], w[2])); i += w[0].length; continue; }
      if (/\d|\./.test(c)) { out.push(K(c)); i++; continue; }
      if ((c === "×" || c === "x" || c === "*") && /^10\^?[-−⁻⁰-⁹(]/.test(s.slice(i + 1)) && c !== "x") {
        let j = i + 3; if (s[j] === "^") j++; let e = "";
        while (j < s.length && /[-−\d⁰-⁹⁻]/.test(s[j])) { e += SUP[s[j]] || (s[j] === "-" ? "−" : s[j]); j++; }
        out.push({ t: "exp10", s: [[...e].map(ch => K(ch))] }); i = j; continue;
      }
      if (SUP[c]) { let e = ""; while (i < s.length && SUP[s[i]]) e += SUP[s[i++]]; if (e === "2") out.push(K("²")); else if (e === "3") out.push(K("³")); else out.push({ t: "pow", s: [[...e].map(ch => K(ch))] }); continue; }
      if (c === "^") {
        i++; let body = "";
        if (s[i] === "(") { let d = 0; for (; i < s.length; i++) { if (s[i] === "(") { d++; if (d === 1) continue; } if (s[i] === ")") { d--; if (!d) { i++; break; } } body += s[i]; } }
        else { if (s[i] === "-" || s[i] === "−") body += s[i++]; while (i < s.length && /[\d.a-zA-Z]/.test(s[i])) body += s[i++]; }
        out.push({ t: "pow", s: [fromText(body)] }); continue;
      }
      if (c === "√") {
        i++; let body = "";
        if (s[i] === "(") { let d = 0; for (; i < s.length; i++) { if (s[i] === "(") { d++; if (d === 1) continue; } if (s[i] === ")") { d--; if (!d) { i++; break; } } body += s[i]; } }
        else while (i < s.length && /[\d.]/.test(s[i])) body += s[i++];
        out.push({ t: "sqrt", s: [fromText(body)] }); continue;
      }
      const map = { "+": "+", "-": "−", "−": "−", "–": "−", "*": "×", "×": "×", "·": "×", "/": "÷", "÷": "÷", "(": "(", ")": ")", "!": "!", "%": "%", ",": ",", "=": "=", "°": "°" };
      if (map[c]) { out.push(K(map[c])); i++; continue; }
      if (/[A-FMxyXY]/.test(c)) { out.push(K(c)); i++; continue; }
      if (c === "e") { out.push(K("e")); i++; continue; }
      i++;   // anything else is dropped (units, words)
    }
    return out;
  }
  function setItems(ed, items) { clear(ed); ed.root.push(...items); ed.stack = [{ line: ed.root, i: ed.root.length }]; }
  const clone = items => JSON.parse(JSON.stringify(items));

  return { TPL, create, clear, empty, insertToken, insertTemplate, right, left, vert, home, end, del, serialize, ser, render, renderLine, exactItems, decItems, fromText, setItems, clone, usesVar, top, K };
})();
