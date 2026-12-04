// tests/studio.test.js — the redesigned editor's new tools: adding, copying, moving and deleting pages (with undo),
// editing printed text in the paper's own font, snipping a picture and pasting it, the Text tool's area search,
// exponents / subscripts / {symbols} while typing, the command palette and the shrinking toolbar.
//
//   1. serve the app:  cd public && python3 -m http.server 8799
//   2. run:            node tests/studio.test.js
const { chromium } = require("playwright");
const path = require("path");
const URL_ = process.env.TYPEPDF_URL || "http://localhost:8799/";
const PDF = path.join(__dirname, "../docs/examples/test-paper.pdf");
let fails = 0;
const ok = (cond, what, extra) => { console.log((cond ? "  ok   " : "  FAIL ") + what + (extra !== undefined && !cond ? "  → " + JSON.stringify(extra).slice(0, 600) : "")); if (!cond) fails++; };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] });
  const pg = await ctx.newPage();
  const errs = []; pg.on("pageerror", e => { errs.push(e.message); if (process.env.DBG) console.log(e.stack.split("\n").slice(0, 8).join("\n")); });
  if (process.env.DBG) pg.on("console", m => { if (m.type() === "error" && !/404/.test(m.text())) console.log("console:", m.text()); });
  pg.on("dialog", d => d.accept());
  await pg.goto(URL_);
  await pg.setInputFiles("#file", PDF);
  await pg.waitForSelector("#editor:not([hidden])", { timeout: 60000 });
  await pg.waitForTimeout(1200);
  const n = () => pg.evaluate(() => doc.pages.length);
  const pageText = i => pg.evaluate(async i => { const pp = await pdf.getPage(i + 1); return (await pp.getTextContent()).items.map(t => t.str).join(" "); }, i);
  const n0 = await n();

  console.log("Pages");
  await pg.evaluate(() => Studio.addPage(0, "lined"));
  await pg.waitForFunction(n0 => doc.pages.length === n0 + 1, n0, { timeout: 20000 }); await pg.waitForTimeout(1500);
  ok(await pg.evaluate(() => !!doc.pages[1].tpl && views.length === doc.pages.length), "a lined page goes in after page 1");
  ok(await pg.evaluate(() => doc.pages[1].regions.some(r => r.kind === "lines")), "its lines are answer lines you can type on");
  ok(await pg.evaluate(() => !!document.querySelector('.page[data-p="0"] .addgap')), "every page has an Add page button under it");
  await pg.keyboard.press("Control+z");
  await pg.waitForFunction(n0 => doc.pages.length === n0, n0, { timeout: 20000 }).catch(() => {});
  ok(await n() === n0, "⌘/Ctrl+Z takes it out again", await n());
  await pg.waitForTimeout(500);

  // type on page 2, copy the page: the copy keeps the answer, separately
  await pg.evaluate(() => { const r = doc.pages[1].regions.find(r => r.kind === "lines"); elFor(r).value = "Force equals mass times acceleration"; r._el.dispatchEvent(new Event("input")); });
  await pg.evaluate(() => Studio.addPage(1, "dup"));
  await pg.waitForFunction(n0 => doc.pages.length === n0 + 1, n0, { timeout: 20000 }); await pg.waitForTimeout(1500);
  const dup = await pg.evaluate(() => { const a = doc.pages[1].regions.find(r => r.kind === "lines"), b2 = doc.pages[2].regions.find(r => r.kind === "lines"); return { a: doc.text[a.id], b: doc.text[b2.id], same: a.id === b2.id }; });
  ok(dup.a === dup.b && dup.a && !dup.same, "a copied page keeps what was typed, in its own answer spaces", dup);
  ok((await pageText(2)) === (await pageText(1)), "and shows the same printed page");
  const p3 = await pageText(3);
  await pg.evaluate(() => Studio.movePage(3, 0)); await pg.waitForTimeout(2500);
  ok((await pageText(0)) === p3, "a page moves to the front");
  await pg.evaluate(() => Studio.deletePage(0)); await pg.waitForTimeout(2500);
  ok(await n() === n0 && (await pageText(0)) !== p3, "and can be deleted", await n());
  ok(await pg.evaluate(() => { const r = doc.pages.flatMap(P => P.regions).find(r => doc.text[r.id] === "Force equals mass times acceleration"); return !!r; }), "answers stay with their pages after moving and deleting");
  // sidebar
  await pg.keyboard.press("l"); await pg.waitForTimeout(1200);
  ok(await pg.evaluate(() => document.querySelectorAll("#thumbs li").length === doc.pages.length), "L shows a thumbnail of every page");
  ok(await pg.evaluate(() => document.querySelectorAll("#thumbs li canvas").length > 0 && [...document.querySelectorAll("#thumbs li canvas")].some(c => c.width > 0)), "thumbnails are drawn");
  await pg.keyboard.press("l"); await pg.waitForTimeout(500);

  console.log("Editing printed text");
  await pg.evaluate(() => { $("#pages").scrollTop = 0; }); await pg.waitForTimeout(400);
  await pg.keyboard.press("w");
  const tr = await pg.evaluate(async () => { const pp = await pdf.getPage(1), vp = pp.getViewport({ scale: 1 }); const it = (await pp.getTextContent()).items.find(t => /Time allowed/.test(t.str)); const r = views[0].el.getBoundingClientRect(); const x = it.transform[4], y = vp.height - it.transform[5]; return { x: r.left + x * zoom, y: r.top + (y - 5) * zoom, w: it.width * zoom }; });
  await pg.mouse.move(tr.x - 3, tr.y - 8); await pg.mouse.down(); await pg.mouse.move(tr.x + tr.w + 3, tr.y + 8, { steps: 4 }); await pg.mouse.up();
  await pg.waitForSelector(".teditor textarea", { timeout: 5000 }).catch(() => {});
  ok(await pg.evaluate(() => (document.querySelector(".teditor textarea") || {}).value === "Time allowed: 20 minutes"), "dragging across printed words opens them for editing");
  const font = await pg.evaluate(() => getComputedStyle(document.querySelector(".teditor textarea")).fontFamily);
  ok(/TP-arial/.test(font), "in the paper's own font (not the answer font)", font);
  await pg.keyboard.type("Time allowed: 45 minutes"); await pg.keyboard.press("Enter"); await pg.waitForTimeout(300);
  const ed = await pg.evaluate(() => Object.values(doc.edits));
  ok(ed.length === 1 && ed[0].text === "Time allowed: 45 minutes" && ed[0].orig === "Time allowed: 20 minutes", "the change is kept", ed);
  ok(await pg.evaluate(() => !!Sync && typeof doc.edits === "object" && document.querySelector('.page[data-p="0"] .tedit') !== null), "and drawn over the old words");
  await pg.keyboard.press("Control+z"); await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => Object.keys(doc.edits).length === 0), "undo puts the printed words back");
  await pg.keyboard.press("Control+Shift+z"); await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => Object.keys(doc.edits).length === 1), "redo changes them again");

  console.log("Typing maths");
  await pg.keyboard.press("t");
  await pg.evaluate(() => { const r = doc.pages[1].regions.find(r => r.kind === "lines"); elFor(r).focus(); r._el.value = ""; r._el.dispatchEvent(new Event("input")); });
  await pg.keyboard.type("E = 3.2x10^-6 J, {theta} = 30{deg}, H_2O, v^2 and {>=} ");
  await pg.keyboard.press("Control+Shift+Equal"); await pg.keyboard.type("n+1"); await pg.keyboard.press("Control+Shift+Equal"); await pg.keyboard.type(" x");
  await pg.keyboard.press("Control+Shift+Minus"); await pg.keyboard.type("max"); await pg.keyboard.press("Control+Shift+Minus");
  const typed = await pg.evaluate(() => document.activeElement.value);
  ok(typed === "E = 3.2×10⁻⁶ J, θ = 30°, H₂O, v² and ≥ ⁿ⁺¹ xₘₐₓ", "x10^-6, {theta}, {deg}, H_2O, ^2, {>=} and ⌘⇧= / ⌘⇧− all format themselves", typed);
  await pg.evaluate(() => { const ta = document.activeElement; ta.value = ""; ta.dispatchEvent(new Event("input")); });
  await pg.keyboard.type("5.5x10^-4");
  const live = await pg.evaluate(() => document.activeElement.value);
  ok(live === "5.5×10⁻⁴", "the power formats while you're still typing it (nothing after it yet)", live);
  await pg.keyboard.type(" m^^2");
  ok(await pg.evaluate(() => document.activeElement.value) === "5.5×10⁻⁴ m^2", "^^ types a plain ^");
  await pg.evaluate(() => { const ta = document.activeElement; ta.value = ""; ta.dispatchEvent(new Event("input")); });
  const plainVal = () => pg.evaluate(() => document.activeElement.value.replace(/[\u2061\u2063]/g, ""));
  const marked = () => pg.evaluate(() => document.activeElement.value.replace(/\u2061/g, "[").replace(/\u2063/g, "]"));
  await pg.keyboard.type("{sqrt(10)} {sqrt(x+1)} {cbrt 8} {sqrt}");
  const roots = await marked();
  ok(roots === "√[10] √[x+1] ∛[8] √[]", "{sqrt(10)}, {sqrt(x+1)}, {cbrt 8} and {sqrt} become roots you type into (old habits still work)", roots);
  // calculator-style: {sqrt makes the root straight away; → leaves it, ← steps back in
  await pg.evaluate(() => { const ta = document.activeElement; ta.value = ""; ta.dispatchEvent(new Event("input")); });
  await pg.keyboard.type("V = {sqrt");
  ok(await marked() === "V = √[]", "typing {sqrt makes a root at once");
  await pg.keyboard.type("10"); await pg.waitForTimeout(100);
  ok(await pg.evaluate(() => !!document.querySelector(".mfx.mbar.on") && !!document.querySelector(".mfx.mslot")), "a bar shows over it, and the box you're typing in is highlighted");
  await pg.keyboard.press("ArrowRight"); await pg.keyboard.type(" × 2");
  ok(await marked() === "V = √[10] × 2", "→ steps out of the root, so the rest goes after it", await marked());
  console.log("Maths working");
  await pg.waitForTimeout(150);
  const gh = await pg.evaluate(() => { const g = document.querySelector(".mghost"); return g && !g.hidden ? g.firstChild.textContent : null; });
  ok(gh === " = 6.32", "a sum shows a faint = answer (to 3 s.f. when the data are whole numbers)", gh);
  await pg.keyboard.press("Tab");
  ok(await plainVal() === "V = √10 × 2 = 6.32", "Tab writes it in", await plainVal());
  await pg.keyboard.press("Enter"); await pg.keyboard.type("{frac"); await pg.keyboard.type("12"); await pg.keyboard.press("ArrowDown"); await pg.keyboard.type("5"); await pg.keyboard.press("ArrowRight"); await pg.keyboard.type(" + 1 =");
  await pg.waitForTimeout(150); await pg.keyboard.press("Tab");
  ok((await plainVal()).endsWith("\n¹²⁄₅ + 1 = 3.4"), "fractions: top, ↓ to the bottom, → out; and they add up", await plainVal());
  await pg.keyboard.press("Enter"); await pg.keyboard.type("I = 1.4/150"); await pg.waitForTimeout(150);
  const sfg = await pg.evaluate(() => { const g = document.querySelector(".mghost"); return g && !g.hidden ? g.textContent : null; });
  ok(sfg === " = 9.3×10⁻³tab2 s.f.", "answers go to the fewest significant figures in the data, in standard form when small", sfg);
  await pg.keyboard.press("Tab"); await pg.keyboard.type(" so Q = ans × 1000 ="); await pg.waitForTimeout(150); await pg.keyboard.press("Tab");
  ok((await plainVal()).endsWith("I = 1.4/150 = 9.3×10⁻³ so Q = ans × 1000 = 9.3"), "ans is the last answer in the box (at its full value)", (await plainVal()).split("\n").pop());
  for (const t of ["pages 3-5", "on 12/05/2024", "at 10:30", "question 4", "x = 2"]) {
    await pg.keyboard.press("Enter"); await pg.keyboard.type(t); await pg.waitForTimeout(120);
    ok(await pg.evaluate(() => { const g = document.querySelector(".mghost"); return !g || g.hidden; }), `no suggestion for "${t}"`);
  }
  await pg.keyboard.press("Enter"); await pg.keyboard.type("{sqrt"); await pg.keyboard.type("9"); await pg.keyboard.press("ArrowRight");
  await pg.keyboard.press("Backspace"); await pg.keyboard.press("Backspace"); await pg.keyboard.press("Backspace");
  ok(!(await plainVal()).split("\n").pop(), "Backspace steps into a root, then clears it");
  ok(await pg.evaluate(() => { const r = doc.pages[1].regions.find(r => r.kind === "lines"); return !r.code; }), "maths working never flips the box into code mode");
  await pg.keyboard.press("Escape");

  console.log("Tick tool");
  await pg.evaluate(() => { $("#pages").scrollTop = 0; }); await pg.waitForTimeout(300);
  await pg.keyboard.press("k");
  if (process.env.DBG) console.log("tick state", await pg.evaluate(() => ({ tool, active: document.activeElement.tagName + "." + document.activeElement.className, ghost: !!document.querySelector(".mghost:not([hidden])") })));
  const tk = await pg.evaluate(() => { const r = views[0].el.getBoundingClientRect(); return { x: r.left + 150 * zoom, y: r.top + 330 * zoom }; });
  const shape = async key => { await pg.evaluate(k => { doc.font = { key: k, auto: false }; }, key); await pg.mouse.click(tk.x, tk.y); return pg.evaluate(() => { const s = doc.strokes[0][doc.strokes[0].length - 1]; return { c: s.c, n: s.pts.length, sh: !!s.sh }; }); };
  const th = await shape("hand"), ta2 = await shape("arial");
  ok(th.c === "#14873a" && th.n > 10 && !th.sh, "a handwriting tick is a curved, teacher-style flick", th);
  ok(ta2.c === "#14873a" && ta2.n === 3 && ta2.sh, "a clean font gets a crisp geometric tick", ta2);
  await pg.keyboard.press("Control+z"); await pg.keyboard.press("Control+z");
  ok(await pg.evaluate(() => !(doc.strokes[0] || []).some(s => s.c === "#14873a")), "ticks undo like any ink");
  await pg.evaluate(() => { doc.font = { key: "clear", auto: false }; });
  await pg.keyboard.press("t");

  console.log("Shapes");
  await pg.keyboard.press("u"); await pg.keyboard.press("Escape");
  const sp = await pg.evaluate(() => { const r = views[0].el.getBoundingClientRect(); return { x: r.left, y: r.top, z: zoom }; });
  const n0s = await pg.evaluate(() => (doc.strokes[0] || []).length);
  await pg.mouse.move(sp.x + 100 * sp.z, sp.y + 300 * sp.z); await pg.mouse.down(); await pg.mouse.move(sp.x + 150 * sp.z, sp.y + 346 * sp.z, { steps: 6 });
  const lab = await pg.evaluate(() => (document.querySelector(".geotag:not([hidden])") || {}).textContent || "");
  await pg.mouse.up();
  const sq = await pg.evaluate(() => { const s = doc.strokes[0][doc.strokes[0].length - 1]; const xs = s.pts.map(q => q[0]), ys = s.pts.map(q => q[1]); return { n: s.pts.length, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), sh: !!s.sh }; });
  ok(/square ✓/.test(lab) && Math.abs(sq.w - sq.h) < 0.01 && sq.sh, "a nearly-square rectangle snaps to a square (and says so)", { lab, sq });
  ok(await pg.evaluate(n => doc.strokes[0].length === n + 1, n0s), "and it's added as one stroke");
  await pg.keyboard.press("Control+z");
  await pg.keyboard.press("t");

  console.log("Erasers");
  await pg.keyboard.press("p");
  const ep = await pg.evaluate(() => { const r = views[0].el.getBoundingClientRect(); return { x: r.left, y: r.top, z: zoom }; });
  await pg.mouse.move(ep.x + 80 * ep.z, ep.y + 330 * ep.z); await pg.mouse.down(); await pg.mouse.move(ep.x + 300 * ep.z, ep.y + 330 * ep.z, { steps: 10 }); await pg.mouse.up();
  const before0 = await pg.evaluate(() => doc.strokes[0].length);
  await pg.keyboard.press("e"); await pg.evaluate(() => Studio.setEraseMode("area"));
  await pg.mouse.move(ep.x + 190 * ep.z, ep.y + 320 * ep.z); await pg.mouse.down(); await pg.mouse.move(ep.x + 190 * ep.z, ep.y + 340 * ep.z, { steps: 4 }); await pg.mouse.up();
  const after0 = await pg.evaluate(() => doc.strokes[0].length);
  ok(after0 === before0 + 1, "the precise eraser cuts a line in two, rubbing out only what it touched", { before0, after0 });
  await pg.keyboard.press("Control+z");
  ok(await pg.evaluate(n => doc.strokes[0].length === n, before0), "undo puts the whole line back in one step");
  await pg.keyboard.press("e"); await pg.keyboard.press("e");
  ok(await pg.evaluate(() => Studio.eraseMode === "stroke"), "pressing E again switches to the stroke eraser");
  await pg.mouse.move(ep.x + 190 * ep.z, ep.y + 320 * ep.z); await pg.mouse.down(); await pg.mouse.move(ep.x + 190 * ep.z, ep.y + 340 * ep.z, { steps: 4 }); await pg.mouse.up();
  ok(await pg.evaluate(n => doc.strokes[0].length === n - 1, before0), "which rubs out the whole line");
  await pg.keyboard.press("t");

  console.log("Ask: agent mode");
  const ag = await pg.evaluate(async () => {
    const r = doc.pages[1].regions.find(r => r.kind === "lines"); scrollToShow(1, r); await new Promise(f => setTimeout(f, 1100));
    const sp = Ask.spacesList(); const id = Object.keys(sp.map).find(k => sp.map[k].r === r);
    const msg = { role: "assistant", text: "" };
    await Ask.agentApply(msg, JSON.stringify({ reply: "I've written it in.", actions: [{ do: "write", space: id, text: "F = ma, so force is proportional to acceleration." }] }), sp.map);
    return { onScreen: sp.text.split("ANSWER SPACES ON NEARBY")[0].includes(id + ":"), text: doc.text[r.id], reply: msg.text, undo: (msg.undo || []).length };
  });
  ok(ag.onScreen && ag.text === "F = ma, so force is proportional to acceleration." && ag.reply === "I've written it in." && ag.undo === 1, "the agent writes into the box on screen, and it can be undone", ag);

  console.log("Clicked boxes you don't use");
  await pg.evaluate(() => { $("#pages").scrollTop = 0; }); await pg.waitForTimeout(300);
  const cb = await pg.evaluate(() => { const r = views[0].el.getBoundingClientRect(); return { x: r.left + 120 * zoom, y: r.top + 600 * zoom, n: doc.pages[0].regions.length }; });
  await pg.mouse.click(cb.x, Math.min(cb.y, 860)); await pg.waitForTimeout(1500);
  const made = await pg.evaluate(n => doc.pages[0].regions.length === n + 1 && document.activeElement.classList.contains("ans"), cb.n);
  await pg.keyboard.press("Escape"); await pg.waitForTimeout(200);
  ok(made && await pg.evaluate(n => doc.pages[0].regions.length === n, cb.n), "a box made by a click is removed when you leave it without typing", made);

  console.log("Text tool: double-click and drag to search an area");
  await pg.evaluate(() => { $("#pages").scrollTop = 0; }); await pg.waitForTimeout(300);
  const before = await pg.evaluate(() => doc.pages[0].regions.length);
  const pr = await pg.evaluate(() => { const r = views[0].el.getBoundingClientRect(); return { x: r.left, y: r.top, z: zoom }; });
  const ax = pr.x + 100 * pr.z, ay = pr.y + 300 * pr.z;
  await pg.mouse.click(ax, ay); await pg.mouse.move(ax, ay); await pg.mouse.down(); await pg.mouse.move(ax + 300 * pr.z, ay + 40 * pr.z, { steps: 4 }); await pg.mouse.up();
  await pg.waitForTimeout(2000);
  ok(await pg.evaluate(b0 => doc.pages[0].regions.length > b0, before), "an empty area becomes an answer box");

  console.log("Snip and paste");
  await pg.keyboard.press("Escape"); await pg.keyboard.press("x");
  await pg.mouse.move(pr.x + 60 * pr.z, pr.y + 80 * pr.z); await pg.mouse.down(); await pg.mouse.move(pr.x + 300 * pr.z, pr.y + 160 * pr.z, { steps: 4 }); await pg.mouse.up();
  await pg.waitForSelector("#snipPill.show", { timeout: 8000 }).catch(() => {});
  ok(await pg.evaluate(() => !!document.querySelector("#snipPill.show")), "snipping offers to paste it");
  await pg.click("#snipPill .primary"); await pg.waitForTimeout(600);
  const img = await pg.evaluate(() => { const s = Object.values(doc.strokes).flat().find(s => s.t === "img"); return s && { src: s.src.slice(0, 22), sel: !!inkSel && inkSel.ids.has(s.id), tool }; });
  ok(img && img.src === "data:image/png;base64," && img.sel && img.tool === "select", "the picture is pasted, selected so it can be moved and resized", img);

  console.log("Export");
  const [dl] = await Promise.all([pg.waitForEvent("download", { timeout: 60000 }), pg.click("#exportBtn")]);
  const out = await dl.path();
  const txt = await pg.evaluate(async b64 => { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); const d = await pdfjsLib.getDocument({ data: bytes }).promise; const t = (await (await d.getPage(1)).getTextContent()).items.map(i => i.str).join(" "); const n = d.numPages; d.destroy(); return { t, n }; }, require("fs").readFileSync(out).toString("base64"));
  ok(txt.n === await n(), "the exported PDF has the added pages", txt.n);
  ok(/45 minutes/.test(txt.t), "and the changed printed text", txt.t.slice(0, 200));

  console.log("Toolbar and palette");
  await pg.keyboard.press("Control+k"); await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => $("#palDlg").open), "⌘/Ctrl+K opens the command palette");
  await pg.keyboard.type("squared"); await pg.keyboard.press("Enter");
  await pg.waitForFunction(n1 => doc.pages.length === n1 + 1, await n(), { timeout: 20000 }).then(() => ok(true, "running a command (add a squared page) works")).catch(() => ok(false, "running a command (add a squared page) works"));
  await pg.waitForTimeout(800);
  ok(await pg.evaluate(() => $("#bar").classList.contains("compact") && $("#bar").offsetHeight < 50), "the compact toolbar is one slim row");
  await pg.click("#moreBtn"); await pg.click('#morePop [data-bar="float"]'); await pg.keyboard.press("Escape"); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => !$("#bar").classList.contains("compact")), "⋯ → Floating switches to the floating bar");
  await pg.mouse.move(700, 600);
  await pg.evaluate(() => { window.__barH = $("#bar").offsetHeight; $("#pages").scrollTop = 300; }); await pg.waitForTimeout(80); await pg.evaluate(() => { $("#pages").scrollTop = 900; }); await pg.waitForTimeout(400);
  ok(await pg.evaluate(() => { const b = $("#bar"); return b.classList.contains("slim") && b.offsetHeight === window.__barH; }), "the toolbar steps back (fades) as you scroll down, without changing size", await pg.evaluate(() => [$("#bar").className, $("#bar").offsetHeight, window.__barH, document.activeElement.id || document.activeElement.className]));
  await pg.mouse.move(700, 20); await pg.waitForTimeout(400);
  ok(await pg.evaluate(() => !$("#bar").classList.contains("slim")), "and comes back when the mouse goes to the top");

  console.log("Formula sheet");
  const sheetPdf = path.join(__dirname, "../docs/examples/test-paper.pdf");          // stands in for AQA's booklet (no server here)
  await pg.route("**/api/formula-sheet*", r => r.fulfill({ status: 200, contentType: "application/pdf", body: require("fs").readFileSync(sheetPdf) }));
  ok(await pg.evaluate(() => !$("#refBtn").hidden), "a physics paper has a Formulae button");
  await pg.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); });
  await pg.keyboard.press("f"); await pg.waitForTimeout(1800);
  const rs = await pg.evaluate(() => ({ open: RefSheet.open, drawn: [...document.querySelectorAll(".refpage canvas")].filter(c => c.width > 0).length, paperRight: Math.max(...views.map(v => v.el.getBoundingClientRect().right)), paneLeft: $("#refPane").getBoundingClientRect().left }));
  ok(rs.open && rs.drawn > 0 && rs.paperRight <= rs.paneLeft + 1, "F opens it beside the paper, without covering it", rs);
  await pg.evaluate(() => RefSheet.zoomTo(RefSheet.zoom * 2)); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => parseInt($("#refZoomTxt").textContent) >= 190), "it zooms on its own");
  await pg.keyboard.press("f"); await pg.waitForTimeout(400);
  ok(await pg.evaluate(() => !RefSheet.open && $("#refPane").hidden), "and F closes it");

  console.log("Ask window");
  await pg.evaluate(() => { localStorage.removeItem("askPos"); Ask.open(); });
  const ctxTxt = await pg.evaluate(() => $("#askCtx").textContent);
  ok(/test-paper/.test(ctxTxt) && /page \d+ of/.test(ctxTxt), "it says which paper, page and question it's looking at", ctxTxt);
  const h0 = await pg.evaluate(() => { const r = $("#askHead").getBoundingClientRect(); return { x: r.left + 40, y: r.top + 12 }; });
  await pg.mouse.move(h0.x, h0.y); await pg.mouse.down(); await pg.mouse.move(h0.x - 300, h0.y + 200, { steps: 6 }); await pg.mouse.up();
  const moved = await pg.evaluate(() => JSON.parse(localStorage.getItem("askPos") || "null"));
  ok(moved && Math.abs(moved.y - (h0.y - 12 + 200)) < 30, "it can be dragged by its title bar, and stays there", moved);
  await pg.evaluate(() => Ask.close());
  // the ✨ beside a box: Ask about exactly that one
  await pg.keyboard.press("t");
  await pg.evaluate(() => { const p = doc.pages.findIndex(P => P.regions.some(r => r.kind === "lines")), r = doc.pages[p].regions.find(r => r.kind === "lines"); window.__aiR = r; scrollToShow(p, r); elFor(r).focus(); });
  await pg.waitForTimeout(1100);
  await pg.evaluate(() => { const b = $("#aiFloat").hidden ? $("#ctxAi") : $("#aiFloat"); b.click(); });
  await pg.waitForTimeout(200);
  const pin = await pg.evaluate(() => { const r = window.__aiR; return { target: Ask.target === r.id, chip: /This box/.test($("#askCtx").textContent), ctx: /ONE ANSWER SPACE IN PARTICULAR/.test(Ask.context("hint")), picked: Ask.spacesList().text.split("\n")[1].includes("THE ONE THEY PICKED") }; });
  ok(pin.target && pin.chip && pin.ctx && pin.picked, "the ✨ beside a box asks about exactly that box (and the agent works in it)", pin);
  await pg.evaluate(() => Ask.close());

  console.log("Agent: what free AIs actually send");
  const parsed = await pg.evaluate(() => ({
    block: Ask.parseAgent("REPLY: Done, I've written it in.\nWRITE S3:\nτ = RC\n= 220×10³ × 2.2×10⁻⁶\nEND"),
    bold: Ask.parseAgent("**REPLY:** Here you go\n**WRITE S2:**\nI = V/R = 1.4/150\nEND"),
    fenced: Ask.parseAgent('```json\n{"reply": "ok", "actions": [{"do": "write", "space": "S1", "text": "line one\nline two"},]}\n```'),
    latex: Ask.plainText("The resistor is $220\\text{ k}\\Omega$ and $\\tau = RC \\times 10^{-3}$, about $63\\%$ **done**"),
  }));
  ok(parsed.block && parsed.block.actions[0].space === "S3" && /220×10³/.test(parsed.block.actions[0].text) && parsed.block.reply.startsWith("Done"), "the plain WRITE … END format is understood", parsed.block);
  ok(parsed.bold && parsed.bold.actions[0].space === "S2", "even with markdown round it", parsed.bold);
  ok(parsed.fenced && parsed.fenced.actions[0].text === "line one\nline two", "and so is JSON in a code fence, with raw line breaks and a trailing comma", parsed.fenced);
  ok(parsed.latex === "The resistor is 220 kΩ and τ = RC × 10⁻³, about 63% done", "LaTeX becomes plain maths", parsed.latex);
  // a full round: type in a box, ask, the (pretend) AI answers in the block format, it goes in that box
  await pg.route("**/api/ai/chat", r => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ text: "REPLY: I've put the working in.\nWRITE " + "%ID%" + ":\nI = V/R = 1.4/150 = 9.3×10⁻³ A\nEND", provider: "test" }) }));
  const rid = await pg.evaluate(() => { const p = doc.pages.findIndex(P => P.regions.some(r => r.kind === "lines")), r = doc.pages[p].regions.filter(r => r.kind === "lines").pop(); scrollToShow(p, r); elFor(r).focus(); return r.id; });
  await pg.waitForTimeout(1100);
  const sid = await pg.evaluate(() => { Ask.setMode("agent"); const sp = Ask.spacesList(); return { id: Object.keys(sp.map).find(k => sp.map[k].r.id === document.activeElement.dataset.rid), first: sp.text.split("\n")[1] }; });
  await pg.unroute("**/api/ai/chat");
  await pg.route("**/api/ai/chat", r => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ text: "REPLY: I've put the working in.\nWRITE " + sid.id + ":\nI = V/R = 1.4/150 = 9.3×10⁻³ A\nEND", provider: "test" }) }));
  ok(/last typing in/.test(sid.first), "the box you were typing in is first in the list, marked as yours", sid.first);
  await pg.evaluate(() => { window.Sync = window.Sync || {}; Sync.__u = Sync.user; Object.defineProperty(Sync, "user", { get: () => "test", configurable: true }); Ask.open(); });
  await pg.evaluate(() => Ask.send("put my working for this in the box"));
  await pg.waitForTimeout(500);
  const wrote = await pg.evaluate(id => doc.text[id], rid);
  ok(wrote === "I = V/R = 1.4/150 = 9.3×10⁻³ A", "the agent's answer goes into that box", wrote);
  await pg.evaluate(() => Ask.close());

  const ao = await pg.evaluate(() => {
    const chatty = "Here are the completed values for the table using C = (A × ε₀ × εr) ÷ d, broken down row by row:\n• Row 1: C = (2.7×10⁻⁵ × 8.85×10⁻¹² × 86) ÷ 0.003 = 6.8×10⁻¹² F\nWhat is the maximum value on your charging graph?";
    const r = { kind: "lines", x0: 70, x1: 520, ys: [100, 126], sp: 26 };
    return { only: Ask.answerOnly(chatty), room: Ask.roomOf(r), fit: Ask.fitRoom(Array(80).fill("word").join(" "), r).split(/\s+/).length };
  });
  ok(ao.only === "Row 1: C = (2.7×10⁻⁵ × 8.85×10⁻¹² × 86) ÷ 0.003 = 6.8×10⁻¹² F", "Put answer in box keeps the working, not the AI's chat or its question back", ao.only);
  ok(ao.room >= 20 && ao.room <= 34 && ao.fit <= Math.ceil(ao.room * 1.35), "it knows roughly how much fits, and doesn't overfill the box", ao);

  console.log("Answer lines beside a diagram");
  const pg2 = await ctx.newPage();
  await pg2.goto(URL_); await pg2.setInputFiles("#file", path.join(__dirname, "../docs/examples/diagram-lines.pdf"));
  await pg2.waitForSelector("#editor:not([hidden])", { timeout: 60000 }); await pg2.waitForTimeout(800);
  const dr = await pg2.evaluate(() => doc.pages[0].regions.map(r => [r.kind, (r.ys || []).length]));
  ok(dr.length === 1 && dr[0][0] === "lines" && dr[0][1] === 6, "six lines beside a circuit are one answer space (the diagram isn't a label, its wires aren't lines)", dr);
  const oj = await pg2.evaluate(() => {
    const L = (x0, ys) => ({ kind: "lines", x0, x1: 555, ys, sp: 34 });
    const split = [L(60, [140]), L(330, [150, 184]), L(330, [218]), L(330, [252, 286, 320])], joined = [L(330, [150, 184, 218, 252, 286, 320])];
    return { join: onlyJoins(split, joined), manual: onlyJoins([...split, { kind: "box", x0: 60, x1: 200, y0: 400, y1: 460 }], joined), same: onlyJoins(joined, joined) };
  });
  ok(oj.join && !oj.manual && !oj.same, "an already-opened paper is fixed only when lines just join up (a box you added by hand keeps the page as it was)", oj);
  await pg2.close();

  ok(!errs.length, "no page errors", errs);
  await b.close();
  console.log(fails ? `\n${fails} check(s) failed` : "\nAll checks passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
