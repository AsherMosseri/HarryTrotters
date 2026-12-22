// Demo mode's Kudos (4.0): a few made-up kudos between demo teammates so the
// profiles aren't empty, and the kudos call the way functions/kudos.js
// answers it (the same checks, shared/kudos.js): one per teammate a day, 10
// a day in all, the sender or team management takes one back, and the
// teammate's notification (in the demo inbox, only for someone with 4.0 who
// hasn't switched Kudos off). No coins. Made-up people only.
import { SOON } from '../../functions/shared/v4.js';
import { teamDay } from '../../functions/shared/coins.js';
import { kudosDayId, kudosDoc, kudosId, kudosNote, removeCheck, sendCheck, sentAfter, validKudosId } from '../../functions/shared/kudos.js';

const SAMPLES = [
  // [to, from, text, hours ago]
  ['Asher Mosseri', 'Grace Molina', 'Stayed late to rewire the drivetrain so we could practice Saturday', 5],
  ['Asher Mosseri', 'Owen Parker', 'Explained the new auto to the whole programming team, super clear', 30],
  ['Asher Mosseri', 'Emma Novak', 'Brought snacks for the scrimmage and kept everyone calm', 80],
  ['Asher Mosseri', 'Lucas Hart', 'Found the loose servo wire nobody could find', 150],
  ['Leonard Brandt', 'Daniel Reyes', 'Fixed the intake jam before the meet', 3],
  ['Leonard Brandt', 'Priya Mehta', 'Taught me how to crimp connectors', 50],
  ['Grace Molina', 'Asher Mosseri', 'Built the new lift in one afternoon', 26],
  ['Emma Novak', 'Nicholas Fischer', 'Her field-centric drive code worked on the first try', 70],
  ['Owen Parker', 'Arjun Mehta', 'Labeled every battery and charger, the cart finally makes sense', 100],
];

export function seedKudos(state) {
  const now = Date.now();
  const h = 3600000;
  state.kudos = SAMPLES.map(([to, from, text, ago]) => {
    const at = now - ago * h;
    return { id: kudosId(teamDay(at), from, to), ...kudosDoc({ to, from, text, at }) };
  });
  // The newest one to the demo's owner is waiting in the bell.
  const k = state.kudos[0];
  state.inbox = [{ id: `kudos-note-${k.id}`, ...kudosNote({ id: k.id, from: k.from, to: k.to, text: k.text }), at: k.at, read: false }, ...(state.inbox || [])];
  state.kudosSeeded = 1;
}

// team(): { rename, roles, people, managers } (shared/team.js onTeam);
// notifyOn(name): their Kudos notifications aren't off.
export function demoKudos({ get, commit, uid, v4For, team, listen, notifyOn = () => true, lag = async () => {} }) {
  const note = (title, body = '') => ({ note: { title, body } });
  return {
    subscribeKudos(cb) {
      return listen(() => cb([...(get().kudos || [])].sort((a, b) => b.at - a.at)));
    },
    async kudos(req, actor) {
      await lag();
      const state = get();
      const body = req || {};
      const me = actor?.name || '';
      if (!v4For(me)) return note(SOON);
      if (body.action === 'send') {
        const now = Date.now();
        const day = teamDay(now);
        const roster = team();
        const pre = sendCheck({ me, to: String(body.to || '').slice(0, 80), text: String(body.text || '').slice(0, 2000), four: true, team: roster, sent: [] });
        if (pre.error) return note(pre.error, pre.body);
        const id = kudosId(day, me, pre.to);
        if ((state.kudos || []).some((k) => k.id === id)) return { ok: true, already: true, id };
        const days = state.kudosDays || {};
        const sent = days[kudosDayId(day, me)] || [];
        const c = sendCheck({ me, to: pre.to, text: pre.text, four: true, team: roster, sent });
        if (c.error) return note(c.error, c.body);
        const k = { id, ...kudosDoc({ to: c.to, from: me, text: c.text, at: now }) };
        state.kudos = [k, ...(state.kudos || [])];
        state.kudosDays = { ...days, [kudosDayId(day, me)]: sentAfter(sent, c.toKey) };
        if (v4For(c.to) && notifyOn(c.to)) state.inbox = [{ id: uid(), ...kudosNote({ id, from: me, to: c.to, text: c.text }), at: now, read: false }, ...(state.inbox || [])];
        commit();
        return { ok: true, id, kudos: k };
      }
      if (body.action === 'remove') {
        if (!validKudosId(body.id)) return note('Which kudos?');
        const k = (state.kudos || []).find((x) => x.id === body.id);
        if (!k) return { ok: true, already: true, id: body.id };
        const stop = removeCheck({ kudos: k, me, admin: !!actor?.admin, rename: team().rename });
        if (stop) return note(stop.error, stop.body);
        state.kudos = state.kudos.filter((x) => x.id !== body.id);
        state.inbox = (state.inbox || []).filter((n) => n.kudos !== body.id);
        commit();
        return { ok: true, id: body.id };
      }
      return note('Send or remove?');
    },
  };
}
