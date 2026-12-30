import { useEffect, useState } from 'react';
import { relTime } from '../util.js';
import { Avatar } from '../components/common.jsx';
import { Quiet } from '../components/Waiting.jsx';

// Who has a password and when they last signed in. Reset asks the person
// first: a popup they have to answer on every device they're signed in on.
// Someone signed in nowhere can't be asked, so they can be reset straight away
// (they make a new password the next time they sign in).
export default function Accounts({ people, account, me }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [asking, setAsking] = useState('');
  const [note, setNote] = useState('');
  const load = () =>
    account({ action: 'list' })
      .then((r) => (setErr(''), setList(r.accounts || [])))
      .catch((e) => setErr(e?.message || String(e)));
  useEffect(() => {
    load();
    const t = setInterval(load, 15000); // see answers come in
    return () => clearInterval(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list) return err ? <p className="form-error">{err}</p> : <Quiet lines={5} />;
  const by = new Map(list.map((a) => [a.name, a]));
  const names = [...new Set([...people, ...list.map((a) => a.name)])].sort();
  const set = names.filter((n) => by.get(n)?.hasPassword).length;
  // A failed reset or cancel says so (it used to show nothing).
  const failed = (e) => setNote(`That didn’t work: ${e?.message || String(e)}`);
  const reset = (n) =>
    account({ action: 'reset', name: n })
      .then((r) => {
        setAsking('');
        setNote(
          r?.error ||
            (r?.asked
              ? `Asked ${n.split(' ')[0]} to confirm on their screen.`
              : `${n.split(' ')[0]}’s password was cleared. They’ll make a new one next time they sign in.`),
        );
        load();
      })
      .catch(failed);
  const cancelReset = (n) =>
    account({ action: 'cancelReset', name: n })
      .then((r) => {
        if (r?.error) setNote(r.error);
        load();
      })
      .catch(failed);
  // One line each: what matters most right now.
  const line = (a) => {
    if (!a?.hasPassword) return 'No password yet';
    if (a.asked) return <span className="acct-waiting">Waiting for them to confirm</span>;
    if (a.locked) return <span className="acct-locked">Locked after wrong tries</span>;
    if (a.answer && Date.now() - a.answer.at < 7 * 864e5) return a.answer.yes ? 'Made a new password' : 'Said no to the reset';
    return a.lastSignIn ? `Signed in ${relTime(a.lastSignIn)}` : `Password set ${relTime(a.setAt)}`;
  };
  return (
    <>
      <p className="ctl-lead">
        {set} of {names.length} have a password.
      </p>
      {(note || err) && (
        <p className="ctl-said" role="status">
          {note || err}
        </p>
      )}
      <div className="ctl-card">
        {names.map((n) => {
          const a = by.get(n);
          return (
            <div key={n} className="ctl-item">
              <div className="ctl-line acct-row">
                <Avatar name={n} size={32} />
                <span className="ctl-text">
                  <b>{n}</b>
                  <span className="ctl-hint">{line(a)}</span>
                </span>
                {a?.hasPassword && a.asked && (
                  <button className="btn" onClick={() => cancelReset(n)}>
                    Cancel request
                  </button>
                )}
                {/* Not your own: you change yours from your menu. */}
                {a?.hasPassword && !a.asked && n !== me && asking !== n && (
                  <button className="btn" onClick={() => setAsking(n)} aria-label={`Reset password for ${n}`}>
                    Reset
                  </button>
                )}
              </div>
              {asking === n && a?.hasPassword && !a.asked && (
                <div className="cs-reset-box ctl-ask" role="group" aria-label={`Reset ${n}’s password`}>
                  <b>Reset {n.split(' ')[0]}’s password?</b>
                  <p>
                    {a.devices ? 'They’ll get a pop-up to confirm first.' : 'They’re not signed in anywhere, so they can’t be asked first.'}
                    {a.setAt ? ` It was set ${relTime(a.setAt)}.` : ''}
                  </p>
                  <div className="row gap wrap">
                    <button className="btn danger" onClick={() => reset(n)}>
                      {a.devices ? 'Ask them' : 'Reset anyway'}
                    </button>
                    <button className="btn" onClick={() => setAsking('')}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="ctl-foot">Everyone signs in with their own password. Nobody can sign in as someone else.</p>
    </>
  );
}
