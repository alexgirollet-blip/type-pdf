// calc/core.js — the calculator itself: its state, screens and apps, the device drawn in HTML, and the keys.
// One machine runs every model; the model decides the keys, the look and how menus and results are shown
// (ClassWiz: numbered menus and an icon MENU; fx-CG50: icons, F-key menus, a history; TI-84: list menus with tabs).
"use strict";
window.CalcCore = (() => {
  const E = window.CalcEngine, Ed = window.CalcEditor, Models = window.CalcModels;
  const K = Ed.K;
  const LS = { get: k => { try { return JSON.parse(localStorage.getItem("calc:" + k)); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem("calc:" + k, JSON.stringify(v)); } catch (e) {} } };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ================= state =================
  const DEFAULT_SETUP = { io: "math", angle: "deg", fmt: "norm1", digits: 2, frac: "improper", cplx: "rect", eqc: true, tiAns: "auto" };
  const S = {
    model: Models.M[LS.get("model")] ? LS.get("model") : "fx991ex",
    setup: Object.assign({}, DEFAULT_SETUP, LS.get("setup") || {}),
    vars: Object.assign({ A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, x: 0, y: 0, z: 0, M: 0, X: 0, Y: 0, T: 0, θ: 0, n: 0 }, LS.get("vars") || {}),
    ans: LS.get("ans") ?? 0, preAns: LS.get("preAns") ?? 0,
    mats: LS.get("mats") || {}, vcts: LS.get("vcts") || {},
    statData: LS.get("statData") || [], statType: LS.get("statType") || "1", statFreq: !!LS.get("statFreq"),
    funcs: LS.get("funcs") || { f: "", g: "" },            // fx-991CW FUNCTION f(x), g(x); table
    graphs: LS.get("graphs") || ["", "", "", "", "", ""], win: LS.get("win") || { xmin: -10, xmax: 10, ymin: -6, ymax: 6, xscl: 1, yscl: 1 },
    hist: [], shift: false, alpha: false, stoNext: false, off: false,
    stack: [],
  };
  const listeners = new Set();
  const changed = () => { for (const f of listeners) try { f(); } catch (e) { console.warn(e); } };
  function save() {
    LS.set("model", S.model); LS.set("setup", S.setup); LS.set("vars", S.vars); LS.set("ans", typeof S.ans === "number" ? S.ans : 0); LS.set("preAns", typeof S.preAns === "number" ? S.preAns : 0);
    LS.set("mats", S.mats); LS.set("vcts", S.vcts); LS.set("statData", S.statData); LS.set("statType", S.statType); LS.set("statFreq", S.statFreq); LS.set("funcs", S.funcs); LS.set("graphs", S.graphs); LS.set("win", S.win);
  }
  const model = () => Models.M[S.model];
  const fam = () => model().family;
  const ctx = extra => Object.assign({ angle: S.setup.angle, vars: S.vars, ans: S.ans, preAns: S.preAns, mats: S.mats, vcts: S.vcts, stat: S.stat, complex: S.app === "complex", setup: S.setup, ti: !!model().ti }, extra || {});

  // ================= showing values =================
  // value → items for the screen. opt.dec: decimal; opt.mixed; opt.eng (shift); opt.pi
  function valItems(v, opt = {}) {
    if (E.isC(v)) {
      if (S.setup.cplx === "polar" || opt.polar) {
        const r = E.complex.abs(v), th = E.complex.arg(v) * (S.setup.angle === "deg" ? 180 / Math.PI : S.setup.angle === "grad" ? 200 / Math.PI : 1);
        return [...num(r, opt), K("∠"), ...num(th, { ...opt, pi: S.setup.angle === "rad" })];
      }
      const out = [];
      if (Math.abs(v.re) > 1e-13 * Math.abs(v.im)) out.push(...num(v.re, opt));
      const b = Math.abs(v.im);
      if (out.length) out.push(K(v.im < 0 ? "−" : "+")); else if (v.im < 0) out.push(K("−"));
      if (Math.abs(b - 1) > 1e-14) out.push(...num(b, opt));
      out.push(K("i"));
      return out;
    }
    if (typeof v === "boolean") return [K(v ? "True" : "False")];
    return num(v, opt);
  }
  function num(x, opt = {}) {
    if (typeof x !== "number") return [K("?")];
    if (opt.eng != null) { const g = E.eng(x, opt.eng); return Ed.decItems({ mant: g.mant, exp: g.exp }); }
    const tiExact = fam() === "ti" ? opt.frac : true;
    if (!opt.dec && tiExact && S.setup.io !== "mathdec" && S.setup.io !== "line") {
      const e = E.exact(x, { pi: opt.pi, surd: fam() !== "ti" });
      if (e && (fam() !== "ti" || e.kind === "frac" || e.kind === "int" || (opt.pi && e.kind === "pi"))) return Ed.exactItems(e, S.setup.frac === "mixed" || opt.mixed);
    }
    if (S.setup.io === "line" && !opt.dec) { const e = E.exact(x, { surd: false }); if (e && e.kind === "frac") return [K((e.n < 0 ? "−" : "") + Math.abs(e.n) + "⌟" + e.d)]; }
    return Ed.decItems(E.decimal(x, S.setup));
  }
  const R = items => Ed.renderLine(items, null);
  function matHtml(m) {
    return `<span class="mt"><span class="mb">[</span><span class="mg" style="grid-template-columns:repeat(${m[0].length},auto)">${m.flat().map(x => `<span>${R(num(x))}</span>`).join("")}</span><span class="mb">]</span></span>`;
  }
  function valueHtml(v, opt = {}) {
    if (v && v.mat) return matHtml(v.mat);
    if (v && v.vec) return `<span class="mt"><span class="mb">[</span><span class="mg" style="grid-template-columns:repeat(${v.vec.length},auto)">${v.vec.map(x => `<span>${R(num(x))}</span>`).join("")}</span><span class="mb">]</span></span>`;
    if (v && v.pair) return v.pair.map(([k, x]) => `<div class="pr"><i class="vr">${k}</i>=${R(num(x, { ...opt, pi: k === "θ" && S.setup.angle === "rad" }))}</div>`).join("");
    if (v && v.fact) return R(v.fact);
    return R(valItems(v, opt));
  }
  // plain text of a value for the answer box: what the screen shows (fractions as a/b, surds with √)
  function valueText(v, opt = {}) {
    if (v && v.fact) return v.text;
    if (fam() === "ti" && !opt.frac) return E.text(v, S.setup, false);
    if (opt.dec || S.setup.io === "mathdec") return E.text(v, S.setup, false);
    return E.text(v, { ...S.setup, pi: opt.pi }, true);
  }

  // ================= screens =================
  const top = () => S.stack[S.stack.length - 1];
  function push(scr) { S.stack.push(scr); changed(); }
  function pop() { if (S.stack.length > 1) S.stack.pop(); changed(); }
  function home() { S.stack.length = 1; changed(); }

  // ---------- a numbered menu ----------
  // items: [{ label, run }] ; opts: { title, tabs: [{name, items}], grid (icon menu) }
  function menu(title, items, opts = {}) {
    let sel = 0, tab = 0;
    const cur = () => opts.tabs ? opts.tabs[tab].items : items;
    const scr = {
      kind: "menu", title,
      render() {
        const its = cur();
        if (opts.grid) {
          return `<div class="mgrid">${its.map((it, i) => `<div class="mi${i === sel ? " on" : ""}" data-i="${i}"><span class="ico ico-${it.icon || "calc"}"></span><span class="ml">${esc(it.label)}</span><span class="mn">${idx(i)}</span></div>`).join("")}</div>`;
        }
        const head = opts.tabs ? `<div class="tabs">${opts.tabs.map((t, i) => `<span class="${i === tab ? "on" : ""}">${esc(t.name)}</span>`).join("")}</div>` : (title ? `<div class="mt-t">${esc(title)}</div>` : "");
        const per = model().lines >= 8 ? 8 : 3, start = Math.max(0, Math.min(sel - per + 1, its.length - per)), win = its.slice(Math.max(0, start), Math.max(0, start) + per);
        return head + `<div class="mlist">${win.map((it, j) => { const i = j + Math.max(0, start); return `<div class="ml-i${i === sel ? " on" : ""}" data-i="${i}"><b>${idx(i)}${fam() === "ti" ? ":" : ":"}</b>${esc(it.label)}${it.note ? `<em>${esc(it.note)}</em>` : ""}</div>`; }).join("")}</div>` + (its.length > per ? `<div class="scroll">${start > 0 ? "▲" : ""}${start + per < its.length ? "▼" : ""}</div>` : "");
      },
      key(a) {
        const its = cur();
        if (a === "k:up") { sel = (sel - (opts.grid ? gridCols() : 1) + its.length) % its.length; return true; }
        if (a === "k:down") { sel = (sel + (opts.grid ? gridCols() : 1)) % its.length; return true; }
        if (a === "k:left") { if (opts.tabs) { tab = (tab - 1 + opts.tabs.length) % opts.tabs.length; sel = 0; } else if (opts.grid) sel = (sel - 1 + its.length) % its.length; return true; }
        if (a === "k:right") { if (opts.tabs) { tab = (tab + 1) % opts.tabs.length; sel = 0; } else if (opts.grid) sel = (sel + 1) % its.length; return true; }
        if (a === "k:exe" || a === "k:ok") { pick(sel); return true; }
        if (a === "k:ac" || a === "k:back" || a === "k:quit") { pop(); return true; }
        const d = digitOf(a); if (d != null && d < its.length) { pick(d); return true; }
        return false;
      },
      pick: i => pick(i),
    };
    function pick(i) { const it = cur()[i]; if (!it) return; sel = i; const keep = it.keep; if (!keep) S.stack.splice(S.stack.indexOf(scr), 1); it.run(); changed(); }
    return scr;
  }
  const gridCols = () => fam() === "cg" ? 4 : fam() === "cw" ? 4 : 4;
  // menu indexes: 1 … 9 then A, B, C (Casio) / 0 for the 10th (TI)
  const idx = i => fam() === "ti" ? (i < 9 ? i + 1 : i === 9 ? 0 : String.fromCharCode(56 + i)) : (i < 9 ? i + 1 : String.fromCharCode(56 + i));
  function digitOf(a) {
    const m = /^t:(\d)$/.exec(a); if (m) { const d = +m[1]; return fam() === "ti" && d === 0 ? 9 : d - 1; }
    const v = /^v:([A-F])$/.exec(a); if (v) return 9 + v[1].charCodeAt(0) - 65;   // A, B, C after 9 (ALPHA letters)
    return null;
  }

  // ---------- a message (errors, notices) ----------
  function message(lines, back) {
    return { kind: "msg", render: () => `<div class="msg">${lines.map(l => `<div>${l}</div>`).join("")}</div>`, key(a) { if (/^k:(ac|exe|ok|back|left|right|quit|del)$/.test(a)) { pop(); if (back) back(a); return true; } return true; } };
  }
  function errorScreen(e, goto) {
    const m = e && e.calc ? e.message : "Math ERROR";
    if (fam() === "ti") return message([`ERR:${esc(m.replace(/ ERROR$/, "").toUpperCase())}`, "1:Quit", "2:Goto"], a => { if (a !== "k:ac" && goto) goto(); });
    return message([`<b>${esc(m)}</b>`, "", "[AC] :Cancel", "[◀][▶]:Goto"], a => { if ((a === "k:left" || a === "k:right") && goto) goto(a); });
  }

  // ---------- a form: named values typed in one after another (Distribution, CALC, Ratio, Table range …) ----------
  // fields: [{ name, label, value, kind: "num"|"expr"|"choice", choices }]; done(values) when = is pressed on the last
  function form(title, fields, done, opts = {}) {
    let f = 0;
    const eds = fields.map(x => { const e = Ed.create(); if (x.kind === "expr" && x.value) Ed.setItems(e, Ed.fromText(x.value)); return e; });
    let editing = false;
    const scr = {
      kind: "form", title,
      render() {
        const per = model().lines >= 8 ? 7 : 3, start = Math.max(0, Math.min(f - per + 1, fields.length - per)), rows = fields.slice(start, start + per);
        let h = title ? `<div class="mt-t">${esc(title)}</div>` : "";
        h += `<div class="form">${rows.map((x, j) => {
          const i = j + start, on = i === f;
          let val;
          if (x.kind === "choice") val = `<span class="ch">${esc(x.choices[x.value || 0])}</span>`;
          else if (on && editing) val = Ed.render(eds[i]);
          else if (x.kind === "expr") val = eds[i].root.length ? Ed.render(eds[i], false) : "";
          else val = R(num(x.value == null ? 0 : x.value, { dec: true }));
          return `<div class="fr-i${on ? " on" : ""}"><span class="fl">${x.label}</span><span class="fe">=</span><span class="fv">${val}</span></div>`;
        }).join("")}</div>`;
        if (opts.hint) h += `<div class="fhint">${opts.hint}</div>`;
        return h;
      },
      key(a) {
        const x = fields[f];
        if (a === "k:up") { commit(); f = Math.max(0, f - 1); return true; }
        if (a === "k:down") { commit(); f = Math.min(fields.length - 1, f + 1); return true; }
        if (a === "k:back" || a === "k:quit") { pop(); return true; }
        if (a === "k:ac") { if (editing) { Ed.clear(eds[f]); editing = false; } else pop(); return true; }
        if (x.kind === "choice") {
          if (a === "k:left" || a === "k:right") { x.value = ((x.value || 0) + (a === "k:right" ? 1 : -1) + x.choices.length) % x.choices.length; return true; }
          const d = digitOf(a); if (d != null && d < x.choices.length) { x.value = d; return true; }
        }
        if (a === "k:exe" || a === "k:ok") {
          if (!commit()) return true;
          if (f < fields.length - 1 && !opts.anyExe) { f++; return true; }
          const vals = {}; fields.forEach((y, i) => vals[y.name] = y.kind === "expr" ? Ed.serialize(eds[i]) : y.value);
          if (opts.keep) { done(vals, scr); return true; }
          S.stack.splice(S.stack.indexOf(scr), 1); done(vals); changed(); return true;
        }
        if (x.kind === "choice") return true;
        if (a === "k:left" || a === "k:right") { if (!editing) { editing = true; seed(); } if (a === "k:left") Ed.left(eds[f]); else Ed.right(eds[f]); return true; }
        if (a === "k:del") { if (!editing) { editing = true; seed(); } Ed.del(eds[f]); return true; }
        if (a.startsWith("t:") || a.startsWith("n:") || a.startsWith("T:") || a.startsWith("v:") || a === "k:tenpow" || a === "k:epow") {
          if (!editing) { editing = true; Ed.clear(eds[f]); }
          typeInto(eds[f], a); return true;
        }
        return false;
      },
      fields, eds,
    };
    function seed() { if (fields[f].kind === "num" && !eds[f].root.length) Ed.setItems(eds[f], Ed.fromText(E.text(fields[f].value || 0, {}, false).replace(/×10\^/, "ᴇ"))); }
    function commit() {
      const x = fields[f]; if (!editing) return true; editing = false;
      if (x.kind === "expr") return true;
      const src = Ed.serialize(eds[f]); if (!src) return true;
      try { const v = E.run(src, ctx()); if (typeof v !== "number") throw E.err("Math ERROR"); x.value = v; Ed.clear(eds[f]); return true; }
      catch (e) { push(errorScreen(e, () => { editing = true; })); return false; }
    }
    return scr;
  }

  // ---------- a list of results (Equation, Statistics, Distribution) ----------
  // rows: [{ label (html), value, note }] ; S⇔D toggles the selected one; ▲▼ scroll
  function results(title, rows, opts = {}) {
    let sel = 0; const dec = rows.map(() => !!opts.dec);
    const scr = {
      kind: "results", title,
      render() {
        const per = opts.one ? 1 : (model().lines >= 8 ? 7 : 3);
        const start = opts.one ? sel : Math.max(0, Math.min(sel - per + 1, rows.length - per));
        const win = rows.slice(start, start + per);
        let h = title ? `<div class="mt-t">${esc(title)}</div>` : "";
        h += `<div class="res">${win.map((r, j) => { const i = j + start; return `<div class="rs-i${i === sel && !opts.one ? " on" : ""}${opts.one ? " big" : ""}">${r.label != null ? `<span class="rl">${r.label}${r.value !== undefined ? "=" : ""}</span>` : ""}<span class="rv">${r.html != null ? r.html : valueHtml(r.value, { dec: dec[i], pi: r.pi })}</span></div>`; }).join("")}</div>`;
        if (opts.one && rows.length > 1) h += `<div class="scroll">${sel > 0 ? "▲" : ""}${sel < rows.length - 1 ? "▼" : ""}</div>`;
        return h;
      },
      key(a) {
        if (a === "k:up") { sel = Math.max(0, sel - 1); return true; }
        if (a === "k:down" || (opts.one && a === "k:exe")) { if (opts.one && a === "k:exe" && sel === rows.length - 1) { pop(); return true; } sel = Math.min(rows.length - 1, sel + 1); return true; }
        if (a === "k:sd" || a === "k:format") { dec[sel] = !dec[sel]; return true; }
        if (a === "k:ac" || a === "k:back" || a === "k:exe" || a === "k:quit") { pop(); return true; }
        return false;
      },
      selected: () => rows[sel],
      rows,
    };
    if (rows.length) setLast(rows[0].value, rows.map(r => r.text || ((r.labelText || "") + (r.value !== undefined && r.value !== null && typeof r.value !== "string" ? (r.labelText ? " = " : "") + valueText(r.value) : ""))).join(", "));
    return scr;
  }

  // ---------- a grid of numbers (matrices, simultaneous equations, statistics data) ----------
  // cols: header labels; rows: number[][]; opts: { grow (rows can be added), title, done(rows) }
  function grid(title, cols, rowsIn, opts = {}) {
    const rows = rowsIn.map(r => r.slice());
    let r = 0, c = 0; const ed = Ed.create(); let editing = false;
    if (opts.grow && !rows.length) rows.push(cols.map(() => null));
    const scr = {
      kind: "grid", title,
      render() {
        const per = model().lines >= 8 ? 6 : 3, start = Math.max(0, Math.min(r - per + 1, rows.length - per)), win = rows.slice(start, start + per);
        let h = title ? `<div class="mt-t">${esc(title)}</div>` : "";
        h += `<table class="gd"><tr><th></th>${cols.map(x => `<th>${x}</th>`).join("")}</tr>${win.map((row, j) => { const i = j + start; return `<tr><th>${i + 1}</th>${row.map((v, k) => `<td class="${i === r && k === c ? "on" : ""}">${v == null ? "" : R(num(v, { dec: true }))}</td>`).join("")}</tr>`; }).join("")}</table>`;
        h += `<div class="gline">${editing ? Ed.render(ed) : rows[r] && rows[r][c] != null ? R(num(rows[r][c])) : "&nbsp;"}</div>`;
        return h;
      },
      key(a) {
        if (a === "k:up") { commit(); r = Math.max(0, r - 1); return true; }
        if (a === "k:down") { commit(); if (r < rows.length - 1) r++; else if (opts.grow && rows[r].some(v => v != null)) { rows.push(cols.map(() => null)); r++; } return true; }
        if ((a === "k:left" || a === "k:right") && !editing) { c = (c + (a === "k:right" ? 1 : -1) + cols.length) % cols.length; return true; }
        if (a === "k:left" || a === "k:right") { if (a === "k:left") Ed.left(ed); else Ed.right(ed); return true; }
        if (a === "k:del") { if (editing) Ed.del(ed); else if (opts.grow && rows.length > 1) { rows.splice(r, 1); r = Math.min(r, rows.length - 1); } else rows[r][c] = null; return true; }
        if (a === "k:ac") { if (editing) { Ed.clear(ed); editing = false; return true; } finish(); return true; }
        if (a === "k:exe" || a === "k:ok") {
          if (editing) { if (!commit()) return true; c++; if (c >= cols.length) { c = 0; if (r < rows.length - 1) r++; else if (opts.grow) { rows.push(cols.map(() => null)); r++; } else if (opts.solveOnLast) { finish(true); return true; } } return true; }
          finish(true); return true;
        }
        if (a === "k:back" || a === "k:quit") { finish(); return true; }
        if (a === "k:optn" && opts.optn) { finish(false, true); opts.optn(); return true; }
        if (a.startsWith("t:") || a.startsWith("n:") || a.startsWith("T:") || a.startsWith("v:") || a === "k:tenpow" || a === "k:epow") { if (!editing) { editing = true; Ed.clear(ed); } typeInto(ed, a); return true; }
        return false;
      },
      rows,
    };
    function commit() {
      if (!editing) return true; editing = false;
      const src = Ed.serialize(ed); if (!src) return true;
      try { const v = E.run(src, ctx()); if (typeof v !== "number") throw E.err("Math ERROR"); rows[r][c] = v; Ed.clear(ed); return true; }
      catch (e) { push(errorScreen(e, () => { editing = true; })); return false; }
    }
    function finish(run, keepOpen) {
      commit();
      const clean = opts.grow ? rows.filter(row => row.some(v => v != null)) : rows;
      if (opts.save) opts.save(clean);
      if (!keepOpen) S.stack.splice(S.stack.indexOf(scr), 1);
      if (run && opts.done) opts.done(clean);
      changed();
    }
    return scr;
  }

  // ================= typing into an editor =================
  function typeInto(ed, a) {
    if (a.startsWith("t:")) { const [v, d] = splitTok(a); Ed.insertToken(ed, v, d); return; }
    if (a.startsWith("v:")) { const n = a.slice(2); Ed.insertToken(ed, n, n); return; }
    if (a.startsWith("n:")) { Ed.insertToken(ed, "−", "−"); return; }   // (−): a minus sign, never "Ans −"
    if (a.startsWith("T:")) { Ed.insertTemplate(ed, a.slice(2), a.slice(2) === "frac" && fam() === "ti" ? null : null); return; }
    if (a === "k:tenpow") { Ed.insertToken(ed, "10", "10"); Ed.insertTemplate(ed, "pow"); return; }
    if (a === "k:epow") { Ed.insertToken(ed, "e", "e"); Ed.insertTemplate(ed, "pow"); return; }
  }
  // the display of a token from the key that typed it
  let lastKeyD = null;
  function splitTok(a) { const v = a.slice(2); return [v, lastKeyD != null ? lastKeyD : v]; }

  // ================= the Calculate app =================
  // Casio ClassWiz: one expression, its result under it; ▲ goes back through earlier ones.
  // fx-CG50 / TI-84: a history of entries and answers scrolling up the screen.
  function calcScreen() {
    const ed = Ed.create();
    let res = null;          // { v, opt: {dec, mixed, eng, pi}, src, items }
    let replay = -1;
    const scr = {
      kind: "calc", ed,
      render() {
        const f = fam(), histMode = f === "cg" || f === "ti";
        if (histMode) {
          const rows = S.hist.slice(-Math.floor((model().lines - 1) / 2)).map(h => `<div class="hl-q">${Ed.renderLine(h.items, null)}</div><div class="hl-a">${h.err ? esc(h.err) : valueHtml(h.v, h.opt)}</div>`).join("");
          return `<div class="hist">${rows}<div class="hl-q cur">${Ed.render(ed)}</div></div>`;
        }
        let h = `<div class="in${res ? " done" : ""}">${Ed.render(ed, !res)}</div>`;
        h += `<div class="out">${res ? valueHtml(res.v, res.opt) : ""}</div>`;
        return h;
      },
      key(a) { return calcKey(a); },
      get res() { return res; },
      set res(v) { res = v; },
    };
    const histMode = () => fam() === "cg" || fam() === "ti";
    const postfixOrOp = a => /^t:(\+|−|×|÷|²|³|⁻¹|!|%|Ⓟ|Ⓒ|→)$/.test(a) || a === "T:pow";
    function startNew(a) {
      // after a result: an operator carries on from Ans, anything else starts afresh
      if (!res && !(histMode() && Ed.empty(ed))) return;
      const keepAns = postfixOrOp(a) && !(a === "t:−" && histMode() && false);
      if (res || histMode()) {
        if (res) { Ed.clear(ed); res = null; }
        if (keepAns && Ed.empty(ed) && (S.hist.length || fam() !== "ti")) Ed.insertToken(ed, "Ans", "Ans");
      }
    }
    function evaluate(opt = {}) {
      let src = Ed.serialize(ed);
      if (!src) { if (histMode() && S.hist.length) { Ed.setItems(ed, Ed.clone(S.hist[S.hist.length - 1].items)); src = Ed.serialize(ed); } else return; }
      // "3→A" (fx-CG50, TI-84): store the value
      let storeTo = null; const arrow = src.lastIndexOf("→");
      if (arrow > 0) { storeTo = src.slice(arrow + 1).trim(); src = src.slice(0, arrow); if (!/^[A-FMXYTθnxyz]$/.test(storeTo)) { push(errorScreen(E.err("Syntax ERROR"))); return; } }
      const c = ctx();
      try {
        const v = E.run(src, c);
        if (storeTo) S.vars[storeTo] = v;
        S.preAns = S.ans; S.ans = v;
        const o = { pi: c.flags.pi, dec: !!opt.dec, frac: fam() === "ti" && (Ed.usesVar(ed.root, []) || src.includes("frac(")) };
        if (fam() === "ti" && !opt.dec) o.frac = src.includes("frac(") || src.includes("mixed(");
        res = { v, opt: o, src, items: Ed.clone(ed.root) };
        S.hist.push({ items: Ed.clone(ed.root), src, v, opt: o }); if (S.hist.length > 60) S.hist.shift();
        replay = -1;
        setLast(v, valueText(v, o), src);
        if (histMode()) { Ed.clear(ed); res = null; }
        save();
      } catch (e) {
        const goto = () => { res = null; };
        if (histMode()) { S.hist.push({ items: Ed.clone(ed.root), src, err: e.calc ? e.message : "Math ERROR" }); Ed.clear(ed); }
        push(errorScreen(e, goto));
      }
    }
    function calcKey(a) {
      if (a.startsWith("t:") || a.startsWith("n:") || a.startsWith("T:") || a.startsWith("v:") || a === "k:tenpow" || a === "k:epow") {
        if (S.stoNext && a.startsWith("v:")) { store(a.slice(2)); return true; }
        startNew(a); typeInto(ed, a); return true;
      }
      switch (a) {
        case "k:exe": evaluate(); return true;
        case "k:approx": evaluate({ dec: true }); return true;
        case "k:ac": Ed.clear(ed); res = null; replay = -1; if (histMode() && fam() === "ti") { /* clear on an empty line clears the screen */ } return true;
        case "k:del": if (res) { res = null; Ed.end(ed); } Ed.del(ed); return true;
        case "k:ins": ed.insert = !ed.insert; return true;
        case "k:left": if (res) { res = null; Ed.end(ed); return true; } Ed.left(ed); return true;
        case "k:right": if (res) { res = null; Ed.home(ed); return true; } Ed.right(ed); return true;
        case "k:up": case "k:down": {
          if (!res && !Ed.empty(ed) && Ed.vert(ed, a === "k:down" ? 1 : -1)) return true;
          // replay earlier expressions
          if (!S.hist.length) return true;
          if (a === "k:up") replay = replay < 0 ? S.hist.length - 1 : Math.max(0, replay - 1);
          else { if (replay < 0) return true; replay = Math.min(S.hist.length - 1, replay + 1); }
          const h = S.hist[replay]; Ed.setItems(ed, Ed.clone(h.items));
          res = histMode() || h.err ? null : { v: h.v, opt: h.opt, src: h.src, items: h.items };
          return true;
        }
        case "k:entry": if (S.hist.length) { replay = replay < 0 ? S.hist.length - 1 : Math.max(0, replay - 1); Ed.setItems(ed, Ed.clone(S.hist[replay].items)); } return true;
        case "k:sd": {
          if (!res) { if (!Ed.empty(ed)) { evaluate(); } return true; }
          // exact ⇄ decimal (only when there's an exact form to go back to)
          res.opt = { ...res.opt, dec: !res.opt.dec, eng: undefined, frac: fam() === "ti" ? !res.opt.frac : res.opt.frac };
          setLast(res.v, valueText(res.v, res.opt), res.src);
          return true;
        }
        case "k:mixed": if (res) res.opt = { ...res.opt, mixed: !res.opt.mixed }; return true;
        case "k:eng": case "k:engl": {
          if (!res) { if (!Ed.empty(ed)) evaluate(); if (!res) return true; }
          if (typeof res.v !== "number") return true;
          const cur = res.opt.eng == null ? 0 : res.opt.eng + (a === "k:eng" ? 1 : -1);
          res.opt = { ...res.opt, eng: res.opt.eng == null ? 0 : cur }; return true;
        }
        case "k:sto": S.stoNext = true; return true;
        case "k:rcl": push(varsScreen(n => { startNew("v:" + n); Ed.insertToken(ed, n, n); })); return true;
        case "k:mplus": case "k:mminus": {
          let v = S.ans;
          if (!res && !Ed.empty(ed)) { evaluate(); if (!res) return true; v = res.v; }
          else if (res) v = res.v;
          if (typeof v !== "number") return true;
          S.vars.M = (S.vars.M || 0) + (a === "k:mplus" ? v : -v); save(); return true;
        }
        case "k:fact": {
          if (!res && !Ed.empty(ed)) evaluate(); if (!res) return true;
          const f = factor(res.v); if (f) res = { ...res, v: f, opt: {} }; else push(message(["<b>Math ERROR</b>", "", "Whole numbers only", "(up to 10 digits)"]));
          return true;
        }
        case "k:calc": return calcFlow(ed, () => { res = null; }, r => { res = r; });
        case "k:solve": return solveFlow(ed);
      }
      return false;
    }
    function store(n) {
      S.stoNext = false;
      let v = S.ans;
      if (!res && !Ed.empty(ed)) { evaluate(); if (!res) return; v = res.v; }
      else if (res) v = res.v;
      S.vars[n] = v; save();
      res = { v, opt: {}, src: "", items: ed.root, stored: n };
      Ed.setItems(ed, [K(fmtPlain(v)), K("→"), K(n)]);
    }
    scr.evaluate = evaluate;
    return scr;
  }
  const fmtPlain = v => E.text(v, S.setup, false);
  // FACT: 1200 → 2⁴ × 3 × 5²
  function factor(v) {
    if (typeof v !== "number" || !Number.isInteger(v) || v < 2 || v > 9999999999) return null;
    let n = v; const f = [];
    for (let p = 2; p * p <= n; p++) { let k = 0; while (n % p === 0) { n /= p; k++; } if (k) f.push([p, k]); }
    if (n > 1) f.push([n, 1]);
    const items = []; f.forEach(([p, k], i) => { if (i) items.push(K("×")); items.push(K(String(p))); if (k > 1) items.push({ t: "pow", s: [[K(String(k))]] }); });
    return { fact: items, text: f.map(([p, k]) => p + (k > 1 ? "^" + k : "")).join(" × ") };
  }

  // ---------- CALC: values for the letters in the expression, then the answer ----------
  const LETTERS = ["A", "B", "C", "D", "E", "F", "M", "x", "y", "z", "X", "Y", "T", "θ", "n"];
  function lettersIn(line) {
    const out = [];
    const walk = l => l.forEach(it => { if (it.t === "k") { if (LETTERS.includes(it.v) && !out.includes(it.v)) out.push(it.v); } else it.s.forEach(walk); });
    walk(line); return out;
  }
  function calcFlow(ed, clearRes, setRes) {
    const src = Ed.serialize(ed); if (!src) return true;
    const names = lettersIn(ed.root);
    clearRes();
    const go = () => {
      // "y = 2x + 1" → stores y; otherwise the value
      try {
        const eq = src.indexOf("="), lhs = eq > 0 ? src.slice(0, eq) : null;
        const c = ctx();
        if (lhs && /^[A-FMxyzXYTθn]$/.test(lhs)) { const v = E.run(src.slice(eq + 1), c); S.vars[lhs] = v; S.preAns = S.ans; S.ans = v; setRes({ v, opt: { pi: c.flags.pi }, src }); setLast(v, valueText(v)); }
        else { const v = E.run(src, c); S.preAns = S.ans; S.ans = v; setRes({ v, opt: { pi: c.flags.pi }, src }); setLast(v, valueText(v)); }
        save();
      } catch (e) { push(errorScreen(e)); }
    };
    const eq = src.indexOf("="), assigned = eq > 0 && /^[A-FMxyzXYTθn]$/.test(src.slice(0, eq)) ? src.slice(0, eq) : null;
    const ask = names.filter(n => n !== assigned);
    if (!ask.length) { go(); return true; }
    push(form("", ask.map(n => ({ name: n, label: `<i class="vr">${n}</i>`, value: S.vars[n] || 0, kind: "num" })), vals => { Object.assign(S.vars, vals); save(); go(); }));
    return true;
  }
  // ---------- SOLVE ----------
  function solveFlow(ed) {
    const src = Ed.serialize(ed); if (!src) return true;
    const names = lettersIn(ed.root);
    const solveFor = names.includes("x") ? "x" : names.includes("X") ? "X" : names[0];
    if (!solveFor) { push(errorScreen(E.err("Syntax ERROR"))); return true; }
    const others = names.filter(n => n !== solveFor);
    const fields = [...others.map(n => ({ name: n, label: `<i class="vr">${n}</i>`, value: S.vars[n] || 0, kind: "num" })), { name: solveFor, label: `Solve for <i class="vr">${solveFor}</i>`, value: S.vars[solveFor] || 0, kind: "num" }];
    push(form("", fields, vals => {
      Object.assign(S.vars, vals);
      try {
        const r = E.solveExpr(src, ctx(), solveFor, vals[solveFor] || 0);
        S.vars[solveFor] = r.x; S.preAns = S.ans; S.ans = r.x; save();
        push(results("", [{ label: `<i class="vr">${solveFor}</i>`, value: r.x, labelText: solveFor }, { label: "L−R", value: r.lr, html: R(Ed.decItems(E.decimal(r.lr, { fmt: "norm1" }))) }]));
      } catch (e) { push(message(["<b>Can't Solve</b>", "", "[AC] :Cancel", "[◀][▶]:Goto"])); }
    }));
    return true;
  }
  // ---------- the variables (RCL / VARIABLE) ----------
  function varsScreen(insert) {
    const names = fam() === "ti" ? ["A", "B", "C", "D", "E", "F", "M", "X", "Y", "T", "θ", "n"] : ["A", "B", "C", "D", "E", "F", "x", "y", "z", "M"];
    let sel = 0;
    return {
      kind: "vars",
      render() {
        const per = model().lines >= 8 ? 8 : 3, start = Math.max(0, Math.min(sel - per + 1, names.length - per));
        return `<div class="mt-t">${fam() === "cw" ? "Variable" : "Recall"}</div><div class="mlist">${names.slice(start, start + per).map((n, j) => `<div class="ml-i${j + start === sel ? " on" : ""}"><i class="vr">${n}</i>=${R(num(S.vars[n] || 0, { dec: true }))}</div>`).join("")}</div><div class="fhint">${S.stoNext ? "Store Ans in…" : "pick one to type it"}</div>`;
      },
      key(a) {
        if (a === "k:up") { sel = (sel - 1 + names.length) % names.length; return true; }
        if (a === "k:down") { sel = (sel + 1) % names.length; return true; }
        if (a === "k:exe" || a === "k:ok") { pop(); insert(names[sel]); return true; }
        if (a.startsWith("v:") || /^t:(x|X)$/.test(a)) { const n = a.slice(2); pop(); if (S.stoNext) { S.stoNext = false; S.vars[n] = S.ans; save(); } else insert(n); return true; }
        if (/^k:(ac|back|quit|rcl)$/.test(a)) { pop(); return true; }
        return true;
      },
    };
  }

  // ================= menus: MENU, SETUP, OPTN, CONST, CATALOG … =================
  const APPS = {
    calc: { label: "Calculate", cg: "Run-Matrix", icon: "calc", run: () => setApp("calc") },
    complex: { label: "Complex", icon: "cplx", run: () => setApp("complex") },
    matrix: { label: "Matrix", icon: "mat", run: () => setApp("matrix") },
    vector: { label: "Vector", icon: "vct", run: () => setApp("vector") },
    stat: { label: "Statistics", icon: "stat", run: () => setApp("stat") },
    dist: { label: "Distribution", icon: "dist", run: () => setApp("dist") },
    table: { label: "Table", icon: "table", run: () => setApp("table") },
    equation: { label: "Equation/Func", cw: "Equation", cg: "Equation", icon: "eq", run: () => setApp("equation") },
    ineq: { label: "Inequality", icon: "ineq", run: () => setApp("ineq") },
    ratio: { label: "Ratio", icon: "ratio", run: () => setApp("ratio") },
    graph: { label: "Graph", icon: "graph", run: () => setApp("graph") },
    basen: { label: "Base-N", icon: "basen", run: () => push(message(["<b>Base-N</b>", "", "Not in this calculator", "[AC] :Back"])) },
    sheet: { label: "Spreadsheet", icon: "sheet", run: () => push(message(["<b>Spreadsheet</b>", "", "Not in this calculator", "[AC] :Back"])) },
  };
  function appMenu() {
    if (fam() === "ti") {
      // the TI's apps key: the polynomial and simultaneous solver app and Table; graphs are on their own keys
      return menu("APPLICATIONS", [
        { label: "PlySmlt2: Poly Root Finder", run: () => { setApp("equation"); polyDegree(); } },
        { label: "PlySmlt2: Simult Eqn Solver", run: () => { setApp("equation"); simulCount(); } },
        { label: "Inequality (Inequalz)", run: () => setApp("ineq") },
      ]);
    }
    const ids = model().apps;
    return menu("", ids.map(id => ({ label: (fam() === "cg" && APPS[id].cg) || (fam() === "cw" && APPS[id].cw) || APPS[id].label, icon: APPS[id].icon, run: APPS[id].run })), { grid: true });
  }
  function setApp(id) {
    S.app = id; S.stack.length = 0;
    const base = calcScreen(); S.stack.push(base);
    if (id === "stat") statStart();
    else if (id === "dist") distStart();
    else if (id === "table") tableStart();
    else if (id === "equation") eqStart();
    else if (id === "ineq") ineqStart();
    else if (id === "ratio") ratioStart();
    else if (id === "matrix") S.stack.push(matMenu("Mat"));
    else if (id === "vector") S.stack.push(matMenu("Vct"));
    else if (id === "graph") S.stack.push(graphEditor());
    changed();
  }
  function setupMenu() {
    const st = S.setup, f = fam();
    const pickInto = (k, v) => () => { st[k] = v; save(); };
    const fixMenu = (kind) => () => push(menu(kind === "fix" ? "Fix 0~9?" : "Sci 0~9?", Array.from({ length: 10 }, (_, d) => ({ label: kind === "fix" ? `Fix ${d}` : `Sci ${d || 10}`, run: () => { st.fmt = kind; st.digits = kind === "sci" ? (d || 10) : d; save(); } }))));
    if (f === "ti") {
      return menu("MODE", [
        { label: `MATHPRINT / CLASSIC: ${st.io === "line" ? "CLASSIC" : "MATHPRINT"}`, run: () => { st.io = st.io === "line" ? "math" : "line"; save(); } },
        { label: `NORMAL SCI ENG: ${st.fmt === "sci" ? "SCI" : "NORMAL"}`, run: () => { st.fmt = st.fmt === "sci" ? "norm1" : "sci"; st.digits = 10; save(); } },
        { label: `FLOAT 0123456789: ${st.fmt === "fix" ? st.digits : "FLOAT"}`, run: () => push(menu("FLOAT", [{ label: "FLOAT", run: () => { st.fmt = "norm1"; save(); } }, ...Array.from({ length: 10 }, (_, d) => ({ label: String(d), run: () => { st.fmt = "fix"; st.digits = d; save(); } }))])) },
        { label: `RADIAN DEGREE: ${st.angle === "rad" ? "RADIAN" : "DEGREE"}`, run: () => { st.angle = st.angle === "rad" ? "deg" : "rad"; save(); } },
        { label: `REAL a+bi re^θi: ${S.app === "complex" ? "a+bi" : "REAL"}`, run: () => { S.app = S.app === "complex" ? "calc" : "complex"; } },
        { label: `ANSWERS: ${st.tiAns.toUpperCase()}`, run: () => { st.tiAns = st.tiAns === "auto" ? "dec" : st.tiAns === "dec" ? "frac" : "auto"; save(); } },
        { label: "Reset all", run: resetAll },
      ]);
    }
    return menu(f === "cw" ? "Settings" : "SETUP", [
      { label: "Input/Output", run: () => push(menu("Input/Output", [{ label: "MathI/MathO", run: pickInto("io", "math") }, { label: "MathI/DecimalO", run: pickInto("io", "mathdec") }, { label: "LineI/LineO", run: pickInto("io", "line") }])) },
      { label: "Angle Unit", note: { deg: "Degree", rad: "Radian", grad: "Gradian" }[st.angle], run: () => push(menu("Angle Unit", [{ label: "Degree", run: pickInto("angle", "deg") }, { label: "Radian", run: pickInto("angle", "rad") }, { label: "Gradian", run: pickInto("angle", "grad") }])) },
      { label: "Number Format", run: () => push(menu("Number Format", [{ label: "Fix", run: fixMenu("fix") }, { label: "Sci", run: fixMenu("sci") }, { label: "Norm", run: () => push(menu("Norm 1~2?", [{ label: "Norm 1", run: () => { st.fmt = "norm1"; save(); } }, { label: "Norm 2", run: () => { st.fmt = "norm2"; save(); } }])) }])) },
      { label: "Fraction Result", run: () => push(menu("Fraction Result", [{ label: "ab/c", run: pickInto("frac", "mixed") }, { label: "d/c", run: pickInto("frac", "improper") }])) },
      { label: "Complex", run: () => push(menu("Complex", [{ label: "a+bi", run: pickInto("cplx", "rect") }, { label: "r∠θ", run: pickInto("cplx", "polar") }])) },
      { label: "Equation/Func", note: st.eqc ? "Complex Roots On" : "Off", run: () => push(menu("Complex Roots", [{ label: "On", run: pickInto("eqc", true) }, { label: "Off", run: pickInto("eqc", false) }])) },
      { label: "Reset All", run: resetAll },
    ]);
  }
  function resetAll() {
    push(menu("Reset All?", [{ label: "Yes", run: () => { Object.assign(S.setup, DEFAULT_SETUP); for (const k in S.vars) S.vars[k] = 0; S.ans = 0; S.preAns = 0; S.mats = {}; S.vcts = {}; S.statData = []; S.hist = []; save(); setApp("calc"); push(message(["Reset All", "", "Press [AC] key"])); } }, { label: "Cancel", run: () => {} }]));
  }
  // OPTN: what the current app offers, inserted into the expression
  function ins(v, d) { return () => { const c = base(); if (c && c.kind === "calc") c.key("t:" + v + "|" + (d || v)); }; }
  function insT(t) { return () => { const c = base(); if (c && c.kind === "calc") c.key("T:" + t); }; }
  const base = () => S.stack[0];
  function optnMenu() {
    const common = [
      { label: "Hyperbolic Func", run: () => push(menu("Hyperbolic", [["sinh(", "sinh("], ["cosh(", "cosh("], ["tanh(", "tanh("], ["asinh(", "sinh⁻¹("], ["acosh(", "cosh⁻¹("], ["atanh(", "tanh⁻¹("]].map(([v, d]) => ({ label: d.replace("(", ""), run: ins(v, d) })))) },
      { label: "Angle Unit", run: () => push(menu("Angle", [["°", "°"], ["ʳ", "ʳ"], ["ᵍ", "ᵍ"]].map(([v, d]) => ({ label: d, run: ins(v, d) })))) },
      { label: "Numerical Calc", run: () => push(menu("Numerical Calc", [{ label: "∫ (integral)", run: insT("integ") }, { label: "d/dx (derivative)", run: insT("deriv") }, { label: "Σ (sum)", run: insT("sigma") }, { label: "Π (product)", run: insT("prod") }])) },
      { label: "Numeric Calc", run: () => push(menu("Numeric", [["GCD(", "GCD("], ["LCM(", "LCM("], ["Int(", "Int("], ["Intg(", "Intg("], ["abs(", "Abs("], ["RanInt(", "RanInt#("]].map(([v, d]) => ({ label: d.replace("(", ""), run: ins(v, d) })))) },
    ];
    let items = common;
    if (S.app === "complex") items = [["arg(", "arg("], ["conj(", "Conjg("], ["Re(", "ReP("], ["Im(", "ImP("]].map(([v, d]) => ({ label: d.replace("(", ""), run: ins(v, d) })).concat([{ label: "▶r∠θ", run: () => { S.setup.cplx = "polar"; } }, { label: "▶a+bi", run: () => { S.setup.cplx = "rect"; } }, { label: "i", run: ins("i") }]);
    if (S.app === "stat") items = statOptn();
    if (S.app === "matrix" || S.app === "vector") items = matOptn(S.app === "matrix" ? "Mat" : "Vct");
    if (S.app === "table") items = [{ label: "Define f(x)/g(x)", run: tableStart }];
    if (S.app === "equation") items = [{ label: "Simul Equation", run: simulCount }, { label: "Polynomial", run: polyDegree }];
    return menu("", items);
  }
  const CONSTS = [
    ["Speed of light c", "299792458"], ["Planck h", "6.62607015ᴇ(−34)"], ["Elementary charge e", "1.602176634ᴇ(−19)"], ["Electron mass mₑ", "9.1093837015ᴇ(−31)"], ["Proton mass mₚ", "1.67262192369ᴇ(−27)"], ["Neutron mass mₙ", "1.67492749804ᴇ(−27)"],
    ["Atomic mass unit u", "1.66053906660ᴇ(−27)"], ["Avogadro Nₐ", "6.02214076ᴇ(23)"], ["Boltzmann k", "1.380649ᴇ(−23)"], ["Molar gas R", "8.314462618"], ["Gravitation G", "6.67430ᴇ(−11)"], ["Gravity g", "9.80665"],
    ["Permittivity ε₀", "8.8541878128ᴇ(−12)"], ["Permeability μ₀", "1.25663706212ᴇ(−6)"], ["Faraday F", "96485.33212"], ["Stefan–Boltzmann σ", "5.670374419ᴇ(−8)"], ["Rydberg R∞", "10973731.568160"], ["Bohr radius a₀", "5.29177210903ᴇ(−11)"],
  ];
  function constMenu() {
    return menu("CONST", CONSTS.map(([label, v]) => ({ label, run: () => { const c = base(); if (c.kind !== "calc") return; c.key("t:(|("); for (const it of Ed.fromText(v.replace(/ᴇ\(([^)]*)\)/, "×10^($1)"))) c.ed.root.length >= 0 && insertItem(c.ed, it); c.key("t:)|)"); } })));
  }
  function insertItem(ed, it) { const f = Ed.top(ed); f.line.splice(f.i, 0, it); f.i++; }
  function catalogMenu() {
    const t = (label, v, d) => ({ label, run: ins(v, d || v) });
    return menu("Catalog", [], { tabs: [
      { name: "Func", items: [t("Abs", "abs(", "Abs("), { label: "∫ integral", run: insT("integ") }, { label: "d/dx", run: insT("deriv") }, { label: "Σ sum", run: insT("sigma") }, { label: "Π product", run: insT("prod") }, { label: "log▫▫", run: insT("logb") }, t("GCD", "GCD("), t("LCM", "LCM("), t("Int", "Int("), t("Intg", "Intg("), t("RanInt#", "RanInt(", "RanInt#("), t("Ran#", "Ran#")] },
      { name: "Hyp", items: [["sinh(", "sinh("], ["cosh(", "cosh("], ["tanh(", "tanh("], ["asinh(", "sinh⁻¹("], ["acosh(", "cosh⁻¹("], ["atanh(", "tanh⁻¹("]].map(([v, d]) => t(d.replace("(", ""), v, d)) },
      { name: "Prob", items: [t("nPr", "Ⓟ", "P"), t("nCr", "Ⓒ", "C"), t("x!", "!"), t("Ran#", "Ran#")] },
      { name: "Angle", items: [t("°", "°"), t("ʳ", "ʳ"), t("ᵍ", "ᵍ"), t("Pol(", "Pol("), t("Rec(", "Rec(")] },
    ] });
  }
  // fx-991CW TOOLS (in Calculate)
  function toolsMenu() {
    const c = base();
    return menu("Tools", [
      { label: "Solve", run: () => c.key("k:solve") },
      { label: "Calc (values for letters)", run: () => c.key("k:calc") },
      { label: "Undo", run: () => { if (c.ed) Ed.del(c.ed); } },
      { label: "Prime Factor", run: () => c.key("k:fact") },
    ]);
  }
  // fx-991CW FORMAT: the result in another form
  function formatMenu() {
    const c = base(); if (!c || c.kind !== "calc" || !c.res) return null;
    const set = o => () => { c.res = { ...c.res, opt: { ...c.res.opt, ...o } }; setLast(c.res.v, valueText(c.res.v, c.res.opt), c.res.src); };
    return menu("Format", [
      { label: "Standard", run: set({ dec: false, mixed: false, eng: undefined }) },
      { label: "Decimal", run: set({ dec: true, eng: undefined }) },
      { label: "Improper Frac", run: set({ dec: false, mixed: false }) },
      { label: "Mixed Frac", run: set({ dec: false, mixed: true }) },
      { label: "Engineering", run: set({ eng: 0 }) },
      { label: "Prime Factor", run: () => c.key("k:fact") },
    ]);
  }
  // TI MATH (tabs MATH NUM CMPLX PROB FRAC)
  function tiMath() {
    const t = (label, v, d) => ({ label, run: ins(v, d || v) });
    const toFrac = { label: "▶Frac", run: () => { const c = base(); if (c.res) { c.res.opt = { ...c.res.opt, frac: true, dec: false }; } else { c.evaluate(); const h = S.hist[S.hist.length - 1]; if (h) h.opt = { ...h.opt, frac: true }; } } };
    const toDec = { label: "▶Dec", run: () => { const h = S.hist[S.hist.length - 1]; if (h) h.opt = { ...h.opt, frac: false, dec: true }; } };
    return menu("", [], { tabs: [
      { name: "MATH", items: [toFrac, toDec, t("³", "³"), { label: "³√(", run: insT("cbrt") }, { label: "ˣ√", run: insT("root") }, { label: "fMin(", run: () => {} }, { label: "nDeriv(", run: insT("deriv") }, { label: "fnInt(", run: insT("integ") }, { label: "summation Σ(", run: insT("sigma") }, { label: "logBASE(", run: insT("logb") }, { label: "Numeric Solver…", run: () => tiSolver() }] },
      { name: "NUM", items: [t("abs(", "abs(", "abs("), t("round(", "round("), t("iPart(", "iPart("), t("fPart(", "fPart("), t("int(", "Intg(", "int("), t("min(", "min("), t("max(", "max("), t("lcm(", "LCM(", "lcm("), t("gcd(", "GCD(", "gcd(")] },
      { name: "CMPLX", items: [t("conj(", "conj("), t("real(", "Re(", "real("), t("imag(", "Im(", "imag("), t("angle(", "arg(", "angle("), t("abs(", "abs("), t("i", "i")] },
      { name: "PROB", items: [t("rand", "Ran#", "rand"), t("nPr", "Ⓟ", " nPr "), t("nCr", "Ⓒ", " nCr "), t("!", "!"), t("randInt(", "RanInt(", "randInt(")] },
      { name: "FRAC", items: [{ label: "n/d", run: insT("frac") }, { label: "Un/d", run: insT("mixed") }, toFrac, toDec] },
    ] });
  }
  function tiSolver() {
    const e = Ed.create();
    push(form("EQUATION SOLVER", [{ name: "eq", label: "E1", kind: "expr", value: "" }, { name: "X", label: "X", kind: "num", value: S.vars.X || 0 }], v => {
      try { const r = E.solveExpr(v.eq || "0", ctx({ ti: true }), "X", v.X || 0); S.vars.X = r.x; S.ans = r.x; save(); push(results("", [{ label: "<i class=vr>X</i>", value: r.x, labelText: "X" }, { label: "E1−E2", value: r.lr, html: R(Ed.decItems(E.decimal(r.lr, {}))) }])); }
      catch (err) { push(errorScreen(E.err("NO SIGN CHANGE"))); }
    }, { hint: "type the equation (with =), ▼, a guess for X, then enter" }));
    void e;
  }
  function tiDistr() {
    return menu("DISTR", [
      { label: "normalpdf(", run: () => distForm("npd") }, { label: "normalcdf(", run: () => distForm("ncd") }, { label: "invNorm(", run: () => distForm("inv") },
      { label: "binompdf(", run: () => distForm("bpd") }, { label: "binomcdf(", run: () => distForm("bcd") }, { label: "poissonpdf(", run: () => distForm("ppd") }, { label: "poissoncdf(", run: () => distForm("pcd") },
    ]);
  }

  // ================= Statistics =================
  const STAT_TYPES = [["1", "1-Variable"], ["lin", "y=a+bx"], ["quad", "y=a+bx+cx²"], ["log", "y=a+b·ln(x)"], ["exp", "y=a·e^(bx)"], ["abx", "y=a·b^x"], ["pow", "y=a·x^b"], ["inv", "y=a+b/x"]];
  function statStart() {
    if (fam() === "ti") { push(statEditor()); return; }
    push(menu("", STAT_TYPES.map(([id, label]) => ({ label, run: () => { if (S.statType !== id) { S.statType = id; S.statData = []; } push(statEditor()); } }))));
  }
  function statEditor() {
    const two = S.statType !== "1";
    const cols = [two ? "x" : "x", ...(two ? ["y"] : []), ...(S.statFreq ? ["Freq"] : [])];
    const rows = S.statData.map(r => [r.x, ...(two ? [r.y] : []), ...(S.statFreq ? [r.f == null ? 1 : r.f] : [])]);
    return grid(fam() === "ti" ? "L1  L2" : "", cols, rows, {
      grow: true,
      save: clean => { S.statData = clean.map(r => ({ x: r[0], ...(two ? { y: r[1] } : {}), ...(S.statFreq ? { f: r[two ? 2 : 1] == null ? 1 : r[two ? 2 : 1] } : {}) })); save(); computeStat(); },
      done: () => { statResults(); },
      optn: () => push(menu("", statOptn())),
    });
  }
  function computeStat() { try { S.stat = E.stats(S.statData, S.statType === "1" ? "1" : S.statType); } catch (e) { S.stat = null; } }
  computeStat();
  function statResults() {
    computeStat(); const s = S.stat;
    if (!s) { push(errorScreen(E.err("Math ERROR"))); return; }
    const L = (h, k, t) => ({ label: h, value: s[k], labelText: t || k });
    const rows = [L("x̄", "xbar", "mean"), L("Σx", "sumx"), L("Σx²", "sumx2"), L("σ<sub>x</sub>", "sigx", "σx"), L("s<sub>x</sub>", "sx", "sx"), L("n", "nstat", "n"), L("min(x)", "minX"), L("Q₁", "Q1", "Q1"), L("Med", "Med", "median"), L("Q₃", "Q3", "Q3"), L("max(x)", "maxX")].filter(r => r.value != null && isFinite(r.value));
    if (S.statType !== "1") {
      rows.splice(0, rows.length,
        L("x̄", "xbar", "x̄"), L("Σx", "sumx"), L("Σx²", "sumx2"), L("σ<sub>x</sub>", "sigx", "σx"), L("s<sub>x</sub>", "sx", "sx"), L("ȳ", "ybar", "ȳ"), L("Σy", "sumy"), L("Σy²", "sumy2"), L("σ<sub>y</sub>", "sigy", "σy"), L("s<sub>y</sub>", "sy", "sy"), L("Σxy", "sumxy"), L("n", "nstat", "n"));
      const reg = [L("a", "rega", "a"), L("b", "regb", "b"), ...(s.regc != null ? [L("c", "regc", "c")] : []), ...(s.regr != null ? [L("r", "regr", "r")] : [])];
      rows.unshift(...reg);
    }
    push(results(fam() === "ti" ? (S.statType === "1" ? "1-Var Stats" : "Reg") : (S.statType === "1" ? "1-Variable" : STAT_TYPES.find(t => t[0] === S.statType)[1]), rows.filter(r => r.value != null && isFinite(r.value)), { dec: true }));
  }
  function statOptn() {
    const sv = (label, v) => ({ label, run: () => { home(); ins(v, label)(); } });
    return [
      { label: "Select Type", run: () => { S.stack.length = 1; statStart(); } },
      { label: "Data", run: () => push(statEditor()) },
      { label: S.statType === "1" ? "1-Variable Calc" : "Regression Calc", run: statResults },
      { label: `Frequency: ${S.statFreq ? "On" : "Off"}`, run: () => { S.statFreq = !S.statFreq; save(); } },
      { label: "Summation / Variable", run: () => push(menu("Variable", [sv("x̄", "xbar"), sv("σx", "sigx"), sv("sx", "sx"), sv("n", "nstat"), sv("Σx", "sumx"), sv("Σx²", "sumx2"), ...(S.statType !== "1" ? [sv("ȳ", "ybar"), sv("Σxy", "sumxy"), sv("a", "rega"), sv("b", "regb"), sv("r", "regr"), sv("x̂", "x̂"), sv("ŷ", "ŷ")] : [sv("Q₁", "Q1"), sv("Med", "Med"), sv("Q₃", "Q3")])])) },
    ];
  }

  // ================= Distribution =================
  const DISTS = { npd: "Normal PD", ncd: "Normal CD", inv: "Inverse Normal", bpd: "Binomial PD", bcd: "Binomial CD", ppd: "Poisson PD", pcd: "Poisson CD" };
  function distStart() { push(menu("", Object.entries(DISTS).map(([id, label]) => ({ label, run: () => distForm(id) })))); }
  const distMem = LS.get("dist") || {};
  function distForm(id) {
    const m = distMem[id] || {};
    const F = (name, label, def) => ({ name, label, kind: "num", value: m[name] != null ? m[name] : def });
    const cw = fam() === "cw" || fam() === "cg" || fam() === "ti";
    const fields = {
      npd: [F("x", "x", 0), F("s", "σ", 1), F("m", "μ", 0)],
      ncd: [F("lo", "Lower", -1), F("hi", "Upper", 1), F("s", "σ", 1), F("m", "μ", 0)],
      inv: [F("p", "Area", 0.95), F("s", "σ", 1), F("m", "μ", 0), ...(cw ? [{ name: "tail", label: "Tail", kind: "choice", choices: ["Left", "Right", "Center"], value: m.tail || 0 }] : [])],
      bpd: [F("x", "x", 0), F("N", "N", 10), F("p", "p", 0.5)],
      bcd: [...(cw ? [F("lo", "Lower", 0), F("hi", "Upper", 5)] : [F("x", "x", 0)]), F("N", "N", 10), F("p", "p", 0.5)],
      ppd: [F("x", "x", 0), F("l", "λ", 1)],
      pcd: [...(cw ? [F("lo", "Lower", 0), F("hi", "Upper", 5)] : [F("x", "x", 0)]), F("l", "λ", 1)],
    }[id];
    push(form(DISTS[id], fields, v => {
      distMem[id] = v; LS.set("dist", distMem);
      try {
        let p, label = "p";
        switch (id) {
          case "npd": p = E.normPdf(v.x, v.s, v.m); break;
          case "ncd": p = E.normCdf(v.lo, v.hi, v.s, v.m); break;
          case "inv": p = E.invNorm(v.p, v.s, v.m, ["L", "R", "C"][v.tail || 0]); label = "x"; break;
          case "bpd": p = E.binomPdf(v.x, v.N, v.p); break;
          case "bcd": p = v.lo != null ? E.binomCdf(v.hi, v.N, v.p) - (v.lo > 0 ? E.binomCdf(Math.ceil(v.lo) - 1, v.N, v.p) : 0) : E.binomCdf(v.x, v.N, v.p); break;
          case "ppd": p = E.poissonPdf(v.x, v.l); break;
          case "pcd": p = v.lo != null ? E.poissonCdf(v.hi, v.l) - (v.lo > 0 ? E.poissonCdf(Math.ceil(v.lo) - 1, v.l) : 0) : E.poissonCdf(v.x, v.l); break;
        }
        S.preAns = S.ans; S.ans = p; save();
        const rows = [{ label: label === "x" ? (id === "inv" && (v.tail === 2) ? "x₁" : "x") : "p", value: p, labelText: label }];
        if (id === "inv" && v.tail === 2) { const x2 = 2 * v.m - p; rows.push({ label: "x₂", value: x2, labelText: "x2" }); }
        push(results(DISTS[id], rows, { dec: true }));
      } catch (e) { push(errorScreen(e)); }
    }));
  }

  // ================= Table =================
  function tableStart() {
    const two = fam() !== "ti";
    push(form(fam() === "ti" ? "Y=" : "", [
      { name: "f", label: fam() === "ti" ? "Y₁" : "f(x)", kind: "expr", value: S.funcs.fText || "" },
      ...(two ? [{ name: "g", label: "g(x)", kind: "expr", value: S.funcs.gText || "" }] : []),
    ], v => {
      S.funcs.f = v.f; S.funcs.g = v.g || "";
      const f0 = S.stack[S.stack.length - 1]; void f0;
      save();
      const tm = LS.get("tableRange") || { start: 1, end: 5, step: 1 };
      push(form("Table Range", [{ name: "start", label: "Start", kind: "num", value: tm.start }, { name: "end", label: "End", kind: "num", value: tm.end }, { name: "step", label: "Step", kind: "num", value: tm.step }], r => {
        LS.set("tableRange", r);
        if (!(r.step > 0) || r.end < r.start || (r.end - r.start) / r.step > 199) { push(errorScreen(E.err("Range ERROR"))); return; }
        push(tableView(r));
      }));
    }, { anyExe: false }));
  }
  function tableView(r) {
    const xs = []; for (let x = r.start, i = 0; x <= r.end + 1e-9 && i < 200; x = r.start + (++i) * r.step) xs.push(Number(x.toPrecision(12)));
    const fns = [["f(x)", S.funcs.f], ["g(x)", S.funcs.g]].filter(([, s]) => s);
    const cols = ["x", ...fns.map(([n]) => fam() === "ti" ? "Y₁" : n)];
    const vals = xs.map(x => [x, ...fns.map(([, s]) => { try { const v = E.run(s, ctx({ vars: { ...S.vars, x, X: x } })); return typeof v === "number" ? v : NaN; } catch (e) { return NaN; } })]);
    let sel = 0;
    return {
      kind: "table",
      render() {
        const per = model().lines >= 8 ? 7 : 3, start = Math.max(0, Math.min(sel - per + 1, vals.length - per));
        return `<table class="gd tb"><tr><th></th>${cols.map(c => `<th>${c}</th>`).join("")}</tr>${vals.slice(start, start + per).map((row, j) => `<tr><th>${j + start + 1}</th>${row.map(v => `<td class="${j + start === sel ? "on" : ""}">${isFinite(v) ? R(num(v, { dec: true })) : "ERROR"}</td>`).join("")}</tr>`).join("")}</table><div class="gline">${R(num(vals[sel][1], {}))}</div>`;
      },
      key(a) { if (a === "k:up") { sel = Math.max(0, sel - 1); return true; } if (a === "k:down") { sel = Math.min(vals.length - 1, sel + 1); return true; } if (/^k:(ac|back|quit|exe)$/.test(a)) { pop(); return true; } return true; },
    };
  }

  // ================= Equation: simultaneous and polynomial =================
  function eqStart() {
    if (fam() === "ti") return;
    push(menu("", [{ label: "Simul Equation", run: simulCount }, { label: "Polynomial", run: polyDegree }, ...(fam() === "cg" ? [{ label: "Solver", run: () => tiSolver() }] : [])]));
  }
  function simulCount() { push(menu("Number of Unknowns?", [2, 3, 4].map(n => ({ label: `${n} Unknowns`, run: () => simulGrid(n) })))); }
  function polyDegree() { push(menu("Polynomial Degree?", [2, 3, 4].map(n => ({ label: ["", "", "ax²+bx+c", "ax³+bx²+cx+d", "ax⁴+bx³+cx²+dx+e"][n], run: () => polyGrid(n) })))); }
  const eqMem = LS.get("eq") || {};
  function simulGrid(n) {
    const names = ["x", "y", "z", "t"].slice(0, n);
    const old = eqMem["s" + n];
    const rows = old || Array.from({ length: n }, () => Array(n + 1).fill(0));
    const heads = ["a", "b", "c", "d", "e"].slice(0, n + 1).map(l => `<i>${l}</i>`);
    push(grid(`${n} unknowns`, heads, rows, {
      save: r => { eqMem["s" + n] = r; LS.set("eq", eqMem); },
      done: r => {
        const R_ = E.simul(r.map(row => row.map(v => v || 0)));
        if (R_.none) { push(message(["<b>No Solution</b>"])); return; }
        if (R_.infinite) { push(message(["<b>Infinite Solution</b>"])); return; }
        S.preAns = S.ans; S.ans = R_.x[0]; save();
        push(results("", R_.x.map((v, i) => ({ label: `<i class="vr">${names[i]}</i>`, value: v, labelText: names[i] })), { one: fam() !== "cg" && fam() !== "ti" }));
      },
    }));
  }
  function polyGrid(n) {
    const letters = ["a", "b", "c", "d", "e"].slice(0, n + 1);
    const old = eqMem["p" + n];
    push(grid(["", "", "ax²+bx+c=0", "ax³+bx²+cx+d=0", "ax⁴+bx³+cx²+dx+e=0"][n], letters.map(l => `<i>${l}</i>`), [old || Array(n + 1).fill(0)], {
      save: r => { eqMem["p" + n] = r[0]; LS.set("eq", eqMem); },
      done: r => {
        const co = r[0].map(v => v || 0);
        if (!co[0]) { push(errorScreen(E.err("Math ERROR"))); return; }
        let roots;
        try { roots = E.polyRoots(co); } catch (e) { push(errorScreen(e)); return; }
        if (!S.setup.eqc && roots.every(E.isC)) { push(message(["<b>No Real Roots</b>"])); return; }
        let shown = S.setup.eqc ? roots : roots.filter(x => !E.isC(x));
        if (fam() !== "ti") shown = [...shown.filter(x => !E.isC(x)).reverse(), ...shown.filter(E.isC)];   // ClassWiz: x₁ the largest
        const rows = shown.map((v, i) => ({ label: `<i class="vr">x</i><sub>${shown.length > 1 ? i + 1 : ""}</sub>`, value: v, labelText: shown.length > 1 ? "x" + (i + 1) : "x" }));
        if (n === 2) { const vx = E.vertex(co[0], co[1], co[2]); rows.push({ label: `<i class="vr">x</i>-Value ${vx.max ? "Maximum" : "Minimum"}`, value: vx.x, labelText: "turning point x" }, { label: `<i class="vr">y</i>-Value ${vx.max ? "Maximum" : "Minimum"}`, value: vx.y, labelText: "turning point y" }); }
        if (typeof shown[0] === "number") { S.preAns = S.ans; S.ans = shown[0]; save(); }
        push(results("", rows, { one: fam() !== "cg" && fam() !== "ti" }));
      },
    }));
  }
  // ================= Inequality =================
  function ineqStart() {
    push(menu("Polynomial Degree?", [2, 3, 4].map(n => ({ label: ["", "", "ax²+bx+c", "ax³+bx²+cx+d", "ax⁴+bx³+cx²+dx+e"][n], run: () => {
      push(menu("", [">", "<", "≥", "≤"].map(op => ({ label: `${["", "", "ax²+bx+c", "ax³+bx²+cx+d", "ax⁴+…"][n]}${op}0`, run: () => {
        const letters = ["a", "b", "c", "d", "e"].slice(0, n + 1);
        push(grid(`…${op}0`, letters.map(l => `<i>${l}</i>`), [Array(n + 1).fill(0)], { done: r => {
          const co = r[0].map(v => v || 0); if (!co[0]) { push(errorScreen(E.err("Math ERROR"))); return; }
          const sol = E.inequality(co, op);
          if (sol.all) { push(message(["<b>All Real Numbers</b>"])); return; }
          if (sol.none) { push(message(["<b>No Solution</b>"])); return; }
          const show = x => R(num(x));
          const lines = sol.intervals.map(iv => {
            if (iv.lo === iv.hi) return `<i class="vr">x</i>=${show(iv.lo)}`;
            const lo = isFinite(iv.lo) ? `${show(iv.lo)}${iv.loIn ? "≤" : "<"}` : "";
            const hi = isFinite(iv.hi) ? `${iv.hiIn ? "≤" : "<"}${show(iv.hi)}` : "";
            return `${lo}<i class="vr">x</i>${hi}`;
          });
          push(results("", lines.map((html, i) => ({ html: (i ? ", " : "") + html, label: null }))));
          setLast(null, sol.intervals.map(iv => iv.lo === iv.hi ? `x = ${E.text(iv.lo)}` : `${isFinite(iv.lo) ? E.text(iv.lo) + (iv.loIn ? " ≤ " : " < ") : ""}x${isFinite(iv.hi) ? (iv.hiIn ? " ≤ " : " < ") + E.text(iv.hi) : ""}`).join(" or "));
        } }));
      } }))));
    } }))));
  }
  // ================= Ratio =================
  function ratioStart() {
    push(menu("", [{ label: "A:B=X:D", run: () => ratioForm(0) }, { label: "A:B=C:X", run: () => ratioForm(1) }]));
  }
  function ratioForm(kind) {
    push(form(kind ? "A:B=C:X" : "A:B=X:D", [{ name: "A", label: "A", kind: "num", value: 1 }, { name: "B", label: "B", kind: "num", value: 2 }, { name: "C", label: kind ? "C" : "D", kind: "num", value: 3 }], v => {
      if (!v.A || (!kind && !v.B)) { push(errorScreen(E.err("Math ERROR"))); return; }
      const x = kind ? v.B * v.C / v.A : v.A * v.C / v.B;
      S.preAns = S.ans; S.ans = x; save();
      push(results("", [{ label: '<i class="vr">X</i>', value: x, labelText: "X" }]));
    }));
  }
  // ================= Matrix and Vector =================
  function matMenu(kind) {
    const store = kind === "Mat" ? S.mats : S.vcts;
    return menu(kind === "Mat" ? "Define Matrix" : "Define Vector", ["A", "B", "C", "D"].map(n => ({
      label: `${kind}${n}${store[n] ? (kind === "Mat" ? `  ${store[n].length}×${store[n][0].length}` : `  ${store[n].length}D`) : ""}`,
      run: () => kind === "Mat" ? push(menu(`Mat${n} Rows?`, [1, 2, 3, 4].map(rr => ({ label: `${rr} Row${rr > 1 ? "s" : ""}`, run: () => push(menu("Columns?", [1, 2, 3, 4].map(cc => ({ label: `${cc} Column${cc > 1 ? "s" : ""}`, run: () => matGrid(kind, n, rr, cc) })))) }))))
        : push(menu(`Vct${n} Dimension?`, [2, 3].map(d => ({ label: `${d} Dimensions`, run: () => matGrid(kind, n, 1, d) })))),
    })));
  }
  function matGrid(kind, n, rr, cc) {
    const store = kind === "Mat" ? S.mats : S.vcts;
    const old = store[n];
    const rows = kind === "Mat" ? (old && old.length === rr && old[0].length === cc ? old : Array.from({ length: rr }, () => Array(cc).fill(0))) : [old && old.length === cc ? old : Array(cc).fill(0)];
    push(grid(`${kind}${n}`, Array.from({ length: cc }, (_, i) => String(i + 1)), rows, {
      save: r => { if (kind === "Mat") S.mats[n] = r.map(row => row.map(v => v || 0)); else S.vcts[n] = r[0].map(v => v || 0); save(); },
    }));
  }
  function matOptn(kind) {
    const t = (label, v) => ({ label, run: ins(v, label) });
    if (kind === "Mat") return [{ label: "Define Matrix", run: () => push(matMenu("Mat")) }, { label: "Edit Matrix", run: () => push(matMenu("Mat")) }, t("MatA", "MatA"), t("MatB", "MatB"), t("MatC", "MatC"), t("MatD", "MatD"), t("MatAns", "MatAns"), t("Determinant", "det("), t("Transposition", "trn("), t("Identity", "Identity("), t("Ref", "ref("), t("Rref", "rref(")];
    return [{ label: "Define Vector", run: () => push(matMenu("Vct")) }, t("VctA", "VctA"), t("VctB", "VctB"), t("VctC", "VctC"), t("VctD", "VctD"), t("VctAns", "VctAns"), t("Dot Product", "dot("), t("Cross Product", "cross("), t("Angle", "angle("), t("Unit Vector", "unitV(")];
  }
  // matrix answers are kept as MatAns / VctAns
  listeners.add(() => { if (S.ans && S.ans.mat) S.mats.Ans = S.ans.mat; if (S.ans && S.ans.vec) S.vcts.Ans = S.ans.vec; });

  // ================= Graph (fx-CG50, TI-84) =================
  function graphEditor() {
    let sel = 0; const ed = Ed.create(); let editing = false;
    const names = fam() === "ti" ? ["Y₁", "Y₂", "Y₃", "Y₄", "Y₅", "Y₆"] : ["Y1", "Y2", "Y3", "Y4", "Y5", "Y6"];
    const COLORS = ["#1d6fe0", "#d92b2b", "#1c9a3e", "#a23bc7", "#e07a12", "#111"];
    const scr = {
      kind: "graphed", fkeys: fam() === "cg" ? ["SELECT", "DELETE", "TYPE", "TOOL", "MODIFY", "DRAW"] : null,
      render() {
        return `<div class="mt-t">${fam() === "ti" ? "Plot1 Plot2 Plot3" : "Graph Func  :Y="}</div><div class="ylist">${names.map((n, i) => `<div class="yi${i === sel ? " on" : ""}"><span class="yn" style="color:${COLORS[i]}">${n}${fam() === "ti" ? "=" : "="}</span><span class="yv">${i === sel && editing ? Ed.render(ed) : S.graphs[i] ? Ed.renderLine(Ed.fromText(S.graphs[i].replace(/X/g, "x")), null) : ""}</span></div>`).join("")}</div>`;
      },
      key(a) {
        if (a === "k:up") { commit(); sel = (sel + 5) % 6; return true; }
        if (a === "k:down") { commit(); sel = (sel + 1) % 6; return true; }
        if (a === "k:exe") { if (editing) { commit(); sel = (sel + 1) % 6; } else { editing = true; Ed.setItems(ed, Ed.fromText(S.graphs[sel] || "")); } return true; }
        if (a === "k:del" || a === "k:f2") { if (editing) Ed.del(ed); else { S.graphs[sel] = ""; save(); } return true; }
        if (a === "k:ac") { if (editing) { editing = false; Ed.clear(ed); } else { S.graphs[sel] = ""; save(); } return true; }
        if (a === "k:left" || a === "k:right") { if (editing) a === "k:left" ? Ed.left(ed) : Ed.right(ed); return true; }
        if (a === "k:graph" || a === "k:f6") { commit(); push(graphView()); return true; }
        if (a === "k:back" || a === "k:quit") { commit(); if (fam() === "ti") home(); else pop(); return true; }
        if (a.startsWith("t:") || a.startsWith("n:") || a.startsWith("T:") || a.startsWith("v:") || a === "k:tenpow" || a === "k:epow") { if (!editing) { editing = true; Ed.clear(ed); } typeInto(ed, a.replace(/^t:X(\|X)?$/, "t:x|x")); return true; }
        return false;
      },
    };
    function commit() { if (!editing) return; editing = false; S.graphs[sel] = Ed.serialize(ed).replace(/X/g, "x"); save(); }
    return scr;
  }
  function graphView() {
    const W = model().id === "ti84ce" ? 320 : 384, H = model().id === "ti84ce" ? 210 : 190;
    const COLORS = ["#1d6fe0", "#d92b2b", "#1c9a3e", "#a23bc7", "#e07a12", "#111"];
    let trace = null;          // { i: function index, x }
    let solveMsg = "";
    const fns = () => S.graphs.map((s, i) => s ? { i, f: (() => { try { return E.fn(s, ctx()); } catch (e) { return null; } })() } : null).filter(g => g && g.f);
    const w = S.win;
    const px = x => (x - w.xmin) / (w.xmax - w.xmin) * W, py = y => H - (y - w.ymin) / (w.ymax - w.ymin) * H;
    const scr = {
      kind: "graph", fkeys: fam() === "cg" ? ["TRACE", "ZOOM", "V-WIN", "G-SOLV", "", "Y="] : null,
      render() {
        return `<div class="gwrap"><canvas class="gcv" width="${W * 2}" height="${H * 2}" data-graph="1"></canvas>${trace ? `<div class="gtrace">${fam() === "ti" ? `Y${trace.i + 1}=` : ""}<span>X=${E.decimal(trace.x, {}, 6).mant}</span> <span>Y=${isFinite(trace.y) ? E.decimal(trace.y, {}, 6).mant : "—"}</span></div>` : ""}${solveMsg ? `<div class="gtrace sv">${solveMsg}</div>` : ""}</div>`;
      },
      draw(cv) {
        const g = cv.getContext("2d"); g.setTransform(2, 0, 0, 2, 0, 0);
        g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
        // grid and axes
        g.strokeStyle = "#e6e9ef"; g.lineWidth = 1;
        if ((w.xmax - w.xmin) / (w.xscl || 1) < 60) for (let x = Math.ceil(w.xmin / w.xscl) * w.xscl; x <= w.xmax; x += w.xscl) { g.beginPath(); g.moveTo(px(x) + .5, 0); g.lineTo(px(x) + .5, H); g.stroke(); }
        if ((w.ymax - w.ymin) / (w.yscl || 1) < 60) for (let y = Math.ceil(w.ymin / w.yscl) * w.yscl; y <= w.ymax; y += w.yscl) { g.beginPath(); g.moveTo(0, py(y) + .5); g.lineTo(W, py(y) + .5); g.stroke(); }
        g.strokeStyle = "#333"; g.beginPath(); g.moveTo(0, py(0) + .5); g.lineTo(W, py(0) + .5); g.moveTo(px(0) + .5, 0); g.lineTo(px(0) + .5, H); g.stroke();
        for (const { i, f } of fns()) {
          g.strokeStyle = COLORS[i]; g.lineWidth = 1.6; g.beginPath(); let pen = false, lastY = null;
          for (let sx = 0; sx <= W; sx += 0.5) {
            const x = w.xmin + sx / W * (w.xmax - w.xmin); let y; try { y = f(x); } catch (e) { y = NaN; }
            const sy = py(y);
            if (!isFinite(y) || (lastY != null && Math.abs(sy - lastY) > H * 2)) { pen = false; lastY = null; continue; }
            if (!pen) { g.moveTo(sx, sy); pen = true; } else g.lineTo(sx, sy); lastY = sy;
          }
          g.stroke();
        }
        if (trace) {
          const X = px(trace.x), Y = py(trace.y);
          g.strokeStyle = "#000"; g.lineWidth = 1; g.beginPath(); g.moveTo(X - 6, Y); g.lineTo(X + 6, Y); g.moveTo(X, Y - 6); g.lineTo(X, Y + 6); g.stroke();
        }
      },
      key(a) {
        const list = fns();
        const setTrace = (i, x) => { const g = list[i] || list[0]; if (!g) return; let y; try { y = g.f(x); } catch (e) { y = NaN; } trace = { k: i, i: g.i, x, y }; S.vars.X = x; S.vars.Y = y; solveMsg = ""; };
        if (a === "k:trace" || a === "k:f1") { setTrace(0, (w.xmin + w.xmax) / 2); return true; }
        if (trace && (a === "k:left" || a === "k:right")) { setTrace(trace.k, trace.x + (a === "k:right" ? 1 : -1) * (w.xmax - w.xmin) / 94); return true; }
        if (trace && (a === "k:up" || a === "k:down")) { setTrace((trace.k + (a === "k:down" ? 1 : list.length - 1)) % list.length, trace.x); return true; }
        if (!trace && (a === "k:left" || a === "k:right" || a === "k:up" || a === "k:down")) {
          const dx = (w.xmax - w.xmin) / 8, dy = (w.ymax - w.ymin) / 8;
          if (a === "k:left") { w.xmin -= dx; w.xmax -= dx; } if (a === "k:right") { w.xmin += dx; w.xmax += dx; } if (a === "k:up") { w.ymin += dy; w.ymax += dy; } if (a === "k:down") { w.ymin -= dy; w.ymax -= dy; }
          save(); return true;
        }
        if (a === "k:zoom" || a === "k:f2") { push(zoomMenu()); return true; }
        if (a === "k:window" || a === "k:f3") { push(windowForm()); return true; }
        if (a === "k:gcalc" || a === "k:f4") { push(gsolveMenu(list, (msg, x, y, i) => { solveMsg = msg; if (x != null) { trace = { k: i || 0, i: (list[i || 0] || {}).i, x, y }; S.vars.X = x; S.vars.Y = y; S.ans = x; setLast(x, msg.replace(/<[^>]+>/g, "")); } })); return true; }
        if (a === "k:yeq" || a === "k:f6" || a === "k:back") { trace = null; pop(); if (top().kind !== "graphed") push(graphEditor()); return true; }
        if (a === "k:ac" || a === "k:exe") { trace = null; solveMsg = ""; return true; }
        if (a === "k:graph") return true;
        if (a === "k:quit") { home(); return true; }
        return false;
      },
    };
    return scr;
  }
  function zoomMenu() {
    const w = S.win;
    const z = k => () => { const cx = (w.xmin + w.xmax) / 2, cy = (w.ymin + w.ymax) / 2, hx = (w.xmax - w.xmin) / 2 * k, hy = (w.ymax - w.ymin) / 2 * k; Object.assign(w, { xmin: cx - hx, xmax: cx + hx, ymin: cy - hy, ymax: cy + hy }); save(); };
    return menu("ZOOM", [
      { label: "Zoom In", run: z(0.5) }, { label: "Zoom Out", run: z(2) },
      { label: "ZStandard", run: () => { Object.assign(w, { xmin: -10, xmax: 10, ymin: -10, ymax: 10, xscl: 1, yscl: 1 }); save(); } },
      { label: "ZTrig", run: () => { const d = S.setup.angle === "deg"; Object.assign(w, { xmin: d ? -360 : -2 * Math.PI, xmax: d ? 360 : 2 * Math.PI, ymin: -1.6, ymax: 1.6, xscl: d ? 90 : Math.PI / 2, yscl: 0.5 }); save(); } },
      { label: "ZSquare / Initial", run: () => { Object.assign(w, { xmin: -10, xmax: 10, ymin: -6, ymax: 6, xscl: 1, yscl: 1 }); save(); } },
      { label: "ZoomFit", run: () => {
        const ys = []; for (const s of S.graphs) if (s) { let f; try { f = E.fn(s, ctx()); } catch (e) { continue; } for (let k = 0; k <= 100; k++) { const y = f(w.xmin + k / 100 * (w.xmax - w.xmin)); if (isFinite(y)) ys.push(y); } }
        if (ys.length) { const lo = Math.min(...ys), hi = Math.max(...ys), pad = (hi - lo) * 0.08 || 1; w.ymin = lo - pad; w.ymax = hi + pad; w.yscl = niceStep((hi - lo) / 8); save(); }
      } },
    ]);
  }
  const niceStep = d => { const p = Math.pow(10, Math.floor(Math.log10(d || 1))); const m = d / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };
  function windowForm() {
    const w = S.win;
    return form(fam() === "ti" ? "WINDOW" : "View Window", ["xmin", "xmax", "xscl", "ymin", "ymax", "yscl"].map(k => ({ name: k, label: k.replace("min", "min").replace(/^x/, "X").replace(/^y/, "Y"), kind: "num", value: w[k] })), v => { if (v.xmin >= v.xmax || v.ymin >= v.ymax) { push(errorScreen(E.err("Range ERROR"))); return; } Object.assign(w, v); save(); });
  }
  // G-Solv / CALC: roots, max, min, y-intercept, intersection, value, dy/dx, ∫dx — over the view window
  function gsolveMenu(list, show) {
    const w = S.win;
    const pickFn = (run) => () => { if (!list.length) { show("No graph"); return; } run(0); };
    const scan = (f, kind) => {
      const out = [], N = 400, xs = Array.from({ length: N + 1 }, (_, k) => w.xmin + k / N * (w.xmax - w.xmin));
      if (kind === "root") {
        for (let k = 0; k < N; k++) { const a = f(xs[k]), b = f(xs[k + 1]); if (isFinite(a) && isFinite(b) && (a === 0 || a * b < 0)) { try { const r = E.solve(f, (xs[k] + xs[k + 1]) / 2); if (r.x >= xs[k] - 1e-9 && r.x <= xs[k + 1] + 1e-9) out.push(r.x); } catch (e) {} } }
      } else {
        for (let k = 1; k < N; k++) {
          const a = f(xs[k - 1]), b = f(xs[k]), c = f(xs[k + 1]);
          if ([a, b, c].every(isFinite) && (kind === "max" ? b >= a && b > c : b <= a && b < c)) {
            let lo = xs[k - 1], hi = xs[k + 1];                // golden section
            for (let i = 0; i < 100; i++) { const m1 = lo + (hi - lo) * 0.382, m2 = lo + (hi - lo) * 0.618; if ((kind === "max") === (f(m1) > f(m2))) hi = m2; else lo = m1; }
            out.push((lo + hi) / 2);
          }
        }
      }
      return out;
    };
    const fmtX = x => R(num(Math.abs(x) < 1e-10 ? 0 : Number(x.toPrecision(10)), {}));
    const pts = (kind, label) => pickFn(i => { const f = list[i].f, xs = scan(f, kind); if (!xs.length) { show("Not Found"); return; } const x = xs[0], y = f(x); show(`${label} X=${fmtX(x)} Y=${fmtX(Math.abs(y) < 1e-10 ? 0 : y)}${xs.length > 1 ? ` <small>(${xs.length} found: ${xs.slice(0, 4).map(z => E.decimal(z, {}, 6).mant).join(", ")})</small>` : ""}`, x, y, i); });
    return menu(fam() === "ti" ? "CALCULATE" : "G-Solv", [
      { label: fam() === "ti" ? "value" : "Y-ICEPT / value", run: pickFn(i => { const y = list[i].f(0); show(`Y-ICEPT X=0 Y=${fmtX(y)}`, 0, y, i); }) },
      { label: fam() === "ti" ? "zero" : "ROOT", run: pts("root", "ROOT") },
      { label: fam() === "ti" ? "minimum" : "MIN", run: pts("min", "MIN") },
      { label: fam() === "ti" ? "maximum" : "MAX", run: pts("max", "MAX") },
      { label: fam() === "ti" ? "intersect" : "INTSECT", run: () => {
        if (list.length < 2) { show("Need 2 graphs"); return; }
        const f = x => list[0].f(x) - list[1].f(x), xs = scan(f, "root"); if (!xs.length) { show("Not Found"); return; }
        const x = xs[0], y = list[0].f(x); show(`INTSECT X=${fmtX(x)} Y=${fmtX(y)}${xs.length > 1 ? ` <small>(${xs.length} found)</small>` : ""}`, x, y, 0);
      } },
      { label: fam() === "ti" ? "dy/dx" : "dY/dX", run: pickFn(i => { push(form("dy/dx at", [{ name: "x", label: "X", kind: "num", value: 0 }], v => { const d = E.derivative(list[i].f, v.x); show(`dY/dX=${fmtX(d)} at X=${fmtX(v.x)}`, v.x, list[i].f(v.x), i); })); }) },
      { label: "∫f(x)dx", run: pickFn(i => { push(form("∫ from … to …", [{ name: "a", label: "Lower", kind: "num", value: 0 }, { name: "b", label: "Upper", kind: "num", value: 1 }], v => { const r = E.integrate(list[i].f, v.a, v.b); show(`∫dx=${fmtX(r)}`, v.b, list[i].f(v.b), i); })); }) },
    ]);
  }

  // ================= the last answer (for the page) =================
  let last = { v: 0, text: "0", src: "" };
  function setLast(v, text, src) { last = { v, text: text || "", src: src || "" }; for (const f of lastListeners) try { f(last); } catch (e) {} }
  const lastListeners = new Set();

  // ================= keys =================
  function press(act, d) {
    if (act === "k:none") return;
    if (S.off) { if (act === "k:on" || act === "k:ac") { S.off = false; changed(); } return; }
    lastKeyD = d != null ? d : null;
    // the key's own job first
    const t = top();
    if (act === "k:shift") { S.shift = !S.shift; S.alpha = false; changed(); return; }
    if (act === "k:alpha") { S.alpha = !S.alpha; S.shift = false; changed(); return; }
    S.shift = false; S.alpha = false;
    try {
      if (t && t.key(act)) { changed(); return; }
      switch (act) {
        case "k:on": home(); { const c = base(); if (c.kind === "calc") c.key("k:ac"); } break;
        case "k:off": S.off = true; break;
        case "k:menu": push(appMenu()); break;
        case "k:apps": push(appMenu()); break;
        case "k:setup": push(setupMenu()); break;
        case "k:optn": push(optnMenu()); break;
        case "k:const": push(constMenu()); break;
        case "k:catalog": push(catalogMenu()); break;
        case "k:tools": push(toolsMenu()); break;
        case "k:format": { const m = formatMenu(); if (m) push(m); break; }
        case "k:function": push(form("Define f(x)", [{ name: "f", label: "f(x)", kind: "expr", value: S.funcs.f }, { name: "g", label: "g(x)", kind: "expr", value: S.funcs.g }], v => { S.funcs.f = v.f; S.funcs.g = v.g; save(); })); break;
        case "k:reset": resetAll(); break;
        case "k:back": case "k:quit": home(); break;
        case "k:math": push(tiMath()); break;
        case "k:test": push(menu("TEST", ["=", "≠", ">", "≥", "<", "≤"].map(o => ({ label: o, run: ins(o) })))); break;
        case "k:angle": push(menu("ANGLE", [["°", "°"], ["ʳ", "ʳ"], ["Pol(", "R▶Pr("], ["Rec(", "P▶Rx("]].map(([v, l]) => ({ label: l, run: ins(v, l) })))); break;
        case "k:distr": push(tiDistr()); break;
        case "k:stat": S.app = "stat"; push(menu("", [], { tabs: [{ name: "EDIT", items: [{ label: "Edit…", run: () => push(statEditor()) }, { label: "Clear lists", run: () => { S.statData = []; save(); } }] }, { name: "CALC", items: [{ label: "1-Var Stats", run: () => { S.statType = "1"; save(); statResults(); } }, ...STAT_TYPES.slice(1).map(([id, l]) => ({ label: { lin: "LinReg(a+bx)", quad: "QuadReg", log: "LnReg", exp: "ExpReg", abx: "ExpReg (ab^x)", pow: "PwrReg", inv: "Reciprocal" }[id] || l, run: () => { S.statType = id; save(); statResults(); } }))] }] })); break;
        case "k:yeq": S.app = "graph"; push(graphEditor()); break;
        case "k:graph": S.app = "graph"; push(graphView()); break;
        case "k:window": push(windowForm()); break;
        case "k:zoom": push(zoomMenu()); break;
        case "k:trace": { S.app = "graph"; const g = graphView(); push(g); g.key("k:trace"); break; }
        case "k:gcalc": { const g = graphView(); push(g); g.key("k:gcalc"); break; }
        case "k:table": tableFromGraphs(); break;
        case "k:tblset": tableStart(); break;
        case "k:tifrac": push(menu("FRAC", [{ label: "n/d", run: insT("frac") }, { label: "Un/d", run: insT("mixed") }, { label: "▶F◀▶D", run: () => { const h = S.hist[S.hist.length - 1]; if (h) h.opt = { ...h.opt, frac: !h.opt.frac, dec: !!h.opt.frac }; } }])); break;
        case "k:tifunc": push(menu("FUNC", [{ label: "summation Σ(", run: insT("sigma") }, { label: "nDeriv(", run: insT("deriv") }, { label: "fnInt(", run: insT("integ") }, { label: "logBASE(", run: insT("logb") }])); break;
        case "k:matrixmenu": push(menu("MATRIX", [{ label: "Edit [A]…[D]", run: () => push(matMenu("Mat")) }, ...["A", "B", "C", "D"].map(n => ({ label: `[${n}]`, run: ins("Mat" + n, `[${n}]`) })), { label: "det(", run: ins("det(") }, { label: "ᵀ (transpose)", run: ins("trn(", "trn(") }, { label: "rref(", run: ins("rref(") }])); break;
        case "k:fk": break;
        default:
          // anything else typed while a menu is open goes nowhere; F-keys on the CG work the screen's soft menu
          if (/^k:f\d$/.test(act) && fam() === "cg") { cgFkey(+act.slice(3)); break; }
      }
    } catch (e) { console.warn("calc", e); push(errorScreen(e)); }
    changed();
  }
  // fx-CG50 soft keys in Run-Matrix
  function cgFkey(n) {
    if (top().kind !== "calc") return;
    if (n === 1) push(appMenu());
    if (n === 6) press("k:optn");
  }
  function tableFromGraphs() {
    const f = S.graphs.find(Boolean); if (!f) { tableStart(); return; }
    S.funcs.f = f; S.funcs.g = S.graphs.filter(Boolean)[1] || ""; const tm = LS.get("tableRange") || { start: -3, end: 3, step: 1 }; push(tableView(tm));
  }

  // ================= drawing the device =================
  function status() {
    const f = fam(), st = S.setup;
    const ang = { deg: "D", rad: "R", grad: "G" }[st.angle];
    if (f === "ti") return `<div class="sb ti">${st.io === "line" ? "CLASSIC" : "MATHPRINT"} ${st.fmt === "fix" ? "FIX" + st.digits : "NORMAL FLOAT AUTO"} ${S.app === "complex" ? "a+bi" : "REAL"} ${st.angle === "rad" ? "RADIAN" : "DEGREE"} MP${S.shift ? ' <b class="i2">2nd</b>' : ""}${S.alpha ? ' <b class="ia">A</b>' : ""}</div>`;
    const app = S.app && S.app !== "calc" ? `<span class="sa">${(APPS[S.app] || {}).label || ""}</span>` : "";
    return `<div class="sb">${S.shift ? '<b class="is">S</b>' : "<b></b>"}${S.alpha ? '<b class="ia">A</b>' : "<b></b>"}${S.vars.M ? "<b>M</b>" : "<b></b>"}${S.stoNext ? "<b>STO</b>" : ""}<b class="iang">${ang}</b>${st.io === "math" ? "<b>Math▲</b>" : st.io === "line" ? "<b>Line</b>" : "<b>Math</b>"}${st.fmt === "fix" ? `<b>FIX</b>` : st.fmt === "sci" ? "<b>SCI</b>" : ""}${app}<span class="bat"></span></div>`;
  }
  function screenHtml() {
    if (S.off) return `<div class="scr off"></div>`;
    const t = top();
    const fk = t && t.fkeys ? `<div class="fkeys">${t.fkeys.map(x => `<span>${x}</span>`).join("")}</div>` : (fam() === "cg" && t && t.kind === "calc" ? `<div class="fkeys"><span>MENU</span><span></span><span></span><span></span><span></span><span>OPTN</span></div>` : "");
    return `<div class="scr scr-${fam()} k-${t ? t.kind : ""}">${status()}<div class="body">${t ? t.render() : ""}</div>${fk}</div>`;
  }
  function keyHtml(k, r, c) {
    if (k.gap) return "";
    if (k.pad) return `<div class="pad${fam() === "cw" ? " ok" : ""}" style="grid-column:${c + 1}/span 2;grid-row:${r + 1}/span 2"><button class="pd u" data-act="k:up" aria-label="Up"></button><button class="pd d" data-act="k:down" aria-label="Down"></button><button class="pd l" data-act="k:left" aria-label="Left"></button><button class="pd r" data-act="k:right" aria-label="Right"></button>${fam() === "cw" ? '<button class="pd ok" data-act="k:ok" aria-label="OK">OK</button>' : ""}<i></i></div>`;
    const m = k.main;
    return `<button class="ck ${m.cls || ""}" data-act="${esc(m.act)}" data-d="${m.d != null ? esc(m.d) : ""}" data-r="${r}" data-c="${c}" aria-label="${esc(m.label)}"><span class="kl">${k.shift ? `<span class="ks">${esc(k.shift.label)}</span>` : ""}${k.alpha ? `<span class="ka">${esc(k.alpha.label)}</span>` : ""}</span><span class="km${m.label.length > 5 && !/▫/.test(m.label) ? " long" : ""}">${keyLabel(m.label)}</span></button>`;
  }
  const keyLabel = l => esc(l).replace(/▫⁄▫/, '<span class="kfr"><i></i><i></i></span>').replace(/▫/g, '<i class="kbx"></i>');
  function deviceHtml() {
    const M_ = model();
    let html = `<div class="cx-dev skin-${M_.skin}" data-model="${M_.id}"><div class="cx-head"><span class="cx-name">${esc(M_.name)}</span>${M_.sub ? `<span class="cx-sub">${esc(M_.sub)}</span>` : ""}${M_.family === "casio" || M_.family === "cw" ? '<span class="cx-solar"><i></i><i></i><i></i><i></i></span>' : ""}</div><div class="cx-lcd"><div class="cx-screen">${screenHtml()}</div></div><div class="cx-keys">`;
    // rows in blocks: a block with the round pad, 6-wide rows, 5-wide rows
    const rows = M_.rows; let i = 0;
    while (i < rows.length) {
      const row = rows[i];
      if (row.some(k => k.pad)) {
        const cols = row.filter(k => !k.gap).length + 1;
        const blk = [row, rows[i + 1]];
        html += `<div class="krow pad-blk" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">`;
        blk.forEach((rw, rr) => rw.forEach((k, c) => { if (k.pad) html += keyHtml(k, rr, row.indexOf(k)); else if (!k.gap) html += keyHtml(k, i + rr, c).replace('class="ck', `style="grid-row:${rr + 1}" class="ck`); }));
        html += `</div>`; i += 2; continue;
      }
      const n = row.length;
      html += `<div class="krow w${n}${n === 5 && (rows[i - 1] || []).length !== 6 && M_.family !== "ti" ? "" : ""}" style="grid-template-columns:repeat(${n},minmax(0,1fr))">${row.map((k, c) => keyHtml(k, i, c)).join("")}</div>`;
      i++;
    }
    html += `</div></div>`;
    return html;
  }
  function act(el) {
    const r = el.dataset.r, c = el.dataset.c;
    if (r == null) return { act: el.dataset.act, d: null };
    const k = model().rows[+r][+c];
    const which = S.shift && k.shift ? k.shift : S.alpha && k.alpha ? k.alpha : k.main;
    return { act: which.act, d: which.d };
  }

  // the start
  S.app = "calc"; S.stack.push(calcScreen());

  return {
    S, Ed, E, press, deviceHtml, screenHtml, act, model, fam, changed, listeners, save,
    setModel(id) { if (!Models.M[id]) return; S.model = id; save(); setApp(model().apps.includes(S.app) ? S.app : "calc"); },
    onLast: f => lastListeners.add(f), get last() { return last; },
    valueText, top, home, setApp,
    // put text (a number or expression from the page) into the calculator, as if typed
    typeText(text) { text = String(text); if (/=/.test(text) && /\d/.test(text.split("=").pop())) text = text.split("=").pop(); const c = base(); if (S.stack.length > 1) home(); if (c.kind !== "calc") return; if (c.res) { c.res = null; Ed.clear(c.ed); } for (const it of Ed.fromText(text)) insertItem(c.ed, it); changed(); },
    history: () => S.hist,
  };
})();
