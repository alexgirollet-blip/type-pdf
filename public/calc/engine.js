// calc/engine.js — the maths behind TypePDF's calculators (fx-991EX, fx-991CW, fx-83GTX, fx-CG50, TI-84 Plus CE).
//
// Pure maths, no page: it runs in the browser (window.CalcEngine) and in Node (tests/calc.unit.test.mjs).
//   · parse(src)            the calculator's own syntax (what the key editor writes) → a tree
//   · evaluate(tree, ctx)   → a number, a complex number {re, im}, a matrix {mat}, a vector {vec} or a pair {pair}
//   · exact(x)              fraction / surd (p + q√r)/s / π-multiple recognition, the way a ClassWiz shows answers
//   · decimal(x, setup)     Norm 1 / Norm 2 / Fix / Sci display, 10 significant figures
//   · solvers               simultaneous equations, polynomial roots (with complex ones), SOLVE, ∫, d/dx, Σ
//   · statistics            1-variable and 2-variable (regressions), quartiles the Casio way
//   · distributions         normal PD / CD / inverse, binomial PD / CD, Poisson PD / CD
// Priorities follow the ClassWiz manual: functions and brackets, then postfix (x², x⁻¹, !, %, °), then powers and
// roots, then prefix minus, then omitted ×, then nPr / nCr / ∠, then × ÷, then + −. So −2² = −4 and 1÷2π = 1/(2π).
// The TI-84 treats omitted × like × (left to right), so there 1/2π = π/2: pass { ti: true }.
"use strict";
(function (root) {
  const E = {};
  const PI = Math.PI;

  // ================= complex numbers =================
  const isC = v => v && typeof v === "object" && "re" in v;
  const isM = v => v && typeof v === "object" && "mat" in v;
  const isV = v => v && typeof v === "object" && "vec" in v;
  const C = (re, im) => (Math.abs(im) < 1e-300 || im === 0) ? re + 0 : { re: re + 0, im };
  const re = v => isC(v) ? v.re : v, im = v => isC(v) ? v.im : 0;
  const cadd = (a, b) => C(re(a) + re(b), im(a) + im(b));
  const csub = (a, b) => C(re(a) - re(b), im(a) - im(b));
  const cmul = (a, b) => !isC(a) && !isC(b) ? a * b : C(re(a) * re(b) - im(a) * im(b), re(a) * im(b) + im(a) * re(b));
  function cdiv(a, b) {
    if (!isC(a) && !isC(b)) { if (b === 0) throw err("Math ERROR"); return a / b; }
    const d = re(b) * re(b) + im(b) * im(b); if (d === 0) throw err("Math ERROR");
    return C((re(a) * re(b) + im(a) * im(b)) / d, (im(a) * re(b) - re(a) * im(b)) / d);
  }
  const cabs = v => Math.hypot(re(v), im(v));
  const carg = v => Math.atan2(im(v), re(v));
  const cexp = v => { const r = Math.exp(re(v)); return C(r * Math.cos(im(v)), r * Math.sin(im(v))); };
  const clog = v => C(Math.log(cabs(v)), carg(v));
  function cpow(a, b, ctx) {
    if (!isC(a) && !isC(b)) {
      if (a < 0 && !Number.isInteger(b)) {
        // odd roots of negatives stay real (³√−8 = −2, (−8)^(1/3) = −2), as on a Casio
        const inv = 1 / b, n = Math.round(inv);
        if (Math.abs(inv - n) < 1e-9 && n % 2) return -Math.pow(-a, b);
        const q = rat(b); if (q && q.d % 2 === 1) return (q.n % 2 ? -1 : 1) * Math.pow(-a, b);
        if (ctx && ctx.complex) return cexp(cmul(b, clog(a)));
        throw err("Math ERROR");
      }
      if (a === 0 && b < 0) throw err("Math ERROR");
      return Math.pow(a, b);
    }
    if (!isC(b) && Number.isInteger(b) && Math.abs(b) <= 64) {   // exact-ish integer powers
      let r = 1, x = a, n = Math.abs(b);
      while (n) { if (n & 1) r = cmul(r, x); x = cmul(x, x); n >>= 1; }
      return b < 0 ? cdiv(1, r) : r;
    }
    if (cabs(a) === 0) return 0;
    return cexp(cmul(b, clog(a)));
  }
  function csqrt(v, ctx) {
    if (!isC(v)) { if (v >= 0) return Math.sqrt(v); if (ctx && ctx.complex) return C(0, Math.sqrt(-v)); throw err("Math ERROR"); }
    const r = cabs(v), a = Math.sqrt((r + v.re) / 2), b = Math.sign(v.im || 1) * Math.sqrt((r - v.re) / 2);
    return C(a, b);
  }
  E.complex = { isC, C, re, im, add: cadd, sub: csub, mul: cmul, div: cdiv, abs: cabs, arg: carg, pow: cpow, sqrt: csqrt };

  function err(msg) { const e = new Error(msg); e.calc = true; return e; }
  E.err = err;

  // ================= exact forms =================
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; }
  E.gcd = gcd;
  // the best fraction n/d for x with d ≤ maxD (continued fractions), or null when it isn't one (to ~1e-12)
  function rat(x, maxD = 100000, tol) {
    if (!isFinite(x)) return null;
    if (Number.isInteger(x)) return { n: x, d: 1 };
    const s = Math.sign(x), a0 = Math.abs(x);
    let h1 = 1, h0 = 0, k1 = 0, k0 = 1, y = a0;
    for (let i = 0; i < 40; i++) {
      const a = Math.floor(y), h = a * h1 + h0, k = a * k1 + k0;
      if (k > maxD) break;
      h0 = h1; h1 = h; k0 = k1; k1 = k;
      if (Math.abs(a0 - h / k) <= (tol != null ? tol : 1e-12 * Math.max(1, a0))) return { n: s * h, d: k };
      const f = y - a; if (f < 1e-15) break; y = 1 / f;
    }
    return null;
  }
  E.rat = rat;
  const digits = n => String(Math.abs(n)).length;
  const SQUAREFREE = []; for (let r = 2; r <= 1000; r++) { let ok = true; for (let p = 2; p * p <= r; p++) if (r % (p * p) === 0) { ok = false; break; } if (ok) SQUAREFREE.push(r); }
  // x as a fraction, a surd (p + q√r)/s, or a multiple of π: { kind, … } or null. opts.pi: try π forms
  function exact(x, opts = {}) {
    if (typeof x !== "number" || !isFinite(x)) return null;
    if (Math.abs(x) > 1e10) return null;
    if (Math.abs(x) < 1e-13) return { kind: "int", n: 0 };
    const f = rat(x, 1e6);
    if (f && digits(f.n) + digits(f.d) <= 10) return f.d === 1 ? { kind: "int", n: f.n } : { kind: "frac", n: f.n, d: f.d };
    if (opts.pi) {
      const g = rat(x / PI, 1000);
      if (g && digits(g.n) + digits(g.d) <= 8 && g.n !== 0) return { kind: "pi", n: g.n, d: g.d };
    }
    if (opts.surd === false) return null;
    // q√r / s: x² is a fraction
    const sq = rat(x * x, 100000, 1e-11 * Math.max(1, x * x));
    if (sq && sq.n > 0) {
      // √(n/d) = √(n·d)/d, then take squares out
      let inside = sq.n * sq.d, out = 1;
      if (inside < 1e9) {
        for (let p = 2; p * p <= inside; p++) while (inside % (p * p) === 0) { inside /= p * p; out *= p; }
        if (inside > 1) { const g2 = gcd(out, sq.d); const q = Math.sign(x) * out / g2, s = sq.d / g2; if (digits(q) + digits(inside) + digits(s) <= 10) return { kind: "surd", p: 0, q, r: inside, s }; }
      }
    }
    // (p + q√r)/s: of every form that fits, the simplest (a near miss like (193 − 40√17)/33 must lose to (−3 + √41)/4)
    let best = null, cost = Infinity;
    for (const r of SQUAREFREE) {
      if (r > 200) break;
      const sr = Math.sqrt(r);
      for (let s = 1; s <= 60; s++) {
        const xs = x * s;
        for (let q = 1; q <= 40; q++) for (const sg of [1, -1]) {
          const p = xs - sg * q * sr, pr = Math.round(p);
          if (pr !== 0 && Math.abs(p - pr) < 1e-11 * Math.max(1, Math.abs(pr) + q * sr)) {
            const g = gcd(gcd(pr, q), s), c = (Math.abs(pr) + q + s) / g + r;
            if (c < cost) { cost = c; best = { kind: "surd", p: pr / g, q: sg * q / g, r, s: s / g }; }
          }
        }
      }
    }
    if (best) return best;
    return null;
  }
  E.exact = exact;
  E.exactValue = e => !e ? NaN : e.kind === "int" ? e.n : e.kind === "frac" ? e.n / e.d : e.kind === "pi" ? e.n * PI / e.d : (e.p + e.q * Math.sqrt(e.r)) / e.s;

  // ================= decimal display =================
  // setup.fmt: "norm1" (sci below 0.01 or from 1e10) | "norm2" (below 1e-9) | "fix" | "sci"; setup.digits for fix/sci
  // → { mant: "1.234567891", exp: null | -3 } (the calculator shows ×10 with exp raised)
  function decimal(x, setup = {}, sig = 10) {
    if (!isFinite(x)) return { mant: x > 0 ? "∞" : "−∞", exp: null };
    const fmt = setup.fmt || "norm1", a = Math.abs(x);
    const neg = x < 0 ? "−" : "";
    const sci = (n) => {
      if (a === 0) return { mant: (0).toFixed(Math.max(0, n - 1)), exp: 0 };
      let e = Math.floor(Math.log10(a)), m = a / Math.pow(10, e);
      let t = m.toFixed(Math.max(0, n - 1)); if (+t >= 10) { e++; t = (m / 10).toFixed(Math.max(0, n - 1)); }
      return { mant: neg + t, exp: e };
    };
    if (fmt === "sci") return sci(setup.digits || 10);
    if (fmt === "fix") {
      const t = a.toFixed(setup.digits != null ? setup.digits : 2);
      if (a >= 1e10) return sci(10);
      return { mant: (+t === 0 ? "" : neg) + t, exp: null };
    }
    if (a === 0) return { mant: "0", exp: null };
    const lo = fmt === "norm2" ? 1e-9 : 0.01;
    // round to sig figures first: 9.9999999999 → 10
    let r = Number(a.toPrecision(sig));
    if (r < lo || r >= Math.pow(10, sig)) {
      const s = sci(sig); s.mant = s.mant.replace(/\.?0+$/, ""); return s;
    }
    let t = r.toPrecision(sig); if (/e/.test(t)) t = r.toFixed(Math.max(0, sig - 1 - Math.floor(Math.log10(r))));
    if (t.includes(".")) t = t.replace(/0+$/, "").replace(/\.$/, "");
    return { mant: neg + t, exp: null };
  }
  E.decimal = decimal;
  // engineering notation (ENG): exponent a multiple of 3; shift moves it by ±3
  function eng(x, shift = 0) {
    if (x === 0) return { mant: "0", exp: 0 };
    let e = Math.floor(Math.log10(Math.abs(x)) / 3) * 3 + shift * 3;
    const m = x / Math.pow(10, e);
    return { mant: String(Number(m.toPrecision(10))).replace(/^-/, "−"), exp: e };
  }
  E.eng = eng;
  // a plain-text version of any value (history, pasting into an answer box)
  E.text = function text(v, setup = {}, exactOn = true) {
    const d = x => { const s = decimal(x, setup); return s.mant + (s.exp != null ? "×10^" + s.exp : ""); };
    const num = x => {
      if (exactOn) { const e = exact(x, { pi: setup.pi }); if (e) return exactText(e); }
      return d(x);
    };
    if (isM(v)) return "[" + v.mat.map(r => "[" + r.map(num).join(", ") + "]").join(", ") + "]";
    if (isV(v)) return "[" + v.vec.map(num).join(", ") + "]";
    if (v && v.pair) return v.pair.map(([k, x]) => `${k}=${num(x)}`).join(", ");
    if (isC(v)) { const a = v.re, b = v.im; const bs = Math.abs(b) === 1 ? "" : num(Math.abs(b)); return (Math.abs(a) > 1e-13 ? num(a) + (b < 0 ? " − " : " + ") : b < 0 ? "−" : "") + bs + "i"; }
    if (typeof v === "boolean") return v ? "true" : "false";
    return num(v);
  };
  function exactText(e) {
    if (e.kind === "int") return String(e.n).replace(/^-/, "−");
    if (e.kind === "frac") return (e.n < 0 ? "−" : "") + Math.abs(e.n) + "/" + e.d;
    if (e.kind === "pi") { const n = Math.abs(e.n); return (e.n < 0 ? "−" : "") + (n === 1 ? "" : n) + "π" + (e.d === 1 ? "" : "/" + e.d); }
    const qs = (Math.abs(e.q) === 1 ? "" : Math.abs(e.q)) + "√" + e.r;
    let t = e.p ? `${e.p} ${e.q < 0 ? "−" : "+"} ${qs}` : (e.q < 0 ? "−" : "") + qs;
    t = t.replace(/^-/, "−");
    return e.s === 1 ? t : (e.p ? `(${t})/${e.s}` : `${t}/${e.s}`);
  }
  E.exactText = exactText;

  // ================= tokens and parsing =================
  // The editor writes plain text in this syntax. Names are matched longest first.
  const FUNCS = {
    // name: arity (args separated by commas); -1 = any
    sin: 1, cos: 1, tan: 1, asin: 1, acos: 1, atan: 1, sinh: 1, cosh: 1, tanh: 1, asinh: 1, acosh: 1, atanh: 1,
    ln: 1, log: 1, logb: 2, sqrt: 1, cbrt: 1, root: 2, abs: 1, exp: 1, tenp: 1,
    Pol: 2, Rec: 2, Rnd: 1, RanInt: 2, GCD: 2, LCM: 2, Int: 1, Intg: 1, frac: 2, mixed: 3,
    integ: 3, deriv: 2, sigma: 3, prod: 3, arg: 1, conj: 1, Re: 1, Im: 1,
    det: 1, trn: 1, Identity: 1, dot: 2, cross: 2, angle: 2, unitV: 1, ref: 1, rref: 1,
    normpdf: 3, normcdf: 4, invnorm: 3, binompdf: 3, binomcdf: 3, poissonpdf: 2, poissoncdf: 2,
    nDeriv: 3, fnInt: 4, min: -1, max: -1, round: 2, iPart: 1, fPart: 1, nPr: 2, nCr: 2,
  };
  const CONSTS = ["PreAns", "Ans", "MatAns", "VctAns", "MatA", "MatB", "MatC", "MatD", "VctA", "VctB", "VctC", "VctD", "Ran#", "rand", "π", "e", "i"];
  const STATV = ["xbar", "ybar", "sigx", "sigy", "sx", "sy", "sumx2", "sumy2", "sumxy", "sumx", "sumy", "nstat", "minX", "maxX", "minY", "maxY", "Q1", "Q3", "Med", "rega", "regb", "regc", "regr"];
  const VARS = ["A", "B", "C", "D", "E", "F", "x", "y", "z", "M", "X", "Y", "θ", "T", "n"];
  const NAMES = [...Object.keys(FUNCS), ...CONSTS, ...STATV].sort((a, b) => b.length - a.length);
  const OPS = ["+", "−", "-", "×", "*", "÷", "/", "^", "(", ")", ",", "²", "³", "⁻¹", "!", "%", "°", "ʳ", "ᵍ", "ᴇ", "Ⓟ", "Ⓒ", "∠", "=", "<", ">", "≤", "≥", "≠", ":", "→", "x̂", "ŷ", "▶"];
  function tokenize(s) {
    const out = []; let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      const m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)/);
      if (m) { out.push({ t: "num", v: m[1] }); i += m[1].length; continue; }
      let hit = null;
      // a function name only counts when a bracket follows ("integ(" is a function, "i" on its own is i)
      for (const n of NAMES) if (s.startsWith(n, i) && (FUNCS[n] == null || s[i + n.length] === "(")) { hit = n; break; }
      if (hit) { out.push({ t: FUNCS[hit] != null ? "fn" : "name", v: hit }); i += hit.length; if (FUNCS[hit] != null) i++; continue; }
      if (s.startsWith("⁻¹", i)) { out.push({ t: "op", v: "⁻¹" }); i += 2; continue; }
      if (s.startsWith("x̂", i) || s.startsWith("ŷ", i)) { const v = s.slice(i, i + 2); out.push({ t: "op", v }); i += v.length; continue; }
      if (OPS.includes(c)) { out.push({ t: "op", v: c === "-" ? "−" : c === "*" ? "×" : c === "/" ? "÷" : c }); i++; continue; }
      if (VARS.includes(c)) { out.push({ t: "var", v: c }); i++; continue; }
      throw err("Syntax ERROR");
    }
    return out;
  }
  E.tokenize = tokenize;
  function parse(src, opts = {}) {
    const T = tokenize(src); let k = 0; const casio = opts.ti ? false : true;
    const peek = () => T[k], take = () => T[k++];
    const isOp = (t, v) => t && t.t === "op" && t.v === v;
    const startsPrimary = t => t && (t.t === "num" || t.t === "name" || t.t === "var" || t.t === "fn" || isOp(t, "("));
    function args() {
      const a = [];
      if (isOp(peek(), ")")) { take(); return a; }
      for (;;) {
        a.push(relation());
        if (isOp(peek(), ",")) { take(); continue; }
        if (isOp(peek(), ")")) take();   // a missing ) at the end is fine, as on a Casio
        else if (peek()) throw err("Syntax ERROR");
        return a;
      }
    }
    function primary() {
      const t = take(); if (!t) throw err("Syntax ERROR");
      if (t.t === "num") return { k: "num", v: parseFloat(t.v), s: t.v };
      if (t.t === "var") return { k: "var", n: t.v };
      if (t.t === "name") return { k: "name", n: t.v };
      if (t.t === "fn") { const a = args(); return { k: "call", f: t.v, a }; }
      if (isOp(t, "(")) { const e = relation(); if (isOp(peek(), ")")) take(); else if (peek()) throw err("Syntax ERROR"); return { k: "paren", a: e }; }
      if (isOp(t, "−")) return { k: "neg", a: power() };
      if (isOp(t, "+")) return power();
      throw err("Syntax ERROR");
    }
    function postfix() {
      let v = primary();
      for (;;) {
        const t = peek();
        if (t && t.t === "op" && ["²", "³", "⁻¹", "!", "%", "°", "ʳ", "ᵍ", "x̂", "ŷ"].includes(t.v)) { take(); v = { k: "post", op: t.v, a: v }; continue; }
        if (isOp(t, "ᴇ")) { take(); let s = 1; if (isOp(peek(), "−")) { take(); s = -1; } else if (isOp(peek(), "+")) take(); const e = primary(); v = { k: "sci", a: v, e, s }; continue; }
        return v;
      }
    }
    function power() {
      const b = postfix();
      if (isOp(peek(), "^")) { take(); const e = unaryPow(); return { k: "pow", a: b, b: e }; }
      return b;
    }
    function unaryPow() { if (isOp(peek(), "−")) { take(); return { k: "neg", a: unaryPow() }; } return power(); }
    function unary() { if (isOp(peek(), "−")) { take(); return { k: "neg", a: unary() }; } if (isOp(peek(), "+")) { take(); return unary(); } return power(); }
    // Casio (ClassWiz manual): − sign (5) > omitted × (7) > nPr nCr ∠ (8) > × ÷ (10). TI: omitted × is plain ×
    function implicit() {
      let v = unary();
      if (!casio) return v;
      while (startsPrimary(peek())) v = { k: "bin", op: "×", a: v, b: unary(), implicit: true };
      return v;
    }
    function perm() {
      let v = implicit();
      for (;;) {
        const t = peek();
        if (isOp(t, "Ⓟ") || isOp(t, "Ⓒ") || isOp(t, "∠")) { take(); v = { k: "bin", op: t.v, a: v, b: implicit() }; continue; }
        return v;
      }
    }
    function term() {
      let v = perm();
      for (;;) {
        const t = peek();
        if (isOp(t, "×") || isOp(t, "÷")) { take(); v = { k: "bin", op: t.v, a: v, b: perm() }; continue; }
        if (!casio && startsPrimary(t)) { v = { k: "bin", op: "×", a: v, b: perm(), implicit: true }; continue; }
        return v;
      }
    }
    function expr() {
      let v = term();
      for (;;) { const t = peek(); if (isOp(t, "+") || isOp(t, "−")) { take(); v = { k: "bin", op: t.v, a: v, b: term() }; continue; } return v; }
    }
    function relation() {
      const a = expr(); const t = peek();
      if (t && t.t === "op" && ["=", "<", ">", "≤", "≥", "≠"].includes(t.v)) { take(); return { k: "rel", op: t.v, a, b: expr() }; }
      return a;
    }
    const tree = relation();
    if (k < T.length) throw err("Syntax ERROR");
    return tree;
  }
  E.parse = parse;

  // ================= evaluation =================
  // ctx: { angle: "deg"|"rad"|"grad", vars: {A:…}, ans, preAns, complex: bool, stat: {…}, mats: {…}, vcts: {…},
  //        flags (filled in: pi — a π form is worth showing) }
  const toRad = (x, ctx) => ctx.angle === "rad" ? x : ctx.angle === "grad" ? x * PI / 200 : x * PI / 180;
  const fromRad = (x, ctx) => ctx.angle === "rad" ? x : ctx.angle === "grad" ? x * 200 / PI : x * 180 / PI;
  const snap = x => { if (typeof x !== "number") return x; const r = Math.round(x); return Math.abs(x - r) < 1e-12 * Math.max(1, Math.abs(x)) ? r : x; };
  const realOnly = (v, ctx) => { if (isC(v)) { if (Math.abs(v.im) < 1e-12 * Math.max(1, Math.abs(v.re))) return v.re; throw err("Math ERROR"); } if (isM(v) || isV(v)) throw err("Math ERROR"); return v; };
  function fact(n) {
    if (n < 0 || !Number.isInteger(n) || n > 69) throw err("Math ERROR");
    let f = 1; for (let i = 2; i <= n; i++) f *= i; return f;
  }
  function nPr(n, r) { if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0 || n < 0 || r > n) throw err("Math ERROR"); let p = 1; for (let i = 0; i < r; i++) p *= n - i; return p; }
  function nCr(n, r) { if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0 || n < 0 || r > n) throw err("Math ERROR"); r = Math.min(r, n - r); let c = 1; for (let i = 1; i <= r; i++) c = c * (n - r + i) / i; return Math.round(c); }
  E.nCr = nCr; E.nPr = nPr;
  function trig(f, v, ctx) {
    v = realOnly(v, ctx); const x = toRad(v, ctx);
    // exact zeros at the multiples of 90° the calculator shows as 0 (sin 180 = 0, cos 90 = 0)
    const q = ctx.angle === "deg" ? v / 90 : ctx.angle === "grad" ? v / 100 : null;
    if (q != null && Number.isInteger(q)) {
      const m = ((q % 4) + 4) % 4;
      if (f === "sin") return [0, 1, 0, -1][m];
      if (f === "cos") return [1, 0, -1, 0][m];
      if (f === "tan") { if (m % 2) throw err("Math ERROR"); return 0; }
    }
    return f === "sin" ? Math.sin(x) : f === "cos" ? Math.cos(x) : Math.tan(x);
  }
  function lookup(n, ctx) {
    if (n === "π") { ctx.flags.pi = true; return PI; }
    if (n === "e") return Math.E;
    if (n === "i") { if (!ctx.complex) ctx.flags.usedI = true; return C(0, 1); }
    if (n === "Ans") { if (ctx.ans == null) return 0; return ctx.ans; }
    if (n === "PreAns") return ctx.preAns == null ? 0 : ctx.preAns;
    if (n === "Ran#" || n === "rand") return Math.round(Math.random() * 1000) / 1000;
    if (/^Mat[A-D]$|^MatAns$/.test(n)) { const m = (ctx.mats || {})[n.slice(3)]; if (!m) throw err("Variable ERROR"); return { mat: m.map(r => r.slice()) }; }
    if (/^Vct[A-D]$|^VctAns$/.test(n)) { const m = (ctx.vcts || {})[n.slice(3)]; if (!m) throw err("Variable ERROR"); return { vec: m.slice() }; }
    if (STATV.includes(n)) { const s = ctx.stat; if (!s || s[n] == null) throw err("Math ERROR"); return s[n]; }
    throw err("Syntax ERROR");
  }
  function ev(t, ctx) {
    switch (t.k) {
      case "num": return t.v;
      case "paren": return ev(t.a, ctx);
      case "var": { const v = (ctx.vars || {})[t.n]; return v == null ? 0 : v; }
      case "name": return lookup(t.n, ctx);
      case "neg": { const v = ev(t.a, ctx); if (isM(v)) return { mat: v.mat.map(r => r.map(x => -x)) }; if (isV(v)) return { vec: v.vec.map(x => -x) }; return isC(v) ? C(-v.re, -v.im) : -v; }
      case "sci": { const e = realOnly(ev(t.e, ctx), ctx) * t.s; return cmul(ev(t.a, ctx), Math.pow(10, e)); }
      case "pow": {
        const a = ev(t.a, ctx), b = ev(t.b, ctx);
        if (isM(a)) { const n = realOnly(b, ctx); return { mat: matPow(a.mat, n) }; }
        const r = cpow(a, b, ctx); return typeof r === "number" ? snap(r) : r;
      }
      case "post": {
        if (t.op === "x̂" || t.op === "ŷ") return estimate(t.op, realOnly(ev(t.a, ctx), ctx), ctx);
        const a = ev(t.a, ctx);
        if (t.op === "²") return isM(a) ? { mat: matMul(a.mat, a.mat) } : cmul(a, a);
        if (t.op === "³") return isM(a) ? { mat: matMul(matMul(a.mat, a.mat), a.mat) } : cmul(a, cmul(a, a));
        if (t.op === "⁻¹") return isM(a) ? { mat: matInv(a.mat) } : cdiv(1, a);
        if (t.op === "!") return fact(realOnly(a, ctx));
        if (t.op === "%") return cdiv(a, 100);
        if (t.op === "°") { const x = realOnly(a, ctx); return ctx.angle === "deg" ? x : ctx.angle === "rad" ? x * PI / 180 : x * 200 / 180; }
        if (t.op === "ʳ") { const x = realOnly(a, ctx); return ctx.angle === "rad" ? x : ctx.angle === "deg" ? x * 180 / PI : x * 200 / PI; }
        if (t.op === "ᵍ") { const x = realOnly(a, ctx); return ctx.angle === "grad" ? x : ctx.angle === "deg" ? x * 0.9 : x * PI / 200; }
        throw err("Syntax ERROR");
      }
      case "bin": {
        const a = ev(t.a, ctx), b = ev(t.b, ctx);
        switch (t.op) {
          case "+": return add(a, b);
          case "−": return sub(a, b);
          case "×": return mul(a, b);
          case "÷": if (isM(a) || isV(a)) return mul(a, cdiv(1, realOnly(b, ctx))); return cdiv(a, b);
          case "Ⓟ": return nPr(realOnly(a, ctx), realOnly(b, ctx));
          case "Ⓒ": return nCr(realOnly(a, ctx), realOnly(b, ctx));
          case "∠": { const r = realOnly(a, ctx), th = toRad(realOnly(b, ctx), ctx); return C(r * Math.cos(th), r * Math.sin(th)); }
        }
        throw err("Syntax ERROR");
      }
      case "rel": {
        const a = ev(t.a, ctx), b = ev(t.b, ctx), x = realOnly(a, ctx), y = realOnly(b, ctx);
        return { "=": Math.abs(x - y) < 1e-12, "<": x < y, ">": x > y, "≤": x <= y, "≥": x >= y, "≠": Math.abs(x - y) >= 1e-12 }[t.op];
      }
      case "call": return call(t, ctx);
    }
    throw err("Syntax ERROR");
  }
  function add(a, b) {
    if (isM(a) && isM(b)) { if (a.mat.length !== b.mat.length || a.mat[0].length !== b.mat[0].length) throw err("Dimension ERROR"); return { mat: a.mat.map((r, i) => r.map((x, j) => x + b.mat[i][j])) }; }
    if (isV(a) && isV(b)) { if (a.vec.length !== b.vec.length) throw err("Dimension ERROR"); return { vec: a.vec.map((x, i) => x + b.vec[i]) }; }
    if (isM(a) || isM(b) || isV(a) || isV(b)) throw err("Math ERROR");
    return cadd(a, b);
  }
  function sub(a, b) { return add(a, isM(b) ? { mat: b.mat.map(r => r.map(x => -x)) } : isV(b) ? { vec: b.vec.map(x => -x) } : isC(b) ? C(-b.re, -b.im) : -b); }
  function mul(a, b) {
    if (isM(a) && isM(b)) return { mat: matMul(a.mat, b.mat) };
    if (isM(a) && isV(b)) { const r = matMul(a.mat, b.vec.map(x => [x])); return { vec: r.map(x => x[0]) }; }
    if (isV(a) && isV(b)) { if (a.vec.length !== b.vec.length) throw err("Dimension ERROR"); return a.vec.reduce((s, x, i) => s + x * b.vec[i], 0); }  // a·b on a TI-style ×? Casio needs Dot; × of vectors on Casio = cross. Kept as dot.
    if (isM(a)) return { mat: a.mat.map(r => r.map(x => x * re(b))) };
    if (isM(b)) return { mat: b.mat.map(r => r.map(x => x * re(a))) };
    if (isV(a)) return { vec: a.vec.map(x => x * re(b)) };
    if (isV(b)) return { vec: b.vec.map(x => x * re(a)) };
    return cmul(a, b);
  }
  function call(t, ctx) {
    const f = t.f, A = t.a;
    const arity = FUNCS[f];
    if (arity > 0 && A.length < arity && !["root", "logb", "round", "invnorm", "normpdf", "normcdf", "integ", "deriv", "nDeriv", "fnInt"].includes(f)) throw err("Syntax ERROR");
    const n = i => realOnly(ev(A[i], ctx), ctx);
    const v = i => ev(A[i], ctx);
    switch (f) {
      case "sin": case "cos": case "tan": return snap15(trig(f, v(0), ctx));
      case "asin": case "acos": { const x = n(0); if (x < -1 || x > 1) throw err("Math ERROR"); if (ctx.angle === "rad") ctx.flags.pi = true; return snap(fromRad(f === "asin" ? Math.asin(x) : Math.acos(x), ctx)); }
      case "atan": { if (ctx.angle === "rad") ctx.flags.pi = true; return snap(fromRad(Math.atan(n(0)), ctx)); }
      case "sinh": return Math.sinh(n(0)); case "cosh": return Math.cosh(n(0)); case "tanh": return Math.tanh(n(0));
      case "asinh": return Math.asinh(n(0)); case "acosh": { const x = n(0); if (x < 1) throw err("Math ERROR"); return Math.acosh(x); } case "atanh": { const x = n(0); if (Math.abs(x) >= 1) throw err("Math ERROR"); return Math.atanh(x); }
      case "ln": { const x = v(0); if (isC(x) || (x < 0 && ctx.complex)) return clog(x); if (x <= 0) throw err("Math ERROR"); return snap(Math.log(x)); }
      case "log": { const x = n(0); if (x <= 0) throw err("Math ERROR"); return snap(Math.log10(x)); }
      case "logb": {
        if (A.length === 1) { const x = n(0); if (x <= 0) throw err("Math ERROR"); return snap(Math.log10(x)); }
        const b = n(0), x = n(1); if (b <= 0 || b === 1 || x <= 0) throw err("Math ERROR");
        return snap(Math.log(x) / Math.log(b));
      }
      case "exp": return cexp(v(0));
      case "tenp": return cpow(10, v(0), ctx);
      case "sqrt": return csqrt(v(0), ctx);
      case "cbrt": return Math.cbrt(n(0));
      case "root": { if (A.length === 1) return csqrt(v(0), ctx); const k = n(0), x = n(1); if (k === 0) throw err("Math ERROR"); if (x < 0) { if (Number.isInteger(k) && k % 2) return -Math.pow(-x, 1 / k); throw err("Math ERROR"); } return snap(Math.pow(x, 1 / k)); }
      case "abs": { const x = v(0); if (isV(x)) return Math.hypot(...x.vec); return isC(x) ? cabs(x) : Math.abs(x); }
      case "frac": { const a = v(0), b = v(1); return cdiv(a, b); }
      case "mixed": { const w = n(0), a = n(1), b = n(2); if (b === 0) throw err("Math ERROR"); return w < 0 ? w - a / b : w + a / b; }
      case "Pol": { const x = n(0), y = n(1); return { pair: [["r", Math.hypot(x, y)], ["θ", fromRad(Math.atan2(y, x), ctx)]] }; }
      case "Rec": { const r = n(0), th = toRad(n(1), ctx); return { pair: [["x", snap15(r * Math.cos(th))], ["y", snap15(r * Math.sin(th))]] }; }
      case "Rnd": { const x = n(0); const s = decimal(x, ctx.setup || {}); return parseFloat(s.mant.replace("−", "-")) * (s.exp != null ? Math.pow(10, s.exp) : 1); }
      case "RanInt": { const a = Math.ceil(n(0)), b = Math.floor(n(1)); if (b < a) throw err("Math ERROR"); return a + Math.floor(Math.random() * (b - a + 1)); }
      case "GCD": { const a = n(0), b = n(1); if (!Number.isInteger(a) || !Number.isInteger(b)) throw err("Math ERROR"); return gcd(a, b); }
      case "LCM": { const a = n(0), b = n(1); if (!Number.isInteger(a) || !Number.isInteger(b)) throw err("Math ERROR"); return a && b ? Math.abs(a * b) / gcd(a, b) : 0; }
      case "Int": case "iPart": return Math.trunc(n(0));
      case "Intg": return Math.floor(n(0));
      case "fPart": { const x = n(0); return x - Math.trunc(x); }
      case "round": { const x = n(0), d = A.length > 1 ? n(1) : 9; return Number(x.toFixed(d)); }
      case "min": return Math.min(...A.map((_, i) => n(i)));
      case "max": return Math.max(...A.map((_, i) => n(i)));
      case "nPr": return nPr(n(0), n(1));
      case "nCr": return nCr(n(0), n(1));
      case "arg": { const z = v(0); if (ctx.angle === "rad") ctx.flags.pi = true; return snap(fromRad(carg(z), ctx)); }
      case "conj": { const z = v(0); return C(re(z), -im(z)); }
      case "Re": return re(v(0));
      case "Im": return im(v(0));
      case "integ": case "fnInt": {
        // integ(f, a, b) — f in x (Casio);  fnInt(f, X, a, b) — TI
        const ti = f === "fnInt", body = A[0], name = ti ? (A[1].n || "X") : "x";
        const a = ti ? n(2) : n(1), b = ti ? n(3) : n(2);
        return snap(integrate(x => realOnly(withVar(ctx, name, x, () => ev(body, ctx)), ctx), a, b));
      }
      case "deriv": case "nDeriv": {
        const ti = f === "nDeriv", body = A[0], name = ti ? (A[1].n || "X") : "x", at = ti ? n(2) : n(1);
        return snap(derivative(x => realOnly(withVar(ctx, name, x, () => ev(body, ctx)), ctx), at));
      }
      case "sigma": case "prod": {
        const a = n(1), b = n(2); if (!Number.isInteger(a) || !Number.isInteger(b) || b < a || b - a > 1e6) throw err("Math ERROR");
        let s = f === "sigma" ? 0 : 1;
        for (let k = a; k <= b; k++) { const y = withVar(ctx, "x", k, () => ev(A[0], ctx)); s = f === "sigma" ? cadd(s, y) : cmul(s, y); }
        return s;
      }
      case "det": { const m = v(0); if (!isM(m)) throw err("Math ERROR"); return snap(det(m.mat)); }
      case "trn": { const m = v(0); if (!isM(m)) throw err("Math ERROR"); return { mat: m.mat[0].map((_, j) => m.mat.map(r => r[j])) }; }
      case "Identity": { const k = n(0); if (k < 1 || k > 4) throw err("Math ERROR"); return { mat: Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => +(i === j))) }; }
      case "ref": case "rref": { const m = v(0); if (!isM(m)) throw err("Math ERROR"); return { mat: rowReduce(m.mat, f === "rref") }; }
      case "dot": { const a = v(0), b = v(1); if (!isV(a) || !isV(b) || a.vec.length !== b.vec.length) throw err("Dimension ERROR"); return snap(a.vec.reduce((s, x, i) => s + x * b.vec[i], 0)); }
      case "cross": { const a = v(0).vec, b = v(1).vec; if (!a || !b || a.length !== 3 || b.length !== 3) throw err("Dimension ERROR"); return { vec: [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }; }
      case "angle": { const a = v(0).vec, b = v(1).vec; if (!a || !b || a.length !== b.length) throw err("Dimension ERROR"); const d = a.reduce((s, x, i) => s + x * b[i], 0) / (Math.hypot(...a) * Math.hypot(...b)); if (ctx.angle === "rad") ctx.flags.pi = true; return snap(fromRad(Math.acos(Math.max(-1, Math.min(1, d))), ctx)); }
      case "unitV": { const a = v(0).vec; if (!a) throw err("Math ERROR"); const l = Math.hypot(...a); if (!l) throw err("Math ERROR"); return { vec: a.map(x => x / l) }; }
      case "normpdf": { const x = n(0), s = A.length > 1 ? n(1) : 1, m = A.length > 2 ? n(2) : 0; return normPdf(x, s, m); }
      case "normcdf": { const lo = n(0), hi = n(1), s = A.length > 2 ? n(2) : 1, m = A.length > 3 ? n(3) : 0; return normCdf(lo, hi, s, m); }
      case "invnorm": { const p = n(0), s = A.length > 1 ? n(1) : 1, m = A.length > 2 ? n(2) : 0; return invNorm(p, s, m); }
      case "binompdf": return binomPdf(n(0), n(1), n(2));
      case "binomcdf": return binomCdf(n(0), n(1), n(2));
      case "poissonpdf": return poissonPdf(n(0), n(1));
      case "poissoncdf": return poissonCdf(n(0), n(1));
    }
    throw err("Syntax ERROR");
  }
  // trig results: 0, ±½, ±1 come out exact (sin 30 = 0.5, not 0.49999999999999994)
  const snap15 = x => { if (typeof x !== "number") return x; if (Math.abs(x) < 1e-15) return 0; const h = Math.round(x * 2) / 2; return Math.abs(x - h) < 4e-16 * Math.max(1, Math.abs(x)) ? h : snap(x); };
  function withVar(ctx, name, x, fn) {
    const vars = ctx.vars || (ctx.vars = {}), old = vars[name];
    vars[name] = x; try { return fn(); } finally { if (old === undefined) delete vars[name]; else vars[name] = old; }
  }
  // the value of an expression (text in the calculator's syntax); flags tell the display what forms suit it
  E.run = function run(src, ctx = {}) {
    ctx.flags = {}; ctx.vars = ctx.vars || {};
    const tree = parse(src, { ti: ctx.ti });
    const v = ev(tree, ctx);
    if (typeof v === "number" && !isFinite(v)) throw err("Math ERROR");
    if (typeof v === "number" && Math.abs(v) >= 1e100) throw err("Math ERROR");
    return v;
  };
  E.evalTree = (tree, ctx) => { ctx.flags = ctx.flags || {}; return ev(tree, ctx); };
  // a function of one variable from an expression: f(x) for tables, graphs and SOLVE
  E.fn = function (src, ctx = {}, name = "x") {
    const tree = parse(src, { ti: ctx.ti }); ctx.flags = {}; ctx.vars = { ...(ctx.vars || {}) };
    return x => { ctx.vars[name] = x; const r = ev(tree, ctx); return typeof r === "number" ? r : isC(r) && Math.abs(r.im) < 1e-12 ? r.re : NaN; };
  };

  // ================= calculus =================
  // adaptive Gauss–Kronrod (7–15)
  const GK_X = [0.991455371120813, 0.949107912342759, 0.864864423359769, 0.741531185599394, 0.586087235467691, 0.405845151377397, 0.207784955007898, 0];
  const GK_W = [0.022935322010529, 0.063092092629979, 0.104790010322250, 0.140653259715525, 0.169004726639267, 0.190350578064785, 0.204432940075298, 0.209482141084728];
  const G_W = [0.129484966168870, 0.279705391489277, 0.381830050505119, 0.417959183673469];
  function gk(f, a, b) {
    const c = (a + b) / 2, h = (b - a) / 2; let k = GK_W[7] * f(c), g = G_W[3] * f(c);
    for (let i = 0; i < 7; i++) {
      const dx = h * GK_X[i], y1 = f(c - dx), y2 = f(c + dx);
      k += GK_W[i] * (y1 + y2);
      if (i % 2 === 1) g += G_W[(i - 1) / 2] * (y1 + y2);
    }
    return [k * h, Math.abs((k - g) * h)];
  }
  function integrate(f, a, b, tol = 1e-11) {
    if (a === b) return 0;
    if (!isFinite(a) || !isFinite(b)) throw err("Math ERROR");
    let total = 0, n = 0;
    const stack = [[a, b, tol]];
    while (stack.length) {
      const [x0, x1, t] = stack.pop();
      const [v, e] = gk(f, x0, x1);
      if (!isFinite(v)) throw err("Math ERROR");
      if (e <= Math.max(t, 1e-14 * Math.abs(v)) || ++n > 4000 || Math.abs(x1 - x0) < 1e-12) total += v;
      else { const m = (x0 + x1) / 2; stack.push([x0, m, t / 2], [m, x1, t / 2]); }
    }
    return total;
  }
  E.integrate = integrate;
  function derivative(f, x) {
    // Richardson extrapolation on central differences
    let h = Math.max(1e-3, Math.abs(x) * 1e-3);
    const D = [];
    for (let i = 0; i < 6; i++) {
      D[i] = [(f(x + h) - f(x - h)) / (2 * h)];
      for (let j = 1; j <= i; j++) D[i][j] = D[i][j - 1] + (D[i][j - 1] - D[i - 1][j - 1]) / (Math.pow(4, j) - 1);
      h /= 2;
    }
    const r = D[5][5]; if (!isFinite(r)) throw err("Math ERROR"); return r;
  }
  E.derivative = derivative;
  // SOLVE: a root of f near x0 (Newton, then a widening scan and bisection). → { x, lr } (L−R at the root)
  function solve(f, x0 = 0) {
    const ok = x => { try { const y = f(x); return isFinite(y) ? y : NaN; } catch (e) { return NaN; } };
    let x = x0;
    for (let i = 0; i < 100; i++) {
      const y = ok(x); if (!isFinite(y)) break;
      if (Math.abs(y) < 1e-15) return { x: snap(x), lr: y };
      const h = Math.max(1e-7, Math.abs(x) * 1e-7), d = (ok(x + h) - ok(x - h)) / (2 * h);
      if (!isFinite(d) || d === 0) break;
      const nx = x - y / d;
      if (Math.abs(nx - x) < 1e-13 * Math.max(1, Math.abs(x))) { const r = nx; return { x: snap(r), lr: ok(r) }; }
      x = nx;
    }
    // scan outward from x0 for a sign change
    const y0 = ok(x0);
    for (let span = 0.5; span < 1e7; span *= 1.6) for (const dir of [1, -1]) {
      const a = x0 + dir * span / 1.6, b = x0 + dir * span, ya = ok(a), yb = ok(b);
      if (isFinite(ya) && isFinite(yb) && ya * yb <= 0) {
        let lo = a, hi = b, ylo = ya;
        for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2, ym = ok(m); if (!isFinite(ym)) break; if (ylo * ym <= 0) hi = m; else { lo = m; ylo = ym; } }
        const r = (lo + hi) / 2; if (Math.abs(ok(r)) < 1e-6 * Math.max(1, Math.abs(y0))) return { x: snap(r), lr: ok(r) };
      }
    }
    throw err("Can't Solve");
  }
  E.solve = solve;
  // SOLVE on an expression: "x²=4" solves L − R = 0; anything without "=" solves expr = 0
  E.solveExpr = function (src, ctx = {}, name = "x", x0 = 0) {
    const tree = parse(src, { ti: ctx.ti }); ctx.flags = {}; ctx.vars = { ...(ctx.vars || {}) };
    const body = tree.k === "rel" && tree.op === "=" ? { k: "bin", op: "−", a: tree.a, b: tree.b } : tree;
    const f = x => { ctx.vars[name] = x; return realOnly(ev(body, ctx), ctx); };
    return solve(f, x0);
  };

  // ================= linear algebra =================
  function matMul(A, B) {
    if (A[0].length !== B.length) throw err("Dimension ERROR");
    return A.map(r => B[0].map((_, j) => snap(r.reduce((s, x, k) => s + x * B[k][j], 0))));
  }
  function det(A) {
    const n = A.length; if (A.some(r => r.length !== n)) throw err("Dimension ERROR");
    const M = A.map(r => r.slice()); let d = 1;
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-14) return 0;
      if (p !== c) { [M[p], M[c]] = [M[c], M[p]]; d = -d; }
      d *= M[c][c];
      for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k < n; k++) M[r][k] -= f * M[c][k]; }
    }
    return d;
  }
  function matInv(A) {
    const n = A.length; if (A.some(r => r.length !== n)) throw err("Dimension ERROR");
    const M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => +(i === j))]);
    const R = rowReduce(M, true);
    for (let i = 0; i < n; i++) if (Math.abs(R[i][i] - 1) > 1e-9) throw err("Math ERROR");
    return R.map(r => r.slice(n).map(snap));
  }
  function matPow(A, n) {
    if (!Number.isInteger(n)) throw err("Math ERROR");
    if (n < 0) return matPow(matInv(A), -n);
    let R = A.map((r, i) => r.map((_, j) => +(i === j))), X = A;
    while (n) { if (n & 1) R = matMul(R, X); X = matMul(X, X); n >>= 1; }
    return R;
  }
  function rowReduce(A, reduced) {
    const M = A.map(r => r.slice()), rows = M.length, cols = M[0].length; let lead = 0;
    for (let r = 0; r < rows && lead < cols; r++, lead++) {
      let p = r; for (let i = r + 1; i < rows; i++) if (Math.abs(M[i][lead]) > Math.abs(M[p][lead])) p = i;
      if (Math.abs(M[p][lead]) < 1e-12) { r--; continue; }
      [M[p], M[r]] = [M[r], M[p]];
      const lv = M[r][lead]; M[r] = M[r].map(x => x / lv);
      for (let i = reduced ? 0 : r + 1; i < rows; i++) if (i !== r) { const f = M[i][lead]; M[i] = M[i].map((x, j) => x - f * M[r][j]); }
    }
    return M.map(r => r.map(x => Math.abs(x) < 1e-12 ? 0 : snap(x)));
  }
  E.det = det; E.matInv = matInv; E.matMul = matMul; E.rowReduce = rowReduce;
  // simultaneous equations: rows [a1 … an | c] → { x: [...] } or { none: true } or { infinite: true }
  E.simul = function (rows) {
    const n = rows.length, R = rowReduce(rows, true);
    for (let i = 0; i < n; i++) {
      const lead = R[i].slice(0, n).findIndex(x => Math.abs(x) > 1e-10);
      if (lead < 0) { if (Math.abs(R[i][n]) > 1e-10) return { none: true }; return { infinite: true }; }
    }
    return { x: R.map(r => snap(r[n])) };
  };

  // ================= polynomials =================
  // roots of a·x^n + … (coefs highest first), complex ones as {re, im}. Real roots first (ascending), then complex
  E.polyRoots = function (coefs) {
    while (coefs.length > 1 && coefs[0] === 0) coefs = coefs.slice(1);
    const n = coefs.length - 1; if (n < 1) throw err("Math ERROR");
    if (n === 1) return [snap(-coefs[1] / coefs[0])];
    if (n === 2) {
      const [a, b, c] = coefs, D = b * b - 4 * a * c;
      if (Math.abs(D) < 1e-14 * Math.max(1, b * b)) return [snap(-b / (2 * a))];
      if (D > 0) { const s = Math.sqrt(D), q = -(b + Math.sign(b || 1) * s) / 2; const r = [q / a, c / q].map(snap).sort((x, y) => x - y); return a > 0 ? r : r; }
      return [C(snap(-b / (2 * a)), Math.sqrt(-D) / (2 * Math.abs(a))), C(snap(-b / (2 * a)), -Math.sqrt(-D) / (2 * Math.abs(a)))];
    }
    // Durand–Kerner, then Newton polish on each root
    const a0 = coefs[0], p = coefs.map(c => c / a0);
    const evalP = z => p.reduce((s, c) => cadd(cmul(s, z), c), 0);
    const evalD = z => p.slice(0, -1).reduce((s, c, i) => cadd(cmul(s, z), c * (n - i)), 0);
    let R = Array.from({ length: n }, (_, i) => { const t = 2 * PI * i / n + 0.4; return { re: Math.cos(t) * 1.3, im: Math.sin(t) * 1.3 }; });
    for (let it = 0; it < 800; it++) {
      let moved = 0;
      R = R.map((z, i) => {
        let d = { re: 1, im: 0 }; R.forEach((w, j) => { if (j !== i) d = cmul(d, csub(z, w)); });
        const nz = csub(z, cdiv(evalP(z), d)); const zz = isC(nz) ? nz : { re: nz, im: 0 }; moved = Math.max(moved, cabs(csub(zz, z))); return zz;
      });
      if (moved < 1e-15) break;
    }
    R = R.map(z => { for (let i = 0; i < 20; i++) { const d = evalD(z); if (cabs(d) === 0) break; const nz = csub(z, cdiv(evalP(z), d)); z = isC(nz) ? nz : { re: nz, im: 0 }; } return z; });
    const out = R.map(z => Math.abs(z.im) < 1e-9 * Math.max(1, Math.abs(z.re)) ? snap(Number(z.re.toPrecision(15))) : C(snap(Number(z.re.toPrecision(15))), Number(z.im.toPrecision(15))));
    const reals = out.filter(z => !isC(z)).sort((x, y) => x - y), cx = out.filter(isC).sort((x, y) => x.re - y.re || y.im - x.im);
    // repeated real roots show once
    const uniq = reals.filter((x, i) => i === 0 || Math.abs(x - reals[i - 1]) > 1e-7 * Math.max(1, Math.abs(x)));
    return [...uniq, ...cx];
  };
  // turning point of a quadratic: { x, y, max }
  E.vertex = (a, b, c) => { const x = -b / (2 * a); return { x: snap(x), y: snap(c - b * b / (4 * a)), max: a < 0 }; };
  // inequality a x^n + … (op) 0 → intervals as text pieces [{lo, hi, loIn, hiIn}] ; all reals / no solution flags
  E.inequality = function (coefs, op) {
    const roots = E.polyRoots(coefs).filter(z => !isC(z)).sort((a, b) => a - b);
    const f = x => coefs.reduce((s, c) => s * x + c, 0);
    const pts = [-Infinity, ...roots, Infinity], out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const lo = pts[i], hi = pts[i + 1];
      const mid = !isFinite(lo) && !isFinite(hi) ? 0 : !isFinite(lo) ? hi - 1 : !isFinite(hi) ? lo + 1 : (lo + hi) / 2;
      const y = f(mid), good = op === ">" ? y > 0 : op === "≥" ? y >= 0 : op === "<" ? y < 0 : y <= 0;
      if (good) out.push({ lo, hi, loIn: op.length > 1 || op === "≥" || op === "≤", hiIn: op === "≥" || op === "≤" });
    }
    // touching roots for ≥ / ≤ where the curve only touches 0
    if (op === "≥" || op === "≤") for (const r of roots) if (!out.some(iv => r >= iv.lo && r <= iv.hi)) out.push({ lo: r, hi: r, loIn: true, hiIn: true });
    // join intervals sharing a closed end
    out.sort((a, b) => a.lo - b.lo);
    const merged = [];
    for (const iv of out) { const last = merged[merged.length - 1]; if (last && last.hi === iv.lo && (last.hiIn || iv.loIn)) { last.hi = iv.hi; last.hiIn = iv.hiIn; } else merged.push({ ...iv }); }
    if (merged.length === 1 && merged[0].lo === -Infinity && merged[0].hi === Infinity) return { all: true };
    if (!merged.length) return { none: true };
    return { intervals: merged };
  };

  // ================= statistics =================
  // data: [{x, y?, f?}] ; type: "1" (1-var) | "lin" | "quad" | "log" | "exp" (a·e^bx) | "abx" | "pow" | "inv"
  function quartiles(xs) {
    // the Casio way: the halves either side of the median, without the median when n is odd
    const s = xs.slice().sort((a, b) => a - b), n = s.length;
    const med = a => { const m = a.length; return m % 2 ? a[(m - 1) / 2] : (a[m / 2 - 1] + a[m / 2]) / 2; };
    if (n === 1) return { Q1: s[0], Med: s[0], Q3: s[0] };
    const lo = s.slice(0, Math.floor(n / 2)), hi = s.slice(Math.ceil(n / 2));
    return { Q1: med(lo), Med: med(s), Q3: med(hi) };
  }
  E.stats = function (rows, type = "1") {
    const data = rows.filter(r => isFinite(r.x) && (type === "1" || isFinite(r.y)));
    const F = r => r.f == null ? 1 : r.f;
    const n = data.reduce((s, r) => s + F(r), 0);
    if (!n) throw err("Math ERROR");
    const S = (fn) => data.reduce((s, r) => s + F(r) * fn(r), 0);
    const sumx = S(r => r.x), sumx2 = S(r => r.x * r.x), xbar = sumx / n;
    const sigx = Math.sqrt(Math.max(0, sumx2 / n - xbar * xbar)), sx = n > 1 ? Math.sqrt(Math.max(0, (sumx2 - n * xbar * xbar) / (n - 1))) : NaN;
    const expanded = []; for (const r of data) { const f = F(r); if (Number.isInteger(f) && f > 0 && f < 1e5) for (let i = 0; i < f; i++) expanded.push(r.x); }
    const q = expanded.length ? quartiles(expanded) : {};
    const out = { nstat: n, xbar: snap(xbar), sumx: snap(sumx), sumx2: snap(sumx2), sigx, sx, minX: Math.min(...data.map(r => r.x)), maxX: Math.max(...data.map(r => r.x)), ...q, sumx3: S(r => r.x ** 3), sumx4: S(r => r.x ** 4) };
    if (type === "1") return out;
    const sumy = S(r => r.y), sumy2 = S(r => r.y * r.y), sumxy = S(r => r.x * r.y), ybar = sumy / n;
    Object.assign(out, { ybar: snap(ybar), sumy: snap(sumy), sumy2: snap(sumy2), sumxy: snap(sumxy), sigy: Math.sqrt(Math.max(0, sumy2 / n - ybar * ybar)), sy: n > 1 ? Math.sqrt(Math.max(0, (sumy2 - n * ybar * ybar) / (n - 1))) : NaN, minY: Math.min(...data.map(r => r.y)), maxY: Math.max(...data.map(r => r.y)), sumx2y: S(r => r.x * r.x * r.y) });
    // linear fits on transformed data
    const lin = (X, Y) => {
      const sx_ = S(X), sy_ = S(Y), sxx = S(r => X(r) ** 2), syy = S(r => Y(r) ** 2), sxy = S(r => X(r) * Y(r));
      const Sxx = sxx - sx_ * sx_ / n, Syy = syy - sy_ * sy_ / n, Sxy = sxy - sx_ * sy_ / n;
      if (Sxx === 0) throw err("Math ERROR");
      const b = Sxy / Sxx, a = (sy_ - b * sx_) / n, r = Syy === 0 ? NaN : Sxy / Math.sqrt(Sxx * Syy);
      return { a, b, r };
    };
    let fit;
    switch (type) {
      case "lin": fit = lin(r => r.x, r => r.y); out.est = { y: x => fit.a + fit.b * x, x: y => (y - fit.a) / fit.b }; break;
      case "log": fit = lin(r => Math.log(r.x), r => r.y); out.est = { y: x => fit.a + fit.b * Math.log(x), x: y => Math.exp((y - fit.a) / fit.b) }; break;
      case "exp": { const l = lin(r => r.x, r => Math.log(r.y)); fit = { a: Math.exp(l.a), b: l.b, r: l.r }; out.est = { y: x => fit.a * Math.exp(fit.b * x), x: y => Math.log(y / fit.a) / fit.b }; break; }
      case "abx": { const l = lin(r => r.x, r => Math.log(r.y)); fit = { a: Math.exp(l.a), b: Math.exp(l.b), r: l.r }; out.est = { y: x => fit.a * Math.pow(fit.b, x), x: y => Math.log(y / fit.a) / Math.log(fit.b) }; break; }
      case "pow": { const l = lin(r => Math.log(r.x), r => Math.log(r.y)); fit = { a: Math.exp(l.a), b: l.b, r: l.r }; out.est = { y: x => fit.a * Math.pow(x, fit.b), x: y => Math.pow(y / fit.a, 1 / fit.b) }; break; }
      case "inv": fit = lin(r => 1 / r.x, r => r.y); out.est = { y: x => fit.a + fit.b / x, x: y => fit.b / (y - fit.a) }; break;
      case "quad": {
        // least squares y = a + b x + c x²
        const s = k => S(r => r.x ** k), t = k => S(r => r.x ** k * r.y);
        const M = [[n, s(1), s(2), t(0)], [s(1), s(2), s(3), t(1)], [s(2), s(3), s(4), t(2)]];
        const R = E.simul(M); if (!R.x) throw err("Math ERROR");
        fit = { a: R.x[0], b: R.x[1], c: R.x[2] };
        out.est = { y: x => fit.a + fit.b * x + fit.c * x * x, x: y => { const rs = E.polyRoots([fit.c, fit.b, fit.a - y]).filter(z => !isC(z)); return rs; } };
        break;
      }
    }
    if (fit) { out.rega = snap(fit.a); out.regb = snap(fit.b); if (fit.c != null) out.regc = snap(fit.c); if (fit.r != null && isFinite(fit.r)) out.regr = fit.r; }
    return out;
  };
  function estimate(op, v, ctx) {
    const s = ctx.stat; if (!s || !s.est) throw err("Math ERROR");
    if (op === "ŷ") return s.est.y(v);
    const r = s.est.x(v); if (Array.isArray(r)) { if (!r.length) throw err("Math ERROR"); return r[0]; } return r;
  }

  // ================= distributions =================
  function erf(x) {
    const a = Math.abs(x);
    if (a < 3) {
      let s = 0, t = a, n = 0;
      while (Math.abs(t) > 1e-17 * Math.abs(s) || n < 3) { s += t / (2 * n + 1); n++; t = -t * a * a / n; if (n > 200) break; }
      return Math.sign(x) * 2 / Math.sqrt(PI) * s;
    }
    return Math.sign(x) * (1 - erfcCF(a));
  }
  function erfcCF(x) {
    // continued fraction (Lentz) for erfc, good for x ≥ 3
    let f = x, C_ = x, D = 0;
    for (let n = 1; n < 300; n++) {
      const an = n / 2;
      D = x + an * D; D = D === 0 ? 1e-300 : 1 / D;
      C_ = x + an / C_; if (C_ === 0) C_ = 1e-300;
      const delta = C_ * D; f *= delta; if (Math.abs(delta - 1) < 1e-16) break;
    }
    return Math.exp(-x * x) / Math.sqrt(PI) / f;
  }
  function Phi(z) {
    if (z === Infinity) return 1; if (z === -Infinity) return 0;
    if (z < -3 * Math.SQRT2) return 0.5 * erfcCF(-z / Math.SQRT2);
    if (z > 3 * Math.SQRT2) return 1 - 0.5 * erfcCF(z / Math.SQRT2);
    return 0.5 * (1 + erf(z / Math.SQRT2));
  }
  E.Phi = Phi;
  function normPdf(x, s = 1, m = 0) { if (s <= 0) throw err("Math ERROR"); const z = (x - m) / s; return Math.exp(-z * z / 2) / (s * Math.sqrt(2 * PI)); }
  function normCdf(lo, hi, s = 1, m = 0) {
    if (s <= 0) throw err("Math ERROR");
    if (lo > hi) [lo, hi] = [hi, lo];
    const zl = (lo - m) / s, zh = (hi - m) / s;
    // the smaller tail difference keeps precision far out
    if (zl > 0) return Phi(-zl) - Phi(-zh);
    return Phi(zh) - Phi(zl);
  }
  function invNorm(p, s = 1, m = 0, tail = "L") {
    if (s <= 0 || p <= 0 || p >= 1) throw err("Math ERROR");
    if (tail === "R") p = 1 - p; else if (tail === "C") p = 0.5 + p / 2;
    // Acklam's approximation, then Newton steps on Φ
    const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239];
    const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
    const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
    let z;
    if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); z = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else if (p > 1 - 0.02425) { const q = Math.sqrt(-2 * Math.log(1 - p)); z = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else { const q = p - 0.5, r = q * q; z = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
    for (let i = 0; i < 4; i++) { const e = Phi(z) - p; z -= e / (Math.exp(-z * z / 2) / Math.sqrt(2 * PI)); }
    return m + s * z;
  }
  function lgamma(x) {
    const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61503916999185, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(PI / Math.abs(Math.sin(PI * x))) - lgamma(1 - x);
    x -= 1; let a = c[0]; const t = x + g + 0.5;
    for (let i = 1; i < 9; i++) a += c[i] / (x + i);
    return 0.5 * Math.log(2 * PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  const lnCr = (n, r) => n < 200 ? Math.log(nCr(n, r)) : lgamma(n + 1) - lgamma(r + 1) - lgamma(n - r + 1);
  function binomPdf(x, N, p) {
    if (!Number.isInteger(N) || N < 0 || p < 0 || p > 1) throw err("Math ERROR");
    if (!Number.isInteger(x) || x < 0 || x > N) return 0;
    if (p === 0) return x === 0 ? 1 : 0; if (p === 1) return x === N ? 1 : 0;
    return Math.exp(lnCr(N, x) + x * Math.log(p) + (N - x) * Math.log(1 - p));
  }
  function binomCdf(x, N, p) { x = Math.floor(x); if (x < 0) return 0; if (x >= N) return 1; let s = 0; for (let k = 0; k <= x; k++) s += binomPdf(k, N, p); return Math.min(1, s); }
  function poissonPdf(x, l) { if (l <= 0) throw err("Math ERROR"); if (!Number.isInteger(x) || x < 0) return 0; return Math.exp(x * Math.log(l) - l - lgamma(x + 1)); }
  function poissonCdf(x, l) { x = Math.floor(x); if (x < 0) return 0; let s = 0; for (let k = 0; k <= x; k++) s += poissonPdf(k, l); return Math.min(1, s); }
  Object.assign(E, { normPdf, normCdf, invNorm, binomPdf, binomCdf, poissonPdf, poissonCdf, erf, lgamma });

  // vectors in a matrix-like display
  E.isC = isC; E.isM = isM; E.isV = isV;
  E.FUNCS = FUNCS;

  root.CalcEngine = E;
  if (typeof module !== "undefined" && module.exports) module.exports = E;
})(typeof window !== "undefined" ? window : globalThis);
