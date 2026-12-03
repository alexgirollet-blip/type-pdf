// pagesworker.js — rebuilds a paper's PDF with pages added, copied, moved or removed, away from the page so the
// screen never freezes. plan: one entry per page of the new paper: {from: i} keeps page i, {dup: i} copies it,
// {tpl, w, h} is a new ruled page.
importScripts("lib/pdf-lib.min.js", "templates.js");
async function build(bytes, plan) {
  const { PDFDocument } = PDFLib;
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const out = await PDFDocument.create();
  const keep = [...new Set(plan.filter(e => e.from != null).map(e => e.from))];
  const copied = keep.length ? await out.copyPages(src, keep) : [], byIdx = new Map(keep.map((i, k) => [i, copied[k]]));
  const used = new Set();
  for (const e of plan) {
    if (e.from != null) { let pg = byIdx.get(e.from); if (used.has(e.from)) [pg] = await out.copyPages(src, [e.from]); used.add(e.from); out.addPage(pg); }
    else if (e.dup != null) { const [pg] = await out.copyPages(src, [e.dup]); out.addPage(pg); }
    else { const pg = out.addPage([e.w, e.h]); TPL.toPdf(pg, e.tpl, e.w, e.h); }
  }
  const u8 = await out.save({ useObjectStreams: false });
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
}
self.onmessage = async ({ data }) => {
  try { const buf = await build(data.bytes, data.plan); self.postMessage({ id: data.id, bytes: buf }, [buf]); }
  catch (e) { self.postMessage({ id: data.id, error: String((e && e.message) || e) }); }
};
self.build = build;
