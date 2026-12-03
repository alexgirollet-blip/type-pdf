// templates.js — the ruling on pages TypePDF adds (lined, squared, dotted, graph), as simple shapes measured from the
// top-left in PDF points. The same shapes are drawn into the PDF (pagesworker.js) and straight onto the screen while
// the PDF is still being made, so a new page looks exactly the same before and after.
"use strict";
self.TPL = {
  shapes(tpl, w, h) {
    const mm = 72 / 25.4, out = [];
    const line = (x0, y0, x1, y1, t, c) => out.push({ k: "l", x0, y0, x1, y1, t, c });
    if (tpl === "lined") {
      const top = 26 * mm, sp = 8 * mm, x0 = 14 * mm, x1 = w - 14 * mm;
      for (let y = top; y < h - 16 * mm; y += sp) line(x0, y, x1, y, 0.6, [0.68, 0.74, 0.87]);
      line(26 * mm, 8 * mm, 26 * mm, h - 8 * mm, 0.6, [0.95, 0.62, 0.68]);
    } else if (tpl === "squared" || tpl === "graph") {
      const m = 12 * mm, X0 = m, X1 = w - m, Y0 = m, Y1 = h - m, step = tpl === "graph" ? mm : 5 * mm;
      const nx = Math.floor((X1 - X0) / step), ny = Math.floor((Y1 - Y0) / step), x1 = X0 + nx * step, y1 = Y0 + ny * step;
      const col = i => tpl === "graph" ? (i % 10 === 0 ? [[0.9, 0.52, 0.42], 0.7] : i % 5 === 0 ? [[0.95, 0.7, 0.62], 0.45] : [[0.98, 0.86, 0.82], 0.25]) : [[0.8, 0.84, 0.93], 0.4];
      for (let i = 0; i <= nx; i++) { const [c, t] = col(i); line(X0 + i * step, Y0, X0 + i * step, y1, t, c); }
      for (let i = 0; i <= ny; i++) { const [c, t] = col(i); line(X0, Y0 + i * step, x1, Y0 + i * step, t, c); }
    } else if (tpl === "dotted") {
      const step = 5 * mm, m = 12 * mm;
      for (let y = m; y <= h - m; y += step) for (let x = m; x <= w - m; x += step) out.push({ k: "d", x, y, r: 0.55, c: [0.58, 0.63, 0.76] });
    }
    return out;
  },
  // into a pdf-lib page (PDF y runs upwards)
  toPdf(page, tpl, w, h) {
    const { rgb } = PDFLib;
    for (const s of TPL.shapes(tpl, w, h)) {
      if (s.k === "l") page.drawLine({ start: { x: s.x0, y: h - s.y0 }, end: { x: s.x1, y: h - s.y1 }, thickness: s.t, color: rgb(...s.c) });
      else page.drawCircle({ x: s.x, y: h - s.y, size: s.r, color: rgb(...s.c) });
    }
  },
  // onto a canvas at a scale (pixels per point)
  toCanvas(ctx, tpl, w, h, k) {
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w * k, h * k);
    const css = c => `rgb(${c.map(v => Math.round(v * 255)).join(",")})`;
    for (const s of TPL.shapes(tpl, w, h)) {
      if (s.k === "l") { ctx.strokeStyle = css(s.c); ctx.lineWidth = Math.max(0.5, s.t * k); ctx.beginPath(); ctx.moveTo(s.x0 * k, s.y0 * k); ctx.lineTo(s.x1 * k, s.y1 * k); ctx.stroke(); }
      else { ctx.fillStyle = css(s.c); ctx.beginPath(); ctx.arc(s.x * k, s.y * k, Math.max(0.6, s.r * k), 0, Math.PI * 2); ctx.fill(); }
    }
  },
};
