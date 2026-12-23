// Thought record page. Signing in and up happens on index.html, which sends each account to its own tool.
import * as db from './backend.js?v=3';
import { now, h, errorText } from './ui.js?v=3';
import { thoughtsView } from './thoughts-ui.js?v=3';

const KEY = 'thoughts-draft';
const $ = id => document.getElementById(id);
const TEXTS = ['event', 'thought', 'behavior', 'altThought', 'altBehavior'];
const EMOTIONS = {
  emotions: ['חרדה', 'פחד', 'מתח', 'בושה', 'אשמה', 'עצב', 'כעס', 'תסכול', 'גועל'],
  altEmotions: ['הקלה', 'רוגע', 'ביטחון', 'תקווה', 'סקרנות', 'חמלה', 'פחות חרדה', 'עדיין חרדה']
};
const PICKS = Object.keys(EMOTIONS);
const SCORES = ['belief', 'altBelief'];   // how convincing each thought is, 0-100
let step = 0, warned = false, busy = false, user = null, pid = null, entries = [], draftId = null;

PICKS.forEach(k => document.querySelector(`[data-chips="${k}"]`).append(...EMOTIONS[k].map(v =>
  h('label', {}, h('input', { type: 'checkbox', name: k, value: v }), h('span', {}, v)))));
SCORES.forEach(k => document.querySelector(`[data-scale="${k}"]`).append(...Array.from({ length: 11 }, (_, i) =>
  h('label', {}, h('input', { type: 'radio', name: k, value: i * 10 }), h('span', {}, String(i * 10))))));
const boxes = name => [...document.querySelectorAll(`input[name="${name}"]`)];
const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
const say = (text, bad) => { $('status').textContent = text; $('status').classList.toggle('bad', !!bad); };
const tell = (text, bad) => { $('message').textContent = text; $('message').classList.toggle('bad', !!bad); };

/* ---- one record ---- */
// The answers as they are saved: text, and a number (or null) for each score.
function read() {
  const d = { date: $('date').value || now() };
  TEXTS.forEach(k => d[k] = $(k).value.trim());
  PICKS.forEach(k => d[k] = [...boxes(k).filter(i => i.checked).map(i => i.value), $(k + '-other').value.trim()].filter(Boolean).join(', '));
  SCORES.forEach(k => { const on = boxes(k).find(i => i.checked); d[k] = on ? Number(on.value) : null; });
  return d;
}
const blank = v => v == null || v === '';
const empty = () => { const d = read(); return [...TEXTS, ...PICKS, ...SCORES].every(k => blank(d[k])); };
function fill(d) {
  $('date').value = d.date || now();
  TEXTS.forEach(k => $(k).value = d[k] || '');
  PICKS.forEach(k => {
    const picked = (d[k] || '').split(', ').filter(Boolean);
    boxes(k).forEach(i => i.checked = picked.includes(i.value));
    $(k + '-other').value = picked.filter(v => !EMOTIONS[k].includes(v)).join(', ');
  });
  SCORES.forEach(k => boxes(k).forEach(i => i.checked = d[k] != null && Number(i.value) === d[k]));
  show(d.step || 0);
}
function show(n) {
  step = n; warned = false; say('');
  document.querySelectorAll('[data-step]').forEach(s => s.hidden = +s.dataset.step !== n);
  [...$('steps').children].forEach((li, i) => {
    li.className = i === n ? 'on' : i < n ? 'past' : '';
    if (i === n) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
  });
  document.querySelectorAll('.missing').forEach(f => f.classList.remove('missing'));
  document.querySelectorAll('[data-show]').forEach(e => {
    e.textContent = $(e.dataset.show).value.trim();
    e.parentElement.hidden = !e.textContent;
  });
  TEXTS.forEach(k => grow($(k)));
}
function go(n) { show(n); keep(); window.scrollTo(0, 0); }
// Points at unanswered questions once; a second tap continues without them.
function complete() {
  const d = read();
  const missing = [...document.querySelectorAll(`[data-step="${step}"] [data-need]`)].filter(f => blank(d[f.dataset.need]));
  document.querySelectorAll('[data-need]').forEach(f => f.classList.toggle('missing', missing.includes(f)));
  if (!missing.length || warned) return true;
  warned = true;
  say('יש שאלות בלי תשובה. אפשר להשלים, או ללחוץ שוב כדי להמשיך בלעדיהן.', true);
  missing[0].scrollIntoView({ block: 'center' });
  return false;
}
// An unfinished record stays on this phone until it is saved, a day and a half passes, or the person signs out.
function keep() {
  try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), uid: user.uid, id: draftId, data: { ...read(), step } })); } catch (e) { /* storage unavailable */ }
}
function forget() { try { localStorage.removeItem(KEY); } catch (e) { /* storage unavailable */ } }
function fresh() { forget(); draftId = crypto.randomUUID(); fill({}); }
function restore() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* storage unavailable */ }
  if (saved && Date.now() - saved.at < 36 * 3600e3 && saved.uid === user.uid && saved.id) { draftId = saved.id; fill(saved.data); } else fresh();
}

$('form').addEventListener('submit', ev => ev.preventDefault());
$('form').addEventListener('input', ev => {
  if (ev.target.tagName === 'TEXTAREA') grow(ev.target);
  ev.target.closest('[data-need]')?.classList.remove('missing');
  say(''); keep();
});
$('date').addEventListener('input', () => user && keep());
// A page left open overnight: an untouched form moves to the new day.
document.addEventListener('visibilitychange', () => { if (!document.hidden && pid && empty()) $('date').value = now(); });
$('next').onclick = () => { if (complete()) go(1); };
$('back').onclick = () => go(0);
$('clear').onclick = () => { if (confirm('להתחיל מחדש? התשובות שעוד לא נשמרו יימחקו.')) { fresh(); window.scrollTo(0, 0); } };
$('save').onclick = async () => {
  if (busy || !complete()) return;
  const entry = read();
  if (empty()) { say('עוד אין מה לשמור. אפשר להתחיל בשאלה "מה קרה?"', true); return; }
  busy = $('save').disabled = true; say('שומר...');
  try {
    await db.saveEntry(pid, draftId, entry, 'thoughts');
    db.notify(pid, draftId, 'thoughts');
    fresh();
    tell('הרישום נשמר. כל הכבוד על התרגול!');
    entries = await db.listEntries(pid, 'thoughts').catch(() => [...entries, { ...entry, id: 'new', at: Date.now() }]);
    $('progress').replaceChildren(thoughtsView(entries)); tab('progress');
  } catch (e) { say('הרישום עוד לא נשמר. ' + errorText(e), true); }
  finally { busy = $('save').disabled = false; }
};

/* ---- page ---- */
function tab(name) {
  $('today').hidden = $('date').hidden = name !== 'today';
  $('progress').hidden = name !== 'progress';
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === name));
  if (name === 'today') TEXTS.forEach(k => grow($(k)));
  window.scrollTo(0, 0);
}
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tell(''); tab(b.dataset.tab); });
$('out').onclick = async () => {
  if (pid && !empty() && !confirm('לצאת? תשובות שעוד לא נשמרו יימחקו מהטלפון.')) return;
  forget(); await db.signOut();
};

async function enter(u) {
  user = u; pid = null; entries = [];
  $('home').hidden = true; $('progress').replaceChildren();
  if (!u) { location.replace('./'); return; }
  try {
    const id = await db.myRecord(u.uid);
    if (!id || await db.myTool(u.uid) !== 'thoughts') { location.replace('./'); return; }
    entries = await db.listEntries(id, 'thoughts');
    if (user !== u) return;
    pid = id;
  } catch (e) {
    tell(errorText(e) + ' ', true);
    $('message').append(h('button', { type: 'button', className: 'small-btn', onclick: () => { tell(''); enter(u); } }, 'ניסיון נוסף'));
    return;
  }
  $('who').textContent = 'שלום, ' + u.username;
  $('home').hidden = false;
  $('progress').replaceChildren(thoughtsView(entries)); restore(); tab('today');
}

if (db.ready) db.onUser(enter); else tell('הדף עוד לא מחובר למסד הנתונים.', true);
