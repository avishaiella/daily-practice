import * as db from './backend.js?v=3';
import { now, nice, h, progressView, errorText } from './ui.js?v=3';

const KEY = 'exposure-draft';
const $ = id => document.getElementById(id);
const TEXTS = ['task', 'worry', 'learned'];
const SCORES = ['chance', 'severity', 'before', 'peak', 'actual'];
const PICKS = [...SCORES, 'happened'];
let step = 0, warned = false;
let user = null, pid = null, entries = [], draftId = null, busy = false;

// The personal invite arrives after the # (which browsers never send to a server) and leaves the address bar at once.
let code = /^#[a-z0-9]{20}$/.test(location.hash) ? location.hash.slice(1) : null;
if (code) history.replaceState(null, '', location.pathname);
let joining = !!code;
window.addEventListener('hashchange', () => { if (/^#[a-z0-9]{20}$/.test(location.hash)) location.reload(); });   // invite opened while the page is already open

const boxes = name => [...document.querySelectorAll(`input[name="${name}"]`)];
const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
const say = (text, bad) => { $('status').textContent = text; $('status').classList.toggle('bad', !!bad); };
const tell = (text, bad) => { $('message').textContent = text; $('message').classList.toggle('bad', !!bad); };
const view = id => {
  ['account', 'unlinked', 'home'].forEach(v => $(v).hidden = v !== id);
  document.querySelector('h1').textContent = document.title = id === 'home' ? 'תרגיל חשיפה יומי' : 'תרגול יומי';   // the sign-in page serves every tool
};

/* ---- today's exposure ---- */
function read() {
  const d = { date: $('date').value || now(), step };
  TEXTS.forEach(k => d[k] = $(k).value.trim());
  PICKS.forEach(k => d[k] = boxes(k).filter(i => i.checked).map(i => i.value));
  return d;
}
function fill(d) {
  $('date').value = d.date || now();
  TEXTS.forEach(k => $(k).value = d[k] || '');
  PICKS.forEach(k => boxes(k).forEach(i => i.checked = (d[k] || []).includes(i.value)));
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
  document.querySelectorAll('[data-show]').forEach(e => e.textContent = $(e.dataset.show).value.trim());
  $('worry-recall').hidden = !$('worry').value.trim();
  TEXTS.forEach(k => grow($(k)));
}
function go(n) { show(n); keep(); window.scrollTo(0, 0); }
// Points at unanswered questions once; a second tap continues without them.
function complete() {
  const d = read();
  const missing = [...document.querySelectorAll(`[data-step="${step}"] [data-need]`)].filter(f => !d[f.dataset.need].length);
  document.querySelectorAll('[data-need]').forEach(f => f.classList.toggle('missing', missing.includes(f)));
  if (!missing.length || warned) return true;
  warned = true;
  say('יש שאלות בלי תשובה. אפשר להשלים, או ללחוץ שוב כדי להמשיך בלעדיהן.', true);
  missing[0].scrollIntoView({ block: 'center' });
  return false;
}
// An unfinished exposure stays on this phone until it is saved, a day and a half passes, or the person signs out.
function keep() {
  try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), uid: user.uid, id: draftId, data: read() })); } catch (e) { /* storage unavailable */ }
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
  say('');
  keep();
});
$('date').addEventListener('input', () => user && keep());
// A page left open overnight: an untouched form moves to the new day.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !pid) return;
  const d = read();
  if (![...TEXTS, ...PICKS].some(k => d[k].length)) $('date').value = now();
});
$('start').onclick = () => { if (complete()) go(1); };
$('done').onclick = () => go(2);
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(+b.dataset.go));
$('clear').onclick = () => { if (confirm('להתחיל מחדש? התשובות שעוד לא נשמרו יימחקו.')) { fresh(); window.scrollTo(0, 0); } };

$('save').onclick = async () => {
  if (busy || !complete()) return;
  const d = read(), entry = { date: d.date, task: d.task, worry: d.worry, learned: d.learned, happened: d.happened[0] || '' };
  SCORES.forEach(k => entry[k] = d[k].length ? Number(d[k][0]) : null);
  busy = $('save').disabled = true; say('שומר...');
  try {
    await db.saveEntry(pid, draftId, entry);
    db.notify(pid, draftId, 'exposure');
    fresh();
    tell('החשיפה נשמרה. כל הכבוד על התרגול!');
    entries = await db.listEntries(pid).catch(() => [...entries, { ...entry, id: 'new', at: Date.now() }]);
    refresh(); tab('progress');
  } catch (e) { say('החשיפה עוד לא נשמרה. ' + errorText(e), true); }
  finally { busy = $('save').disabled = false; }
};

/* ---- home ---- */
function tab(name) {
  $('today').hidden = $('date').hidden = name !== 'today';
  $('progress').hidden = name !== 'progress';
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === name));
  if (name === 'today') TEXTS.forEach(k => grow($(k)));
  window.scrollTo(0, 0);
}
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tell(''); tab(b.dataset.tab); });
function refresh() {
  $('progress').replaceChildren(progressView(entries));
  const last = entries.at(-1);
  $('last').hidden = !last;
  if (!last) return;
  $('last').replaceChildren(h('strong', {}, 'בפעם הקודמת, ' + nice(last.date)), h('p', {}, last.task || 'חשיפה ללא תיאור',
      last.peak == null ? null : h('br'), last.peak == null ? null : `חרדה בשיא: ${last.peak}`,
      last.learned ? h('br') : null, last.learned ? `מה למדתי: ${last.learned}` : null),
    h('button', { type: 'button', className: 'small-btn', onclick: () => {
      $('task').value = last.task; $('worry').value = last.worry; ['task', 'worry'].forEach(k => grow($(k))); keep();
    } }, 'אותו תרגיל שוב'));
}

/* ---- account ---- */
function accountForm() {
  view('account');
  $('date').hidden = true;
  $('account-title').textContent = joining ? 'יצירת חשבון' : 'כניסה';
  $('account-note').textContent = joining
    ? 'התשובות שלך יישמרו, ויהיו גלויות לך ולמטפל/ת שלך. עדיף לבחור כינוי ולא שם מלא.'
    : code ? '' : 'פעם ראשונה כאן? ההרשמה היא דרך הקישור האישי שקיבלת מהמטפל/ת.';
  $('password').autocomplete = joining ? 'new-password' : 'current-password';
  $('password-note').hidden = !joining;
  $('enter').textContent = joining ? 'יצירת חשבון' : 'כניסה';
  $('switch').hidden = !code;
  $('switch').textContent = joining ? 'כבר יש לי חשבון' : 'יצירת חשבון חדש';
}
$('switch').onclick = () => { joining = !joining; tell(''); accountForm(); };
$('account').addEventListener('submit', async ev => {
  ev.preventDefault();
  const name = $('username').value.trim().toLowerCase(), pass = $('password').value;
  if (!/^[a-z0-9][a-z0-9._-]{2,19}$/.test(name)) { tell('שם המשתמש צריך להיות באנגלית, 3 עד 20 תווים, בלי רווחים.', true); return; }
  if (busy) return;
  busy = $('enter').disabled = true; tell('');
  try { await (joining ? db.signUp : db.signIn)(name, pass); $('password').value = ''; }   // onUser takes over from here
  catch (e) { tell(errorText(e), true); }
  finally { busy = $('enter').disabled = false; }
});
document.querySelectorAll('[data-out]').forEach(b => b.onclick = async () => {
  if (user && pid && read().task && !confirm('לצאת? תשובות שעוד לא נשמרו יימחקו מהטלפון.')) return;
  forget(); await db.signOut();
});

async function enter(u) {
  user = u; pid = null; entries = [];
  $('progress').replaceChildren(); $('last').replaceChildren(); $('last').hidden = true;
  if (!u) { fill({}); joining = !!code && joining; accountForm(); return; }
  try {
    if (code && !u.google) { pid = await db.claim(code, u); code = null; }
    else pid = await db.myRecord(u.uid);
  } catch (e) {
    if (e.code !== 'permission-denied') { retry(u, e); return; }
    code = null;                                   // a used or cancelled invite; an existing link may still be good
    pid = await db.myRecord(u.uid).catch(() => null);
  }
  if (user !== u) return;
  if (!pid) { $('date').hidden = true; view('unlinked'); return; }
  try {
    if (await db.myTool(u.uid) === 'thoughts') { location.replace('thoughts.html'); return; }
    entries = await db.listEntries(pid);
  } catch (e) { retry(u, e); return; }
  if (user !== u) return;
  $('who').textContent = 'שלום, ' + u.username;
  view('home'); refresh(); restore(); tab('today');
}
function retry(u, e) {
  view(null); tell(errorText(e) + ' ', true);
  $('message').append(h('button', { type: 'button', className: 'small-btn', onclick: () => { tell(''); enter(u); } }, 'ניסיון נוסף'));
}

if (db.ready) db.onUser(enter); else tell('הדף עוד לא מחובר למסד הנתונים.', true);
