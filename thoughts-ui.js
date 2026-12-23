// Thought records: the list shown to the patient and to the therapist, and their PDF.
import { now, nice, h, savePdf } from './ui.js?v=3';

const outOf = v => v == null ? '' : v + ' מתוך 100';
const first = e => [['המחשבה', e.thought], ['כמה היא משכנעת', outOf(e.belief)], ['הרגש', e.emotions], ['ההתנהגות', e.behavior]];
const other = e => [['דרך נוספת לראות את זה', e.altThought], ['כמה היא משכנעת', outOf(e.altBelief)], ['הרגש', e.altEmotions], ['ההתנהגות', e.altBehavior]];
const list = rows => h('dl', {}, ...rows.flatMap(([q, a]) => [h('dt', {}, q), h('dd', {}, a || 'לא צוין')]));

function recordView(e, { onDelete } = {}) {
  const actions = h('div', { className: 'row' }, h('button', { type: 'button', className: 'small-btn', onclick: () =>
    savePdf({ title: 'ניטור מחשבות וחלופות', name: 'ניטור מחשבות', date: e.date,
      rows: [['מה קרה'], ['האירוע', e.event], ...first(e), ['מבט נוסף'], ...other(e)] }) }, 'PDF'));
  if (onDelete) actions.append(h('button', { type: 'button', className: 'small-btn danger', onclick: () => onDelete(e) }, 'מחיקת הרישום'));
  return h('details', { className: 'entry' },
    h('summary', {}, e.event || 'רישום ללא תיאור', h('br'), h('small', {}, nice(e.date) + (e.emotions ? ` · ${e.emotions}` : ''))),
    h('h3', {}, 'מה עלה באותו רגע'), list(first(e)),
    h('h3', {}, 'מבט נוסף'), list(other(e)), actions);
}

export function thoughtsView(entries, options) {
  const box = h('div');
  if (!entries.length) { box.append(h('p', { className: 'card' }, 'עוד אין רישומים שמורים. הם יופיעו כאן אחרי הרישום הראשון.')); return box; }
  const from = new Date(); from.setDate(from.getDate() - 6);
  const start = now(from), tile = (b, t) => h('div', { className: 'tile' }, h('b', {}, b), t);
  box.append(h('div', { className: 'tiles two' }, tile(String(entries.length), 'רישומים בסך הכול'),
    tile(String(entries.filter(e => e.date >= start && e.date <= now()).length), 'ב-7 הימים האחרונים')));
  box.append(h('section', { className: 'card' }, h('h2', {}, 'כל הרישומים'), ...[...entries].reverse().map(e => recordView(e, options))));
  return box;
}
