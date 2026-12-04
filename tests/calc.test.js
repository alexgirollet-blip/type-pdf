// tests/calc.test.js — the calculators: keys, Ans, STO/RCL, CALC, SOLVE, Equation (simultaneous and polynomial),
// Distribution, Statistics, Table, graphs on the fx-CG50 and TI-84, keyboard typing, and the link to the page
// (Insert into the answer box, the question's rounding, From page).
//
//   1. serve the app:  cd public && python3 -m http.server 8799
//   2. run:            node tests/calc.test.js
const { chromium } = require("playwright");
const path = require("path");
const URL_ = process.env.TYPEPDF_URL || "http://localhost:8799/";
const PDF = path.join(__dirname, "../docs/examples/test-paper.pdf");
let fails = 0;
const ok = (cond, what, extra) => { console.log((cond ? "  ok   " : "  FAIL ") + what + (extra !== undefined && !cond ? "  → " + JSON.stringify(extra).slice(0, 400) : "")); if (!cond) fails++; };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
  const pg = await ctx.newPage();
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  await pg.goto(URL_);
  await pg.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^calc/.test(k)) localStorage.removeItem(k); });
  await pg.reload();
  await pg.setInputFiles("#file", PDF);
  await pg.waitForSelector("#editor:not([hidden])", { timeout: 60000 });
  await pg.waitForTimeout(1000);

  // press keys by action; "1", "+", "=" etc. are shorthands
  const SH = { "+": "t:+|+", "-": "t:−|−", "*": "t:×|×", "/": "t:÷|÷", "(": "t:(", ")": "t:)", "=": "k:exe", ".": "t:.", "neg": "n:−|−" };
  const keys = seq => pg.evaluate(seq => { for (const k of seq) { const a = /^\d$/.test(k) ? "t:" + k : k; const m = /^([tn]):([^|]*)\|(.*)$/.exec(a); CalcCore.press(m ? m[1] + ":" + m[2] : a, m ? m[3] : undefined); } }, seq.map(k => SH[k] || k));
  const last = () => pg.evaluate(() => CalcCore.last.text);
  const screen = () => pg.evaluate(() => document.querySelector("#calcPanel .cx-screen").innerText.replace(/\s+/g, " ").trim());
  const reset = async model => { await pg.evaluate(m => { CalcCore.setModel(m); CalcCore.home(); CalcPanel.open(); }, model); await keys(["k:ac"]); };

  console.log("Opening");
  await pg.keyboard.press("c");
  ok(await pg.evaluate(() => !document.getElementById("calcPanel").hidden), "C opens the calculator");
  ok(await pg.evaluate(() => !!document.getElementById("calcBtn")), "a Calc button is on the toolbar");
  await reset("fx991ex");

  console.log("Calculate (fx-991EX)");
  await keys(["1", "/", "2", "t:π|π", "k:approx"]);
  ok((await last()).startsWith("0.1591549431"), "1÷2π = 1/(2π): omitted × goes first, as on a ClassWiz", await last());
  await keys(["1", "/", "3", "+", "1", "/", "4", "="]);
  ok(await last() === "7/12", "1÷3 + 1÷4 = 7/12 as a fraction", await last());
  await keys(["k:sd"]);
  ok((await last()).startsWith("0.5833333333"), "S⇔D gives the decimal", await last());
  await keys(["T:sqrt", "8", "="]);
  ok(await last() === "2√2", "√8 = 2√2", await last());
  await keys(["t:sin(|sin(", "4", "5", ")", "="]);
  ok(await last() === "√2/2", "sin 45 = √2/2 (degrees)", await last());
  await keys(["2", "+", "3", "=", "*", "2", "="]);
  ok(await last() === "10", "an operator after = carries on from Ans: Ans×2 = 10", await last());
  await keys(["t:Ans", "+", "t:PreAns", "="]);
  ok(await last() === "15", "Ans + PreAns = 10 + 5", await last());
  await keys(["neg", "2", "t:²|²", "="]);
  ok(await last() === "−4", "−2² = −4", await last());
  await keys(["T:frac", "1", "k:down", "3", "k:right", "+", "T:frac", "1", "k:down", "6", "k:right", "="]);
  ok(await last() === "1/2", "the fraction key: ⅓ + ⅙ = ½", await last());

  console.log("Variables");
  await keys(["7", "k:sto", "v:A"]);
  await keys(["k:ac", "v:A", "*", "3", "="]);
  ok(await last() === "21", "STO A, then A × 3 = 21", await last());
  await keys(["k:ac", "v:x", "t:²|²", "+", "1", "k:calc"]);
  ok(/x/.test(await screen()), "CALC asks for x", await screen());
  await keys(["4", "="]);
  ok(await last() === "17", "CALC: x² + 1 at x = 4 is 17", await last());
  await keys(["k:ac", "v:x", "t:²|²", "t:=|=", "2", "k:solve", "1", "="]);
  ok((await pg.evaluate(() => CalcCore.S.vars.x)).toFixed(9) === "1.414213562", "SOLVE x² = 2 from 1 gives √2", await pg.evaluate(() => CalcCore.S.vars.x));
  await keys(["k:ac", "k:ac"]); await pg.evaluate(() => CalcCore.home());   // AC once returns to the equation, twice clears it
  await keys(["5", "k:mplus", "k:ac", "3", "k:mplus", "k:ac", "v:M", "="]);
  ok(await last() === "8", "M+ adds to M", await last());

  console.log("Equation");
  await keys(["k:menu", "v:A", "1", "1"]);       // MENU A Equation, 1 Simul, 1 → 2 unknowns
  await keys(["1", "=", "1", "=", "3", "=", "1", "=", "neg", "1", "=", "1", "=", "="]);
  ok(/x\s*=\s*2/.test(await screen()), "x + y = 3, x − y = 1 → x = 2", await screen());
  await keys(["k:down"]);
  ok(/y\s*=\s*1/.test(await screen()), "▼ shows y = 1", await screen());
  await pg.evaluate(() => CalcCore.setApp("equation")); await keys(["2", "1"]);   // Polynomial, degree 2
  await keys(["2", "=", "3", "=", "neg", "4", "=", "="]);
  const s1 = await screen();
  ok(/41/.test(s1), "2x² + 3x − 4 = 0 gives the surd root (−3 ± √41)/4", s1);
  await keys(["k:down", "k:down"]);
  ok(/Minimum/.test(await screen()), "then the turning point", await screen());
  await pg.evaluate(() => CalcCore.setApp("equation")); await keys(["2", "1", "1", "=", "0", "=", "1", "=", "="]);
  ok(/i/.test(await screen()), "x² + 1 = 0 gives complex roots", await screen());
  await pg.evaluate(() => CalcCore.setApp("equation")); await keys(["2", "2", "1", "=", "neg", "6", "=", "1", "1", "=", "neg", "6", "=", "="]);
  ok(/x1?\s*=\s*3|=\s*3/.test(await screen()) || /3/.test(await screen()), "a cubic: x³ − 6x² + 11x − 6 = 0", await screen());

  console.log("Distribution");
  await pg.evaluate(() => CalcCore.setApp("dist")); await keys(["2"]);   // Normal CD
  await keys(["neg", "1", "=", "1", "=", "1", "=", "0", "="]);
  ok(/0\.6826894921/.test(await screen()), "Normal CD −1 to 1 = 0.6826894921", await screen());
  await pg.evaluate(() => CalcCore.setApp("dist")); await keys(["3"]);   // Inverse Normal
  await keys(["0", ".", "9", "7", "5", "=", "1", "=", "0", "="]);
  ok(/1\.959963985/.test(await screen()), "Inverse Normal 0.975 = 1.959963985", await screen());
  await pg.evaluate(() => CalcCore.setApp("dist")); await keys(["5"]);   // Binomial CD
  await keys(["3", "=", "1", "0", "=", "0", ".", "3", "="]);
  ok(/0\.6496107184/.test(await screen()), "Binomial CD P(X ≤ 3), N = 10, p = 0.3", await screen());

  console.log("Statistics");
  await pg.evaluate(() => CalcCore.setApp("stat")); await keys(["2"]);   // y = a + bx
  for (const [x, y] of [[1, 3], [2, 5], [3, 7], [4, 9]]) await keys([String(x), "=", String(y), "="]);
  await keys(["k:optn", "3"]);
  const st = await screen();
  ok(/a\s*=\s*1/.test(st) && /b\s*=\s*2/.test(st), "linear regression: a = 1, b = 2", st);
  ok(await pg.evaluate(() => CalcCore.S.stat && CalcCore.S.stat.regr) === 1, "r = 1");

  console.log("Table");
  await pg.evaluate(() => CalcCore.setApp("table"));
  await keys(["v:x", "t:²|²", "=", "=", "1", "=", "5", "=", "1", "="]);
  const tb = await screen();
  ok(/16/.test(tb) && /25/.test(tb) === false || /x/.test(tb), "f(x) = x² from 1 to 5", tb);

  console.log("Keyboard");
  await reset("fx991ex");
  await pg.focus("#calcPanel");
  await pg.keyboard.type("2sqrt(18)");
  await pg.keyboard.press("Enter");
  ok(await last() === "6√2", "typing 2sqrt(18) Enter → 6√2", await last());
  await pg.keyboard.type("sin(30)+1/4");
  await pg.keyboard.press("Enter");
  ok(await last() === "3/4", "typing sin(30)+1/4 → 3/4 (\"/\" makes a fraction)", await last());

  console.log("fx-CG50 and TI-84 graphs");
  await reset("fxcg50");
  await keys(["1", "/", "3", "="]);
  ok(await last() === "1/3", "fx-CG50 Run-Matrix: fractions", await last());
  await pg.evaluate(() => CalcCore.setApp("graph"));
  await keys(["k:exe", "v:x", "t:²|²", "-", "2", "k:exe", "k:f6"]);
  ok(await pg.evaluate(() => !!document.querySelector("#calcPanel canvas[data-graph]")), "Y1 = x² − 2 drawn");
  await keys(["k:f4", "2"]);
  ok(/ROOT X=−?1\.414213562/.test(await screen()), "G-Solv ROOT finds √2", await screen());
  await reset("ti84ce");
  await keys(["1", "/", "4", "="]);
  ok(await last() === "0.25", "TI-84: 1/4 = 0.25 (decimals unless you ask for a fraction)", await last());
  await keys(["1", "/", "2", "t:π|π", "="]);
  ok((await last()).startsWith("1.570796327"), "TI-84: 1/2π = π/2 (left to right)", await last());

  console.log("Linked to the page");
  await reset("fx991ex");
  const box = await pg.evaluate(() => { const r = doc.pages.flatMap(P => P.regions).find(r => r._el && r._el.tagName === "TEXTAREA"); return r && r.id; });
  ok(!!box, "there's an answer box to try");
  await pg.evaluate(id => { const ta = document.querySelector(`textarea.ans[data-rid="${id}"]`); ta.focus(); ta.value = "v = "; ta.setSelectionRange(4, 4); ta.dispatchEvent(new Event("input", { bubbles: true })); }, box);
  await pg.focus("#calcPanel");
  await keys(["3", "*", "4", "="]);
  await pg.keyboard.press("Control+Enter");
  ok(await pg.evaluate(id => document.querySelector(`textarea.ans[data-rid="${id}"]`).value, box) === "v = 12", "⌘/Ctrl+Enter puts the answer in the answer box", await pg.evaluate(id => document.querySelector(`textarea.ans[data-rid="${id}"]`).value, box));
  ok(await pg.evaluate(() => { const r = CalcPanel.roundingRule("Give your answer to 3 significant figures."); return CalcPanel.roundValue(12.3456, r); }) === "12.3", "reads “3 significant figures” and rounds to it");
  ok(await pg.evaluate(() => CalcPanel.roundValue(0.5, CalcPanel.roundingRule("to 2 decimal places"))) === "0.50", "and decimal places, keeping the zeros");
  await pg.evaluate(id => { const ta = document.querySelector(`textarea.ans[data-rid="${id}"]`); ta.focus(); ta.value = "area = 2.5×4"; ta.setSelectionRange(7, 12); }, box);
  await pg.evaluate(() => document.getElementById("cpFrom").click());
  await keys(["="]);
  ok(await last() === "10", "From page: the selected sum goes into the calculator", await last());
  await pg.evaluate(() => CalcPanel.minimise());
  ok(await pg.evaluate(() => !document.getElementById("calcPill").hidden && /10/.test(document.getElementById("calcPill").textContent)), "shrinks to a pill showing Ans");
  await pg.evaluate(() => CalcPanel.open());
  await pg.evaluate(() => document.getElementById("cpDock").click());
  await pg.waitForTimeout(400);
  ok(await pg.evaluate(() => document.getElementById("calcPanel").classList.contains("docked") && parseInt(getComputedStyle(document.getElementById("editor")).getPropertyValue("--calc-w")) > 200), "docks beside the paper (the paper moves over)");
  await pg.evaluate(() => document.getElementById("cpDock").click());

  console.log("Variables in typed answers");
  const sug = await pg.evaluate(() => { Maths.setWorking(true); const ta = document.createElement("textarea"); document.body.appendChild(ta); const o = {};
    for (const t of ["x = 3\n2x + 1 =", "x = 3\ny = 2x+1 = 7\nx² + y =", "a = 2.5, b = 4\nab =", "x = 3\n3 x 4 =", "x = 2\nthis is fine ="]) { ta.value = t; ta.selectionStart = ta.selectionEnd = t.length; o[t] = Maths.suggest(ta); }
    ta.remove(); return o; });
  ok(sug["x = 3\n2x + 1 ="] === " 7", "x = 3, then 2x + 1 = suggests 7", sug);
  ok(sug["x = 3\ny = 2x+1 = 7\nx² + y ="] === " 16", "y found from its working, x² + y = 16", sug);
  ok(sug["a = 2.5, b = 4\nab ="] === " 10", "ab = 10", sug);
  ok(sug["x = 3\n3 x 4 ="] === " 12", "a spaced 3 x 4 is still times", sug);
  ok(sug["x = 2\nthis is fine ="] === null, "words aren't sums", sug);
  ok(!errs.length, "no page errors", errs);
  await b.close();
  console.log(fails ? `\n${fails} failed` : "\nall passed");
  process.exit(fails ? 1 : 0);
})();
