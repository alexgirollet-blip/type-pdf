// tests/finder.test.js — the past paper finder's GCSE switch: A level by default, GCSE lists GCSE subjects, the
// Edexcel IGCSE Maths A quick search, IGCSE board and tier tags, and the choice remembered.
// The API is stubbed from tests/fixtures/pmt-gcse.json (real PMT results), so no network is needed.
// Run: node tests/finder.test.js
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const path = require("path");
const FX = require("./fixtures/pmt-gcse.json");
let fails = 0;
const ok = (c, msg, extra) => { console.log(`  ${c ? "ok  " : "FAIL"} ${msg}${c ? "" : "  → " + JSON.stringify(extra)}`); if (!c) fails++; };
(async () => {
  const srv = spawn("python3", ["-m", "http.server", "8798"], { cwd: path.join(__dirname, "..", "public"), stdio: "ignore" });
  await new Promise(r => setTimeout(r, 700));
  const b = await chromium.launch(), pg = await b.newPage(), errs = [], calls = [];
  pg.on("pageerror", e => errs.push(e.message));
  await pg.exposeFunction("fxCall", p => { calls.push(p); return p.startsWith("/api/pmt/subjects") ? (/level=gcse/.test(p) ? { subjects: FX.subjects } : { subjects: [{ name: "Physics", href: "https://www.physicsandmathstutor.com/past-papers/a-level-physics/" }] }) : FX.search; });
  await pg.addInitScript(() => { if (sessionStorage.getItem("fxInit")) return; sessionStorage.setItem("fxInit", "1"); localStorage.removeItem("pfPrefs"); localStorage.setItem("pfOpen", "0"); });
  await pg.goto("http://localhost:8798/index.html"); await pg.waitForTimeout(600);
  const stub = () => pg.evaluate(() => { Object.defineProperty(Sync, "user", { get: () => "test", configurable: true }); Sync.apiGet = p => window.fxCall(p); });
  await stub();
  await pg.evaluate(() => { document.getElementById("finder").open = true; });
  await pg.waitForTimeout(300);
  ok(await pg.$eval('#pfLevel [data-level="alevel"]', e => e.getAttribute("aria-pressed")) === "true", "A level is the default");
  ok(calls.some(c => c === "/api/pmt/subjects"), "A level subjects asked for", calls);
  await pg.click('#pfLevel [data-level="gcse"]'); await pg.waitForTimeout(300);
  ok(calls.some(c => c === "/api/pmt/subjects?level=gcse"), "GCSE subjects asked for", calls);
  const opts = await pg.$$eval("#pfSubj option", os => os.map(o => o.textContent));
  ok(opts.includes("Maths") && opts.includes("Combined Science"), "GCSE subjects listed", opts);
  ok(!(await pg.$eval("#pfPresets", e => e.hidden)), "quick searches shown in GCSE mode");
  await pg.click('#pfPresets button:has-text("Edexcel IGCSE Maths A")'); await pg.waitForTimeout(400);
  ok(calls.some(c => /search\?q=edexcel%20igcse%20maths%20a&.*level=gcse/.test(c)), "the preset searches GCSE", calls);
  const tags = await pg.$$eval("#pfTags .pftag.on", bs => bs.map(b => b.textContent.trim()));
  ok(tags.some(t => /^Edexcel IGCSE A/.test(t)) && tags.some(t => /^IGCSE/.test(t)), "IGCSE board and level picked from the words", tags);
  const tiers = await pg.$$eval("#pfTags .pfgroup", gs => (gs.find(g => g.firstChild.textContent === "Tier") || { textContent: "" }).textContent);
  ok(/Foundation/.test(tiers) && /Higher/.test(tiers), "Foundation and Higher tier tags", tiers);
  const first = await pg.$eval("#pfList li b", e => e.textContent);
  ok(/Edexcel IGCSE A · Paper \d+R? · (Foundation|Higher)/.test(first), "results say board, paper and tier", first);
  await pg.screenshot({ path: path.join(require("os").tmpdir(), "finder-gcse.png") }).catch(() => {});
  await pg.reload(); await pg.waitForTimeout(500); await stub();
  ok(await pg.$eval('#pfLevel [data-level="gcse"]', e => e.getAttribute("aria-pressed")) === "true", "GCSE mode is remembered");
  ok(!errs.length, "no page errors", errs);
  await b.close(); srv.kill();
  console.log(fails ? `\n${fails} failed` : "\nall passed"); process.exit(fails ? 1 : 0);
})();
