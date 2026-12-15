import * as db from './backend.js';
import { h, nice, progressView, errorText } from './ui.js';

const $ = id => document.getElementById(id);
const tell = (text, bad) => { $('message').textContent = text; $('message').classList.toggle('bad', !!bad); };
let patients = [], open = null;

const link = code => new URL('./#' + code, location.href).href;
const status = p => p.invite?.claimedBy ? `שם משתמש: ${p.username || 'לא ידוע'}` : 'עוד אין חשבון';

// Runs one change, then reloads what is on screen.
async function change(action, done) {
  document.querySelectorAll('#content button').forEach(b => b.disabled = true);
  tell('');
  try { await action(); await load(); if (done) tell(done); }
  catch (e) { tell(errorText(e), true); draw(); }
}

function draw() {
  const p = patients.find(x => x.pid === open);
  $('back').hidden = !p;
  $('title').textContent = p ? p.label : 'אזור מטפל';
  $('content').replaceChildren(...(p ? person(p) : list()));
}

function list() {
  const label = h('input', { type: 'text', id: 'label', maxLength: 60, required: true });
  const form = h('form', { className: 'card', onsubmit: ev => {
    ev.preventDefault();
    if (label.value.trim()) change(() => db.addPatient(label.value.trim()), 'נוסף. הקישור האישי נמצא בתוך הכרטיס.');
  } }, h('label', { className: 'q', htmlFor: 'label' }, 'הוספת מטופל/ת'),
    h('p', { className: 'eg' }, 'כינוי או ראשי תיבות. מופיע רק אצלך.'), label,
    h('button', { className: 'small-btn', style: 'margin-top:10px' }, 'הוספה'));
  const cards = [...patients].sort((a, b) => a.label.localeCompare(b.label, 'he')).map(p => {
    const last = p.entries.at(-1);
    return h('button', { type: 'button', className: 'person', onclick: () => { open = p.pid; tell(''); draw(); window.scrollTo(0, 0); } },
      h('b', {}, p.label),
      h('small', {}, last ? `חשיפה אחרונה: ${nice(last.date)} · ${p.entries.length} בסך הכול` : 'עוד אין חשיפות'),
      h('small', {}, status(p)));
  });
  return [...cards, form];
}

function person(p) {
  const joined = !!p.invite?.claimedBy, parts = [];
  if (p.invite && !joined) {
    const url = link(p.invite.code), field = h('input', { type: 'text', readOnly: true, value: url, dir: 'ltr', onfocus: ev => ev.target.select() });
    field.setAttribute('aria-label', 'קישור אישי להרשמה');
    parts.push(h('section', { className: 'card' }, h('h2', {}, 'קישור אישי להרשמה'),
      h('p', { className: 'eg' }, 'מיועד למטופל/ת הזה בלבד, ותקף להרשמה אחת.'), field,
      h('button', { type: 'button', className: 'small-btn', style: 'margin-top:10px', onclick: async () => {
        try { await navigator.clipboard.writeText(url); tell('הקישור הועתק.'); } catch (e) { field.focus(); tell('אפשר להעתיק את הקישור מהשדה.', true); }
      } }, 'העתקת הקישור')));
  }
  parts.push(progressView(p.entries, { onDelete: e => {
    if (confirm(`למחוק לצמיתות את החשיפה מתאריך ${nice(e.date)}?`)) change(() => db.deleteEntry(p.pid, e.id), 'החשיפה נמחקה.');
  } }));
  parts.push(h('section', { className: 'card' }, h('h2', {}, 'ניהול'), h('p', { className: 'eg' }, status(p)),
    h('div', { className: 'row' },
      h('button', { type: 'button', className: 'small-btn', onclick: () => {
        if (confirm(joined ? 'ליצור קישור חדש? הגישה של החשבון הנוכחי תיפסק, והחשיפות יישמרו ויעברו לחשבון הבא.' : 'ליצור קישור חדש? הקישור הקודם יפסיק לעבוד.'))
          change(() => db.renewInvite(p.pid), 'נוצר קישור חדש.');
      } }, joined ? 'שכחו סיסמה? קישור חדש' : 'קישור חדש'),
      h('button', { type: 'button', className: 'small-btn danger', onclick: () => {
        if (confirm(`למחוק לצמיתות את ${p.label} ואת כל ${p.entries.length} החשיפות? אי אפשר לשחזר.`)) change(() => db.deletePatient(p.pid), 'הכול נמחק.');
      } }, 'מחיקת כל הנתונים'))));
  return parts;
}

async function load() { patients = await db.listPatients(); $('login').hidden = true; $('area').hidden = false; draw(); }

$('google').onclick = async () => {
  tell('');
  try { await db.signInGoogle(); }
  catch (e) { if (!['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e.code)) tell(errorText(e), true); }
};
$('back').onclick = () => { open = null; tell(''); draw(); };
$('out').onclick = () => db.signOut();

async function enter(user) {
  patients = []; open = null; $('content').replaceChildren();
  $('area').hidden = true; $('login').hidden = !!user; $('title').textContent = 'אזור מטפל';
  if (!user) return;
  try { await load(); }
  catch (e) {
    $('login').hidden = false;
    tell(e.code === 'permission-denied' ? 'לחשבון הזה אין הרשאת מטפל.' : errorText(e), true);
  }
}
if (db.ready) db.onUser(enter); else tell('הדף עוד לא מחובר למסד הנתונים.', true);
