// ask.js — ✨ Ask: questions while you work, answered by the same free AIs as Mark with AI (src/ai.js, mode "help").
// Each question goes with: where you are (the question you're on: its printed text, what you've written, and a
// picture of it), an index of the whole paper (each question's page and opening words), and the lines of the paper
// that have the words you asked about, so "which page is the electric fields question on?" can be answered.
// Page numbers in replies are links that take you there.
"use strict";
const Ask = window.Ask = (() => {
  const chats = new Map();      // paper id → [{ role, text, by }]
  const html = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const STOP = new Set("a an the and or of to in on at for is are was were be by it its this that which what where when who how why with from as into do does did i me my you your can could would should will page pages question questions part about find show tell".split(" "));

  const lineText = p => (window.Find ? Find.lines(p) : []).map(L => ({ y: L.y, s: L.s }));
  // where you are: the answer you're in, or a third of the way down the screen
  function here() {
    const a = document.activeElement;
    if (a && a.classList && a.classList.contains("ans") && a.dataset.rid) { const r = findRegion(a.dataset.rid), p = r ? pageOfRegion(r) : -1; if (p >= 0) return { p, y: r.y0 + 2 }; }
    const host = $("#pages"), p = currentPage(), v = views[p];
    const d = (host.scrollTop + host.clientHeight / 3 - pageTop(p)) / zoom;
    return { p, y: clamp(src(p, d), 0, doc.pages[p].h), v };
  }
  // the question at a spot: from its number to the next question's (it may run over pages)
  function questionAt(p, y) {
    const idx = labelIndex();
    const before = (e) => e.p < p || (e.p === p && e.y <= y + 4);
    let i = -1; idx.forEach((e, k) => { if (before(e)) i = k; });
    if (i < 0) return { label: "", p0: p, y0: 0, p1: p, y1: doc.pages[p].h };
    // from the whole question's number (not just this part), to the next whole question
    const q = idx[i].q; let s = i; while (s > 0 && idx[s - 1].q === q) s--;
    let e = i + 1; while (e < idx.length && idx[e].q === q) e++;
    const end = idx[e];
    // a question runs to the next one, but never more than 3 pages from where you are
    const p0 = Math.max(idx[s].p, p - 2), p1 = Math.min(end ? end.p : doc.pages.length - 1, p + 2);
    return { label: idx[i].label, q, p0, y0: p0 === idx[s].p ? idx[s].y - 4 : 0, p1, y1: end && p1 === end.p ? end.y - 2 : Infinity };
  }
  function printedBetween(Q, max = 5000) {
    let out = "";
    for (let p = Q.p0; p <= Q.p1 && p < doc.pages.length && out.length < max; p++) {
      for (const L of lineText(p)) { if ((p === Q.p0 && L.y < Q.y0) || (p === Q.p1 && L.y > Q.y1)) continue; out += L.s + "\n"; }
      if (p < Q.p1) out += `[page ${p + 2}]\n`;
    }
    return out.slice(0, max);
  }
  function answersBetween(Q) {
    const out = [], idx = labelIndex();
    for (let p = Q.p0; p <= Q.p1 && p < doc.pages.length; p++) for (const r of doc.pages[p].regions || []) {
      const yy = r.y0; if ((p === Q.p0 && yy < Q.y0) || (p === Q.p1 && yy > Q.y1)) continue;
      const lab = labelAt(idx, p, yy + 6), t = doc.text[r.id];
      if (r.kind === "choice") { if (t) out.push(`${qName(lab)}: chose ${r.opt || r.L || "a box"}`); }
      else if (t && t.trim()) out.push(`${qName(lab)}: ${t.trim()}`);
    }
    const drawn = []; for (let p = Q.p0; p <= Q.p1 && p < doc.pages.length; p++) if ((doc.strokes[p] || []).length) drawn.push(p + 1);
    return out.join("\n").slice(0, 6000) + (drawn.length ? `\n(They have also written or drawn by hand on page ${drawn.join(", ")}: see the picture.)` : "");
  }
  // the whole paper in brief: each question's page and its opening words
  function paperIndex(limit = 26000) {
    const idx = labelIndex(), rows = [];
    if (idx.length) {
      const tops = idx.filter((e, i) => i === 0 || idx[i - 1].q !== e.q);
      for (let k = 0; k < tops.length; k++) {
        const e = tops[k], L = lineText(e.p).filter(l => l.y >= e.y - 4);
        rows.push({ head: `${qName(e.q)} (page ${e.p + 1})`, words: L.map(l => l.s).join(" ").replace(/\s+/g, " ") });
      }
    } else {
      doc.pages.forEach((P, p) => rows.push({ head: `Page ${p + 1}`, words: lineText(p).map(l => l.s).join(" ").replace(/\s+/g, " ") }));
    }
    let n = 160; const build = () => rows.map(r => `${r.head}: ${r.words.slice(0, n)}`).join("\n");
    let s = build(); while (s.length > limit && n > 30) { n = Math.floor(n * 0.7); s = build(); }
    return s.slice(0, limit);
  }
  // the lines of the paper that have the words they asked about, best pages first
  function searchFor(text) {
    if (!window.Find) return "";
    const words = (text.toLowerCase().match(/[a-z0-9][a-z0-9'’-]{2,}/g) || []).filter(w => !STOP.has(w));
    if (!words.length) return "";
    const phrases = [...words.slice(0, -1).map((w, i) => w + " " + words[i + 1]), ...words];
    const byPage = new Map();
    for (const ph of phrases.slice(0, 12)) for (const h of Find.search(ph).filter(h => !h.typed).slice(0, 80)) {
      const e = byPage.get(h.p) || { score: 0, hits: new Set(), lines: new Set() }; byPage.set(h.p, e);
      if (!e.hits.has(ph)) { e.hits.add(ph); e.score += ph.includes(" ") ? 3 : 1; }
      const plain = h.html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');
      if (e.lines.size < 3) e.lines.add(`${qName(labelAt(labelIndex(), h.p, h.y + 6))}: ${plain}`);
    }
    const best = [...byPage.entries()].sort((a, b) => b[1].score - a[1].score || a[0] - b[0]).slice(0, 10);
    return best.map(([p, e]) => `page ${p + 1}: ${[...e.lines].join(" | ")}`).join("\n").slice(0, 6000);
  }
  // a picture of the question you're on (as printed, with your handwriting), at most two pages of it
  async function picture(Q) {
    const parts = [], scale = 1.4;
    for (let p = Q.p0; p <= Math.min(Q.p1, Q.p0 + 1) && p < doc.pages.length; p++) {
      const P = doc.pages[p], a = p === Q.p0 ? Math.max(0, Q.y0 - 6) : 0, b = p === Q.p1 ? Math.min(P.h, Q.y1 + 4) : P.h;
      if (b - a < 20) continue;
      const ras = await pageRaster(p, scale, true);
      parts.push({ ras, a, b, w: P.w });
    }
    if (!parts.length) return null;
    const W = Math.max(...parts.map(x => x.w)), H = parts.reduce((s, x) => s + x.b - x.a, 0), k = Math.min(1, 2400 / (H * scale));
    const c = document.createElement("canvas"); c.width = Math.round(W * scale * k); c.height = Math.round(H * scale * k);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    let y = 0; for (const x of parts) { g.drawImage(x.ras, 0, x.a * scale, x.ras.width, (x.b - x.a) * scale, 0, y * scale * k, x.ras.width * k, (x.b - x.a) * scale * k); y += x.b - x.a; x.ras.width = 0; }
    const data = c.toDataURL("image/jpeg", 0.6).split(",")[1]; c.width = 0;
    return data;
  }
  let target = null;              // the answer space it's about (from the ✨ beside a box): its region id
  const targetOf = () => { if (!target) return null; const r = findRegion(target), p = r ? pageOfRegion(r) : -1; return p >= 0 ? { p, r } : null; };
  let mode = (() => { try { return localStorage.getItem("askMode") === "chat" ? "chat" : "agent"; } catch (e) { return "agent"; } })();
  // the answer space you were last typing in (opening Ask moves the cursor away, but "put it here" means that one)
  let lastBox = null;
  document.addEventListener("focusin", e => { const t = e.target; if (t && t.classList && t.classList.contains("ans") && t.dataset.rid) lastBox = { id: t.dataset.rid, at: Date.now() }; });
  const lastOf = () => { if (!lastBox || Date.now() - lastBox.at > 15 * 60e3) return null; const r = findRegion(lastBox.id), p = r ? pageOfRegion(r) : -1; return p >= 0 ? { p, r } : null; };
  // roughly how many words fit in an answer space (typed at the paper's usual size)
  function roomOf(r) {
    const perLine = Math.max(1, Math.round((r.x1 - r.x0) / 32));
    if (r.kind === "lines") return Math.max(perLine, ((r.ys || []).length || 1) * perLine);
    if (r.kind === "cell") return Math.max(1, Math.min(6, perLine));
    return Math.max(perLine, Math.floor((r.y1 - r.y0) / 17) * perLine);
  }
  // keep within the room (with some slack: the text shrinks a little to fit): whole lines, then whole words
  function fitRoom(text, r) {
    const cap = Math.ceil(roomOf(r) * 1.35), words = text.split(/\s+/).filter(Boolean);
    if (words.length <= cap) return text;
    let out = [], n = 0;
    for (const line of text.split("\n")) { const w = line.split(/\s+/).filter(Boolean).length; if (n + w > cap) { if (!out.length) out.push(line.split(/\s+/).slice(0, cap).join(" ")); break; } out.push(line); n += w; }
    return out.join("\n");
  }
  // from a chatty reply, just the answer and the working: no lead-in ("Here are the values…"), no questions back
  function answerOnly(t) {
    const blocks = parseAgent(t); if (blocks && blocks.actions && blocks.actions.length) return blocks.actions.map(a => a.text).join("\n");
    const chat = /^(here('s| is| are)|sure|great|ok(ay)?|of course|let'?s|i'?ve|i have|i'?ll|you('ve| have| can| need| want| should)?|this (is|means|shows)|that('s| is)|so,? you|remember|hope|if you|note|first,? (we|you)|now,? (we|you)|well done|good (question|start)|looking at|ah,?)\b/i;
    const lines = plainText(t).split("\n").map(l => l.replace(/^\s*[•\-*]\s+/, "").trimEnd());
    const keep = lines.filter((l, k) => {
      const s2 = l.trim(); if (!s2) return false;
      const mathy = /[=×÷√^²³⁻₀-₉]|\d\s*[a-zA-ZΩμ]{0,3}\s*$|\d[.,]\d/.test(s2);
      if (/\?\s*$/.test(s2) && !mathy) return false;                       // a question back to you
      if (chat.test(s2) && (/:\s*$/.test(s2) || !/=\s*[−\-]?\d/.test(s2))) return false;    // chat (unless it ends in a result)
      if (/:\s*$/.test(s2) && !mathy && k === 0) return false;             // "…, broken down row by row:"
      return true;
    });
    return (keep.length ? keep : lines).join("\n").trim();
  }
  function spacesList() {
    const host = $("#pages"), cur = currentPage(), map = {}, idx = labelIndex();
    const top = host.scrollTop, bottom = top + host.clientHeight;
    const onScreen = (p, r) => { const v = views[p]; if (!v || !v.visible) return false; const t = pageTop(p) + disp(p, r.y0) * zoom, b = pageTop(p) + disp(p, r.y1) * zoom; return b > top + 40 && t < bottom - 20; };
    const rows = { now: [], near: [], far: [] }; let n = 0;
    doc.pages.forEach((P, p) => (P.regions || []).filter(r => r.kind !== "choice").sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0).forEach(r => {
      const id = "S" + (++n); map[id] = { p, r };
      const lab = qName(labelAt(idx, p, r.y0 + 6)), t = (doc.text[r.id] || "").replace(/[\u2061\u2063]/g, "");
      const size = (r.kind === "lines" ? `${(r.ys || []).length || 1} printed line${(r.ys || []).length === 1 ? "" : "s"}` : r.kind === "cell" ? "a table cell" : "a box") + `, room for about ${roomOf(r)} words`;
      const picked = target === r.id, last = !target && lastBox && lastBox.id === r.id;
      const full = `${id}: ${lab}, page ${p + 1}, ${size}. Now: ${t.trim() ? JSON.stringify(t.slice(0, 400)) : "(empty)"}${picked ? "   ← THE ONE THEY PICKED: work in this space" : last ? "   ← the one they were last typing in" : ""}`;
      if (picked || last) rows.now.unshift(full);
      else if (onScreen(p, r)) rows.now.push(full);
      else if (Math.abs(p - cur) <= 2) rows.near.push(full);
      else rows.far.push(`${id}: ${lab}, page ${p + 1}${t.trim() ? " (has writing)" : ""}`);
    }));
    const far = rows.far.slice(0, 220);
    return { map, text: [
      `ANSWER SPACES ON SCREEN NOW (use these unless they mean another question):\n${rows.now.join("\n") || "(none on screen)"}`,
      rows.near.length ? `ANSWER SPACES ON NEARBY PAGES:\n${rows.near.slice(0, 120).join("\n")}` : "",
      far.length ? `OTHER ANSWER SPACES (only if they clearly mean one of these):\n${far.join("\n")}` : "",
    ].filter(Boolean).join("\n\n") };
  }
  function context(text) {
    const T = targetOf();
    const H = T ? { p: T.p, y: T.r.y0 + 2 } : here(), Q = questionAt(H.p, H.y);
    return [
      `Paper: ${doc.name} (${doc.pages.length} pages)`,
      `WHERE THE STUDENT IS NOW: page ${H.p + 1}${Q.label ? ", " + qName(Q.label) : ""}.`,
      Q.label ? `The question they're on (as printed):\n${printedBetween(Q)}` : `What's printed around there:\n${printedBetween({ p0: H.p, y0: H.y - 150, p1: H.p, y1: H.y + 300 })}`,
      `What they've written for it so far:\n${answersBetween(Q.label ? Q : { p0: H.p, y0: 0, p1: H.p, y1: Infinity }) || "(nothing yet)"}`,
      T ? `THEY'RE ASKING ABOUT ONE ANSWER SPACE IN PARTICULAR (${qName(labelAt(labelIndex(), T.p, T.r.y0 + 6))}, page ${T.p + 1}). What's in it now:\n${(doc.text[T.r.id] || "").replace(/[\u2061\u2063]/g, "").trim() || "(empty)"}` : "",
      `THE WHOLE PAPER (each question, its page, and its opening words):\n${paperIndex()}`,
      (() => { const s = searchFor(text); return s ? `WHERE THE WORDS OF THEIR MESSAGE APPEAR IN THE PAPER (best matches first):\n${s}` : ""; })(),
    ].filter(Boolean).join("\n\n");
  }

  // ---- the panel ----
  // LaTeX the AI sends anyway → plain Unicode maths; **bold**, *italic*, `code`, "- " lists → shown as such
  const SUPM = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "−": "⁻", "(": "⁽", ")": "⁾", "n": "ⁿ", "i": "ⁱ", "x": "ˣ", "y": "ʸ" };
  const SUBM = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "(": "₍", ")": "₎", "a": "ₐ", "e": "ₑ", "o": "ₒ", "x": "ₓ", "m": "ₘ", "n": "ₙ", "p": "ₚ", "s": "ₛ", "t": "ₜ", "i": "ᵢ", "r": "ᵣ", "v": "ᵥ", "k": "ₖ", "l": "ₗ", "h": "ₕ" };
  const CMDS = { Omega: "Ω", omega: "ω", mu: "μ", pi: "π", theta: "θ", lambda: "λ", Delta: "Δ", delta: "δ", times: "×", cdot: "·", div: "÷", pm: "±", approx: "≈", leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", ne: "≠", infty: "∞", rightarrow: "→", to: "→", leftarrow: "←", propto: "∝", sigma: "σ", Sigma: "Σ", rho: "ρ", alpha: "α", beta: "β", gamma: "γ", epsilon: "ε", varepsilon: "ε", phi: "φ", Phi: "Φ", tau: "τ", eta: "η", nu: "ν", circ: "°", degree: "°", prime: "′", ldots: "…", dots: "…", therefore: "∴", sqrt: "√", partial: "∂", hbar: "ħ" };
  function unLatex(s) {
    s = String(s);
    if (!/[\\$]/.test(s)) return s;
    const scr = (t, map) => [...t].every(c => map[c]) ? [...t].map(c => map[c]).join("") : null;
    let prev; do {
      prev = s;
      s = s.replace(/\\(?:text|mathrm|mathit|mathbf|operatorname|textrm)\s*\{([^{}]*)\}/g, "$1")
        .replace(/\\d?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (m, a, b) => `${/^[\w.]+$/.test(a) ? a : "(" + a + ")"}/${/^[\w.]+$/.test(b) ? b : "(" + b + ")"}`)
        .replace(/\\sqrt\s*\{([^{}]*)\}/g, (m, a) => `√${/^[\w.]+$/.test(a) ? a : "(" + a + ")"}`)
        .replace(/\^\{([^{}]*)\}/g, (m, a) => scr(a.replace(/\s/g, ""), SUPM) ?? `^(${a})`)
        .replace(/_\{([^{}]*)\}/g, (m, a) => scr(a.replace(/\s/g, ""), SUBM) ?? `_(${a})`);
    } while (s !== prev);
    return s.replace(/\\left|\\right/g, "").replace(/\\([A-Za-z]+)/g, (m, c) => CMDS[c] ?? m.slice(1))
      .replace(/\^([0-9+\-−n])/g, (m, a) => SUPM[a]).replace(/_([0-9a-z])(?![a-z])/g, (m, a) => SUBM[a] || m)
      .replace(/\\%/g, "%").replace(/\\[,;: ]/g, " ").replace(/\\\\/g, "\n").replace(/\$\$?/g, "").replace(/\\([{}_&#])/g, "$1");
  }
  const plainText = s => unLatex(s).replace(/\*\*([^*]+)\*\*/g, "$1").replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, "$1$2").replace(/`([^`]+)`/g, "$1").replace(/^#+\s*/gm, "").trim();
  const richText = s => link(html(unLatex(s))).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, "$1<i>$2</i>").replace(/`([^`]+)`/g, "<code>$1</code>").replace(/^\s*[-•]\s+/gm, "• ").replace(/^#+\s*/gm, "").replace(/\n/g, "<br>");
  function render() {
    const box = $("#askLog"); if (!box || !doc) return;
    const list = chats.get(doc.id) || [];
    box.innerHTML = list.length ? list.map((m, i) => m.thinking ? `<div class="mkmsg assistant thinking" aria-label="Thinking"><i></i><i></i><i></i></div>` : `<div class="mkmsg ${m.role}">${m.role === "assistant" ? richText(m.text) : link(html(m.text)).replace(/\n/g, "<br>")}${m.role === "assistant" && !m.done && m.text && m.text !== "…" && (targetOf() || lastOf()) ? `<div class="agentdone"><button type="button" data-put="${i}" title="Put the answer and working from this reply in the box you were working in (not the chat; you can undo it)">✍️ Put answer in box</button></div>` : ""}${m.done ? `<div class="agentdone">✍️ ${html(m.done)}${m.undo && m.undo.length ? ` <button type="button" data-undo="${i}">${m.undone ? "Redo" : "Undo"}</button>` : ""}</div>` : ""}${m.by ? `<small>${html(m.by)}</small>` : ""}</div>`).join("")
      : `<p class="note">Ask while you work: "give me a hint for this one", "is my answer right so far?", "what does 'specific heat capacity' mean?", "which page is the electric fields question on?". The question you're on (and a picture of it) goes with what you ask.</p>`;
    box.scrollTop = box.scrollHeight;
  }
  // "page 12" / "pages 12 and 13" → links to those pages
  const link = s => s.replace(/\b(pages?|p\.)\s*(\d{1,4})((?:\s*(?:,|and|&amp;|–|-|to)\s*\d{1,4})*)/gi, (all, w, n, rest) => {
    const go = x => (+x >= 1 && +x <= doc.pages.length) ? `<button type="button" class="pglink" data-p="${+x}">${x}</button>` : x;
    return `${w} ${go(n)}${rest.replace(/\d{1,4}/g, go)}`;
  });
  async function send(text) {
    text = text.trim(); if (!text || !doc) return;
    if (!(window.Sync && Sync.user)) { toast("Sign in to ask the AI.", 4000); return; }
    const list = chats.get(doc.id) || []; chats.set(doc.id, list);
    let ctx, image = null;
    try {
      ctx = context(text);
      if ($("#askPic").checked) { const H = here(), Q = questionAt(H.p, H.y); image = await picture(Q.label ? Q : { p0: H.p, y0: Math.max(0, H.y - 150), p1: H.p, y1: H.y + 350 }).catch(() => null); }
    } catch (e) { console.warn(e); ctx = ctx || `Paper: ${doc.name}`; }
    list.push({ role: "user", text }); const pending = { role: "assistant", text: "…", thinking: true }; list.push(pending); render();
    try {
      let spaces = null;
      if (mode === "agent") { spaces = spacesList(); ctx = `${ctx}\n\n${spaces.text}`; }
      const r = await Sync.api("/api/ai/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: mode === "agent" ? "agent" : "help", context: ctx, image, messages: list.filter(m => m !== pending).map(m => ({ role: m.role, text: m.text })) }) });
      const j = await r.json().catch(() => ({}));
      pending.text = j.text || j.error || (r.status === 429 ? "That's today's limit. Try again tomorrow." : "No answer just now."); pending.by = j.provider || "";
      pending.thinking = false;
      if (spaces && j.text) await agentApply(pending, j.text, spaces.map);
    } catch (e) { pending.text = e.message || "No answer just now."; }
    pending.thinking = false;
    render();
  }
  // the agent's answer: {"reply", "actions": [{do: write|append|new, space, question, text}]}
  function parseAgent(t) {
    t = String(t).replace(/\r/g, "");
    // 1. the plain block format: REPLY: … / WRITE S3: … END / APPEND S3: … END / NEW 4(b): … END
    const blocks = [...t.matchAll(/^\s*(?:\*\*)?(WRITE|APPEND|NEW)\s+(?:IN\s+|TO\s+|SPACE\s+)?([^:\n*]+?)\s*(?:\*\*)?:[ \t]*\n?([\s\S]*?)(?:^\s*END\b.*$|(?=^\s*(?:\*\*)?(?:WRITE|APPEND|NEW)\s+[^:\n]+:)|$(?![\s\S]))/gim)];
    if (blocks.length) {
      const rep = (t.match(/^\s*REPLY:\s*([\s\S]*?)(?=^\s*(?:\*\*)?(?:WRITE|APPEND|NEW)\s+[^:\n]+:)/im) || [])[1];
      return { reply: (rep || "").trim(), actions: blocks.map(b => { const kind = b[1].toLowerCase(), who = b[2].trim(); return kind === "new" ? { do: "new", question: who, text: b[3].trim() } : { do: kind, space: (who.match(/S\d+/i) || [who])[0].toUpperCase(), text: b[3].replace(/\s+$/, "") }; }) };
    }
    // 2. JSON (in a code fence or not; raw line breaks inside strings repaired; trailing commas dropped)
    const m = t.match(/\{[\s\S]*\}/);
    if (m) {
      for (const cand of [m[0], m[0].replace(/,\s*([}\]])/g, "$1").replace(/"(?:[^"\\]|\\.)*"/g, q => q.replace(/\n/g, "\\n").replace(/\t/g, "\\t"))]) {
        try { const o = JSON.parse(cand); if (o && typeof o === "object") return o; } catch (e) {}
      }
    }
    // 3. just a reply
    const rep = t.match(/^\s*REPLY:\s*([\s\S]*)$/i);
    return rep ? { reply: rep[1].trim(), actions: [] } : null;
  }
  async function agentApply(msg, raw, map) {
    const o = parseAgent(raw);
    if (!o) return;                                        // a plain reply: show it as it is
    msg.text = String(o.reply || "Done.");
    const undo = [], changed = [];
    const put = (p, r, val) => {
      const ta = elFor(r); if (!ta) return false;
      undo.push({ id: r.id, before: doc.text[r.id] || "", after: val });
      ta.value = val; ta.dispatchEvent(new Event("input", { bubbles: true })); changed.push([p, r]); return true;
    };
    for (const a of (Array.isArray(o.actions) ? o.actions : []).slice(0, 16)) {
      const text = plainText(String(a.text || "").replace(/\r/g, "")).slice(0, 4000); if (!text.trim()) continue;
      if (a.do === "write" || a.do === "append") {
        let t = map[String(a.space || "").toUpperCase()];
        if (!t && /^(this|here|it|current|picked)$/i.test(String(a.space || "").trim())) t = targetOf() || lastOf();
        if (!t) continue;
        const cur = doc.text[t.r.id] || "", add = fitRoom(text, t.r);
        put(t.p, t.r, a.do === "append" && cur.trim() ? cur.replace(/\s+$/, "") + "\n" + add : add);
      } else if (a.do === "new") {
        // a new box under that question: the first clear area below its printed words
        const e = labelIndex().find(x => qName(x.label).replace(/\s+/g, "").toLowerCase() === ("Q" + String(a.question || "").replace(/^q/i, "")).replace(/\s+/g, "").toLowerCase() || x.label === a.question);
        const H = here(), p = e ? e.p : H.p, lines = lineText(p).filter(L => !e || (L.y > e.y - 2));
        let y = e ? e.y : H.y; for (const L of lines) { if (L.y - y > 40) break; y = L.y; }
        const before = new Set(doc.pages[p].regions);
        await addSpaceAt(p, [Math.min(80, doc.pages[p].w / 3), disp(p, y + 16)]);
        const r = doc.pages[p].regions.find(x => !before.has(x));
        if (r) put(p, r, text);
      }
    }
    if (changed.length) {
      msg.undo = undo; msg.done = `Wrote in ${changed.length} answer space${changed.length === 1 ? "" : "s"}.`;
      flashRegions(changed);
      const [p, r] = changed[0]; if (!views[p] || !views[p].visible) scrollToShow(p, r);
    } else if ((o.actions || []).length) msg.done = "Nothing could be written (the spaces it named weren't found).";
  }
  function putReply(i) {
    const m = (chats.get(doc.id) || [])[i], T = targetOf() || lastOf(); if (!m || !T) return;
    const ta = elFor(T.r); if (!ta) return;
    const text = fitRoom(answerOnly(m.text), T.r), before = doc.text[T.r.id] || "", after = before.trim() ? before.replace(/\s+$/, "") + "\n" + text : text;
    ta.value = after; ta.dispatchEvent(new Event("input", { bubbles: true }));
    m.undo = [{ id: T.r.id, before, after }]; m.done = "Put in the box."; flashRegions([[T.p, T.r]]);
    if (!views[T.p] || !views[T.p].visible) scrollToShow(T.p, T.r);
    render();
  }
  function undoAgent(i) {
    const m = (chats.get(doc.id) || [])[i]; if (!m || !m.undo) return;
    const back = !m.undone;
    for (const u of back ? m.undo.slice().reverse() : m.undo) { const r = findRegion(u.id); const ta = r && elFor(r); if (!ta) continue; ta.value = back ? u.before : u.after; ta.dispatchEvent(new Event("input", { bubbles: true })); }
    m.undone = back; render();
  }
  function setMode(m) {
    mode = m === "agent" ? "agent" : "chat"; try { localStorage.setItem("askMode", mode); } catch (e) {}
    $$("#askPop .askmode button").forEach(b => { b.classList.toggle("on", b.dataset.mode === mode); b.setAttribute("aria-checked", b.dataset.mode === mode); });
    where();
    $("#askIn").placeholder = mode === "agent" ? "Tell it what to write, e.g. \"put my answer to 3b in the box: …\" or \"fill in a model answer for this\"" : "Ask about this question, or where something is in the paper…";
  }
  $$("#askPop .askmode button").forEach(b => b.onclick = () => setMode(b.dataset.mode));
  setMode(mode);
  // what it's looking at: the paper, the page and the question you're on (it's what goes with what you ask)
  function where() {
    const c = $("#askCtx"); if (!c || !doc || $("#askPop").hidden) return;
    let H, Q; try { H = here(); Q = questionAt(H.p, H.y); } catch (e) { return; }
    const T = targetOf(); if (T) { H = { p: T.p, y: T.r.y0 + 2 }; Q = questionAt(H.p, H.y); }
    c.innerHTML = `<span class="doc">${html(doc.name)}</span><span>page ${H.p + 1} of ${doc.pages.length}</span>${Q.label ? `<span>${html(qName(Q.label))}</span>` : ""}${T ? `<span class="box">✎ This box <button type="button" id="askUnpin" aria-label="Stop pointing at this box" title="Not just this box">×</button></span>` : ""}<span class="m">${mode === "agent" ? "Agent: can write in the answer spaces" : "Chat"}</span>`;
    const u = $("#askUnpin"); if (u) u.onclick = () => { target = null; where(); };
  }
  let whereT = 0; const whereSoon = () => { clearTimeout(whereT); whereT = setTimeout(where, 150); };
  $("#pages").addEventListener("scroll", whereSoon, { passive: true });
  document.addEventListener("focusin", whereSoon);
  // the window can be moved by its title bar, and stays where you put it
  const POS = "askPos";
  function place(pop) {
    const W = Math.min(400, window.innerWidth - 16); pop.style.width = W + "px";
    let saved = null; try { saved = JSON.parse(localStorage.getItem(POS) || "null"); } catch (e) {}
    if (saved) { pop.style.left = clamp(saved.x, 8, innerWidth - W - 8) + "px"; pop.style.top = clamp(saved.y, 8, innerHeight - 120) + "px"; return; }
    const a = $("#askBtn").offsetParent ? $("#askBtn") : $("#moreBtn"), r = a.getBoundingClientRect();
    pop.style.left = clamp(r.right - W, 8, window.innerWidth - W - 8) + "px"; pop.style.top = r.bottom + 6 + "px";
  }
  (() => {
    const head = $("#askHead"), pop = $("#askPop");
    head.addEventListener("pointerdown", e => {
      if (e.target.closest("button,input,select")) return;
      e.preventDefault(); head.setPointerCapture(e.pointerId); pop.classList.add("dragging");
      const r = pop.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      const mv = ev => { pop.style.left = clamp(ev.clientX - dx, 8 - r.width + 80, innerWidth - 80) + "px"; pop.style.top = clamp(ev.clientY - dy, 8, innerHeight - 60) + "px"; };
      const up = () => { head.removeEventListener("pointermove", mv); head.removeEventListener("pointerup", up); pop.classList.remove("dragging"); try { localStorage.setItem(POS, JSON.stringify({ x: parseFloat(pop.style.left), y: parseFloat(pop.style.top) })); } catch (err) {} };
      head.addEventListener("pointermove", mv); head.addEventListener("pointerup", up);
    });
    head.addEventListener("dblclick", e => { if (e.target.closest("button")) return; try { localStorage.removeItem(POS); } catch (err) {} place(pop); });
  })();
  function open() {
    if (!doc) return;
    const pop = $("#askPop"); pop.hidden = false;
    place(pop);
    render(); where();
    if (!matchMedia("(pointer: coarse)").matches) $("#askIn").focus();
  }
  function close() { $("#askPop").hidden = true; target = null; }
  // from the ✨ beside an answer space: ask about exactly that box
  function openFor(r) {
    if (!r) return; target = r.id;
    if ($("#askPop").hidden) open(); else where();
    const i = $("#askIn"); i.focus();
    if (!i.value) i.placeholder = mode === "agent" ? "What should go in this box? e.g. \"tidy my working\", \"write my answer: …\"" : "Ask about this box: a hint, is my working right, what's next…";
  }
  $("#aiFloat").addEventListener("pointerdown", e => e.preventDefault());
  $("#aiFloat").addEventListener("click", () => { if (flagFor) openFor(flagFor.r); });
  $("#askBtn").onclick = () => $("#askPop").hidden ? open() : close();
  $("#askClose").onclick = close;
  $("#askForm").addEventListener("submit", e => { e.preventDefault(); const t = $("#askIn").value; $("#askIn").value = ""; send(t); });
  $("#askIn").addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#askForm").requestSubmit(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
  });
  $("#askLog").addEventListener("click", e => { const b = e.target.closest(".pglink"); if (b) goToPage(+b.dataset.p); const u = e.target.closest("[data-undo]"); if (u) undoAgent(+u.dataset.undo); const pb = e.target.closest("[data-put]"); if (pb) putReply(+pb.dataset.put); });
  return { answerOnly, roomOf, fitRoom, parseAgent, unLatex, plainText, putReply, openFor, get target() { return target; }, open, close, send, context, here, questionAt, spacesList, agentApply, setMode, get mode() { return mode; } };
})();
