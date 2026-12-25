// The morning "due soon" reminders (functions/index.js dueTomorrow runs this
// at 7:30 New York time). On a team day (shared/school.js) it covers
// tomorrow, and on the last team day before a weekend, a day off or a break,
// everything due up to the next team day (shared/tasks.js dueReminderDays);
// on days the team doesn't meet there are none. Due dates never move.
// Returns the notes to send, one per person.

import { teamDay } from './shared/coins.js';
import { addDays, dueReminderDays } from './shared/tasks.js';
import { loadTeamDays } from './teamDays.js';

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "Mon, Jan 4"
const dayWords = (day) => {
  const d = new Date(`${day}T12:00:00Z`);
  return `${WEEKDAY[d.getUTCDay()]}, ${MONTH[d.getUTCMonth()]} ${d.getUTCDate()}`;
};
const clip = (s, n = 180) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export async function dueSoonNotes({ db, rename = (n) => n, now = Date.now() }) {
  await loadTeamDays(db);
  const today = teamDay(now);
  const tomorrow = addDays(today, 1);
  const days = dueReminderDays(today);
  if (!days.length) return [];
  const tasks = await db.collection('tasks').where('dueDate', 'in', days).get();
  const perPerson = new Map();
  for (const t of tasks.docs) {
    const task = t.data();
    if (task.deletedAt || task.status === 'done') continue;
    for (const name of new Set((task.assignees || []).map(rename)))
      perPerson.set(name, [...(perPerson.get(name) || []), { id: t.id, ...task }]);
  }
  const when = (day) => (day === tomorrow ? 'tomorrow' : dayWords(day));
  return [...perPerson].map(([to, list]) => {
    list.sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
    const last = list.at(-1).dueDate;
    const one = list.length === 1;
    return {
      to,
      type: 'due',
      title: one ? `Due ${when(last)}` : last === tomorrow ? `${list.length} tasks due tomorrow` : `${list.length} tasks due by ${dayWords(last)}`,
      body: clip(list.map((t) => (t.dueDate === tomorrow ? t.title || 'Untitled task' : `${t.title || 'Untitled task'} (${dayWords(t.dueDate)})`)).join(' · ')),
      open: one ? `task:${list[0].id}` : 'view:board',
      tag: `due-${tomorrow}`,
    };
  });
}
