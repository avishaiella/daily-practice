// Shared by the patient page and the therapist page: progress view, charts and PDF.
export const now = (d = new Date()) => {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
};
export const nice = s => s.split('-').reverse().map(Number).join('.');
const short = s => s.split('-').slice(1).reverse().map(Number).join('.');

// Builds an element. Text is always set as text, never as markup.
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k in e) e[k] = v; else e.setAttribute(k, v);
  e.append(...kids.filter(k => k != null));
  return e;
}
function s(tag, attrs, text) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
}

const BEFORE = '#00918b', AFTER = '#c2571a';

// Two measures on one 0-100 scale, one step per exposure, oldest on the left.
function chart(title, entries, series) {
  const W = 340, H = 176, L = 30, R = 34, T = 12, B = 26;
  const x = i => L + (W - L - R) * (entries.length === 1 ? .5 : i / (entries.length - 1));
  const y = v => T + (H - T - B) * (1 - v / 100);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: 0,
    'aria-label': title + '. כל הערכים מופיעים גם ברשימת החשיפות.' });
  [0, 50, 100].forEach(v => {
    svg.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: '#dfe7e6' }));
    svg.append(s('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, v));
  });
  svg.append(s('text', { x: x(0), y: H - 6, 'text-anchor': 'middle' }, short(entries[0].date)));
  svg.append(s('text', { x: x(entries.length - 1), y: H - 6, 'text-anchor': 'middle' }, short(entries.at(-1).date)));
  const cross = s('line', { y1: T, y2: H - B, stroke: '#566668', 'stroke-dasharray': '3 3', visibility: 'hidden' });
  svg.append(cross);

  const ends = [];
  series.forEach(({ key, color }) => {
    let path = '', pen = 'M';
    entries.forEach((e, i) => { if (e[key] == null) { pen = 'M'; return; } path += `${pen}${x(i)} ${y(e[key])}`; pen = 'L'; });
    svg.append(s('path', { d: path, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round' }));
    entries.forEach((e, i) => {
      if (e[key] != null) svg.append(s('circle', { cx: x(i), cy: y(e[key]), r: entries.length > 20 ? 2.5 : 4, fill: color, stroke: '#fff', 'stroke-width': 2 }));
    });
    const last = entries.at(-1)[key];
    if (last != null) ends.push({ v: last, at: y(last) });
  });
  if (ends.length === 2 && Math.abs(ends[0].at - ends[1].at) < 13) {
    if (ends[0].v === ends[1].v) ends.pop();
    else { const mid = (ends[0].at + ends[1].at) / 2, up = ends[0].at < ends[1].at ? 0 : 1; ends[up].at = mid - 7; ends[1 - up].at = mid + 7; }
  }
  ends.forEach(e => svg.append(s('text', { x: W - R + 8, y: e.at + 4, class: 'val' }, e.v)));

  const readout = h('p', { className: 'readout' });
  let at = entries.length - 1;
  function pick(i, mark = true) {
    at = Math.max(0, Math.min(entries.length - 1, i));
    const e = entries[at];
    readout.textContent = nice(e.date) + ' · ' + series.map(q => `${q.name}: ${e[q.key] ?? 'לא צוין'}`).join(' · ');
    if (mark) { cross.setAttribute('x1', x(at)); cross.setAttribute('x2', x(at)); cross.setAttribute('visibility', 'visible'); }
  }
  const point = ev => {
    const box = svg.getBoundingClientRect(), px = (ev.clientX - box.left) / box.width * W;
    pick(Math.round((px - L) / (W - L - R) * (entries.length - 1)));
  };
  svg.addEventListener('pointerdown', point);
  svg.addEventListener('pointermove', point);
  svg.addEventListener('keydown', ev => {
    if (ev.key === 'ArrowLeft') pick(at - 1); else if (ev.key === 'ArrowRight') pick(at + 1); else return;
    ev.preventDefault();
  });
  pick(at, false);
  return h('section', { className: 'card chart' }, h('h3', {}, title),
    h('div', { className: 'legend' }, ...series.map(q => {
      const key = h('i'); key.style.background = q.color; return h('span', {}, key, q.name);
    })), svg, readout);
}

function changeText(entries) {
  const [a, b] = entries.filter(e => e.peak != null).slice(-2);
  if (!b) return null;
  const d = b.peak - a.peak;
  return `בפעם האחרונה החרדה בשיא הייתה ${b.peak}, ` + (d === 0 ? 'כמו בפעם שלפניה.' : `${d < 0 ? 'נמוכה' : 'גבוהה'} ב-${Math.abs(d)} מהפעם שלפניה.`);
}

export function entryView(e, { onDelete } = {}) {
  const n = v => v == null ? '' : v + ' מתוך 100';
  const rows = [
    ['מה חששתי שיקרה', e.worry], ['כמה סביר שזה יקרה', n(e.chance)], ['כמה חמור זה יהיה', n(e.severity)], ['חרדה לפני', n(e.before)],
    ['חרדה בשיא', n(e.peak)], ['האם זה קרה', e.happened], ['כמה חמור זה היה', n(e.actual)], ['מה למדתי', e.learned]
  ];
  const actions = h('div', { className: 'row' }, h('button', { type: 'button', className: 'small-btn', onclick: () => sharePdf(e) }, 'PDF'));
  if (onDelete) actions.append(h('button', { type: 'button', className: 'small-btn danger', onclick: () => onDelete(e) }, 'מחיקת החשיפה'));
  return h('details', { className: 'entry' },
    h('summary', {}, e.task || 'חשיפה ללא תיאור', h('br'), h('small', {}, nice(e.date) + (e.peak == null ? '' : ` · חרדה בשיא ${e.peak}`))),
    h('dl', {}, ...rows.flatMap(([q, a]) => [h('dt', {}, q), h('dd', {}, a || 'לא צוין')])), actions);
}

export function progressView(entries, options) {
  const box = h('div');
  if (!entries.length) { box.append(h('p', { className: 'card' }, 'עוד אין חשיפות שמורות. הן יופיעו כאן אחרי החשיפה הראשונה.')); return box; }
  const from = new Date(); from.setDate(from.getDate() - 6);
  const start = [from.getFullYear(), String(from.getMonth() + 1).padStart(2, '0'), String(from.getDate()).padStart(2, '0')].join('-');
  const answered = entries.filter(e => e.happened), tile = (b, t) => h('div', { className: 'tile' }, h('b', {}, b), t);
  box.append(h('div', { className: 'tiles' },
    tile(String(entries.length), 'חשיפות בסך הכול'),
    tile(String(entries.filter(e => e.date >= start && e.date <= now()).length), 'ב-7 הימים האחרונים'),
    tile(answered.length ? `${answered.filter(e => e.happened === 'לא').length} מתוך ${answered.length}` : 'אין', 'פעמים שהחשש לא קרה')));
  const change = changeText(entries);
  if (change) box.append(h('div', { className: 'card' }, h('p', { className: 'change' }, h('strong', {}, change)),
    h('p', { className: 'eg', style: 'margin:0' }, 'טבעי שהחרדה תעלה ותרד בין תרגילים. מה שחשוב הוא מה שלומדים.')));
  if (entries.length > 1) box.append(
    chart('חרדה', entries, [{ key: 'before', name: 'לפני', color: BEFORE }, { key: 'peak', name: 'בשיא', color: AFTER }]),
    chart('כמה חמור: הציפייה מול המציאות', entries, [{ key: 'severity', name: 'ציפייה', color: BEFORE }, { key: 'actual', name: 'בפועל', color: AFTER }]));
  box.append(h('section', { className: 'card' }, h('h2', {}, 'כל החשיפות'), ...[...entries].reverse().map(e => entryView(e, options))));
  return box;
}

/* ---- PDF: drawn on a canvas (so Hebrew comes out right) and wrapped as a one-page PDF ---- */
function wrap(ctx, text, width) {
  const lines = [];
  text.split('\n').forEach(par => {
    let line = '';
    par.split(/\s+/).forEach(word => {
      const joined = line ? line + ' ' + word : word;
      if (ctx.measureText(joined).width <= width) { line = joined; return; }
      if (line) lines.push(line);
      line = '';
      for (const ch of word) {
        if (ctx.measureText(line + ch).width > width) { lines.push(line); line = ''; }
        line += ch;
      }
    });
    lines.push(line);
  });
  return lines;
}
function draw({ title, date, rows }) {
  const W = 1240, M = 90, QW = 400, PAD = 24, LH = 42;
  const FONT = '-apple-system, "Arial Hebrew", "Segoe UI", Arial, sans-serif';
  const c = document.createElement('canvas'), ctx = c.getContext('2d');
  const bold = '600 28px ' + FONT, plain = '28px ' + FONT;
  const AW = W - 2 * M - QW;
  const laid = rows.map(([q, a]) => {
    if (a === undefined) return { head: q, h: 78 };
    ctx.font = bold; const ql = wrap(ctx, q, QW - 2 * PAD);
    ctx.font = plain; const al = wrap(ctx, a, AW - 2 * PAD);
    return { ql, al, h: Math.max(ql.length, al.length) * LH + 2 * PAD };
  });
  const top = 250;
  c.width = W;
  c.height = Math.max(1754, top + laid.reduce((s, r) => s + r.h, 0) + M);   // A4, longer only if the text needs it
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.direction = 'rtl'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  const R = W - M;
  ctx.fillStyle = '#1b2a2b';
  ctx.font = '700 46px ' + FONT; ctx.fillText(title, R, 120);
  ctx.font = plain; ctx.fillText('תאריך: ' + nice(date), R, 190);
  ctx.strokeStyle = '#8a9a9b'; ctx.lineWidth = 2;
  let y = top;
  laid.forEach(({ head, ql, al, h }) => {
    if (head) {
      ctx.fillStyle = '#17615f'; ctx.fillRect(M, y, W - 2 * M, h);
      ctx.fillStyle = '#fff'; ctx.font = bold; ctx.fillText(head, R - PAD, y + h / 2);
      y += h; return;
    }
    ctx.fillStyle = '#e6eeed'; ctx.fillRect(R - QW, y, QW, h);
    ctx.strokeRect(R - QW, y, QW, h); ctx.strokeRect(M, y, AW, h);
    ctx.fillStyle = '#1b2a2b';
    ctx.font = bold; ql.forEach((t, i) => ctx.fillText(t, R - PAD, y + PAD + LH * (i + .5)));
    ctx.font = plain; al.forEach((t, i) => ctx.fillText(t, R - QW - PAD, y + PAD + LH * (i + .5)));
    y += h;
  });
  return c;
}
function makePdf(canvas) {
  const jpg = atob(canvas.toDataURL('image/jpeg', .92).split(',')[1]);
  const w = 595, h = Math.round(595 * canvas.height / canvas.width);
  const content = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /I 4 0 R >> >> /Contents 5 0 R >>`,
    `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n${jpg}\nendstream`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`
  ];
  let out = '%PDF-1.4\n';
  const at = objs.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Uint8Array.from(out, ch => ch.charCodeAt(0));
}
function download(file) {
  const url = URL.createObjectURL(file), a = document.createElement('a');
  a.href = url; a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Returns false when the share sheet was closed without saving.
export async function savePdf({ title, name, date, rows }) {
  const file = new File([makePdf(draw({ title, date, rows }))], `${name} ${nice(date)}.pdf`, { type: 'application/pdf' });
  if (navigator.maxTouchPoints > 1 && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  download(file);
  return true;
}

function sharePdf(d) {
  const outOf = v => v == null ? '' : v + ' מתוך 100';
  return savePdf({ title: 'תרגיל חשיפה יומי', name: 'תרגיל חשיפה', date: d.date, rows: [
    ['לפני החשיפה'],
    ['התרגיל ומשכו', d.task],
    ['הדבר הרע שאולי יקרה', d.worry],
    ['כמה סביר שזה יקרה', outOf(d.chance)],
    ['כמה חמור זה יהיה', outOf(d.severity)],
    ['חרדה לפני שמתחילים', outOf(d.before)],
    ['אחרי החשיפה'],
    ['חרדה ברגע השיא', outOf(d.peak)],
    ['האם זה קרה', d.happened],
    ['כמה חמור זה היה בפועל', outOf(d.actual)],
    ['מה למדתי', d.learned]
  ] });
}

export function errorText(e) {
  return ({
    'auth/email-already-in-use': 'שם המשתמש הזה תפוס. אפשר לבחור שם אחר.',
    'auth/invalid-credential': 'שם המשתמש או הסיסמה לא נכונים.',
    'auth/wrong-password': 'שם המשתמש או הסיסמה לא נכונים.',
    'auth/user-not-found': 'שם המשתמש או הסיסמה לא נכונים.',
    'auth/weak-password': 'הסיסמה קצרה מדי. צריך לפחות 8 תווים.',
    'auth/password-does-not-meet-requirements': 'הסיסמה לא עומדת בדרישות. צריך לפחות 8 תווים.',
    'auth/too-many-requests': 'היו יותר מדי ניסיונות. אפשר לנסות שוב בעוד כמה דקות.',
    'auth/popup-blocked': 'הדפדפן חסם את חלון הכניסה. צריך לאשר חלונות קופצים ולנסות שוב.',
    'permission-denied': 'אין הרשאה לפעולה הזו.'
  })[e?.code] || 'אין חיבור כרגע. אפשר לנסות שוב בעוד רגע.';
}
