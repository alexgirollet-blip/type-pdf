// tests/calc.unit.test.mjs — the calculator engine on its own: priorities, exact answers, solvers, statistics and
// distributions, checked against what a Casio ClassWiz shows.   node tests/calc.unit.test.mjs
import { createRequire } from "module";
const E = createRequire(import.meta.url)("../public/calc/engine.js");
let fails = 0;
const ok = (c, what, extra) => { console.log((c ? "  ok   " : "  FAIL ") + what + (!c && extra !== undefined ? "  → " + JSON.stringify(extra) : "")); if (!c) fails++; };
const ctx = (o = {}) => ({ angle: "deg", vars: {}, ans: 0, preAns: 0, setup: {}, ...o });
const run = (s, o) => E.run(s, ctx(o));
const near = (a, b, t = 1e-9) => Math.abs(a - b) < t;

console.log("Priorities");
ok(near(run("1÷2π"), 1 / (2 * Math.PI)), "1÷2π is 1/(2π) on a Casio (omitted × first)");
ok(near(run("1÷2π", { ti: true }), Math.PI / 2), "and π/2 on a TI-84 (left to right)");
ok(run("−2²") === -4, "−2² = −4");
ok(run("2^3^2") === 512, "powers go right to left: 2^3^2 = 512");
ok(run("5Ⓒ2") === 10 && run("5Ⓟ2") === 20, "nCr and nPr");
ok(near(run("sin(30)"), 0.5), "sin 30° = 0.5 in degrees");
ok(run("Ans×2", { ans: 21 }) === 42, "Ans");
ok(run("3A", { vars: { A: 7 } }) === 21, "variables multiply: 3A");

console.log("Exact answers");
const ex = x => E.exactText(E.exact(x, {}));
ok(E.exact(1 / 3 + 1 / 4, {}).kind === "frac", "7/12 is a fraction", E.exact(7 / 12, {}));
ok(E.exact(Math.sqrt(8), {}).kind === "surd" && E.exact(Math.sqrt(8), {}).q === 2, "√8 = 2√2", E.exact(Math.sqrt(8), {}));
const s41 = E.exact((-3 + Math.sqrt(41)) / 4, {});
ok(s41.p === -3 && s41.q === 1 && s41.r === 41 && s41.s === 4, "(−3 + √41)/4, not a near miss like (193 − 40√17)/33", s41);
ok(E.exact(Math.PI / 3, { pi: true }).kind === "pi", "π/3 with π in the sum", E.exact(Math.PI / 3, { pi: true }));

console.log("Solvers");
const sim = E.simul([[1, 1, 3], [1, -1, 1]]).x;
ok(near(sim[0], 2) && near(sim[1], 1), "x + y = 3, x − y = 1", sim);
const r3 = E.polyRoots([1, -6, 11, -6]).filter(x => !E.isC(x)).map(x => +x.toFixed(9)).sort();
ok(JSON.stringify(r3) === "[1,2,3]", "x³ − 6x² + 11x − 6 has roots 1, 2, 3", r3);
const cx = E.polyRoots([1, 0, 1]);
ok(cx.every(E.isC), "x² + 1 = 0 has complex roots", cx);
ok(near(E.solveExpr("x²−2", ctx(), "x", 1).x, Math.SQRT2, 1e-9), "SOLVE x² − 2 = 0 from 1");
ok(near(E.integrate(x => x * x, 0, 3), 9, 1e-9), "∫₀³ x² dx = 9");
ok(near(E.derivative(x => x ** 3, 2), 12, 1e-6), "d/dx x³ at 2 = 12");
ok(near(E.det([[1, 2], [3, 4]]), -2), "det [[1,2],[3,4]] = −2");

console.log("Statistics and distributions");
ok(near(E.normCdf ? E.normCdf(-1, 1, 1, 0) : E.Phi(1) - E.Phi(-1), 0.6826894921, 1e-9), "P(−1 < Z < 1) = 0.6826894921");
const st = E.stats([[1, 3], [2, 5], [3, 7]].map(([x, y]) => ({ x, y })), "lin");
ok(st && near(st.rega, 1) && near(st.regb, 2) && near(st.regr, 1), "y = 1 + 2x from three points", st);

console.log(fails ? `\n${fails} failed` : "\nall passed"); process.exit(fails ? 1 : 0);
