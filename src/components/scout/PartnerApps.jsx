// Partner apps (4.0, the owner only): keys for another team's scouting site
// to send us the entries its owner chooses to share (functions/scoutFeed.js),
// and, per key, "Can read our scouting" with what it reads (matches and
// ratings, pit scouting, pit photos, auto paths; functions/scoutExport.js).
// A new key shows once, with Copy; after that only its first few letters.
// "Copy the docs" copies the how-to for the other owner (the same text as
// docs/scout-api.md, with YOUR_KEY in place of the key), reading included.
import { useEffect, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { CloseIcon, Overlay } from '../common.jsx';
import { confirmDialog } from '../Dialogs.jsx';
import { relTime, useEscape } from '../../util.js';
import { FUNCTIONS_REGION, firebaseConfig } from '../../config.js';
import { PARTNER_NAME_MAX, feedDocs, feedUrl } from '../../../functions/shared/scoutFeed.js';
import { exportUrl } from '../../../functions/shared/scoutExport.js';

export const FEED_URL = feedUrl(firebaseConfig.projectId, FUNCTIONS_REGION);
export const READ_URL = exportUrl(firebaseConfig.projectId, FUNCTIONS_REGION);

// What a reading key can be given, in plain words.
const SHARES = [
  ['matches', 'Matches and ratings', 'Each scouted match’s answers and stars'],
  ['pit', 'Pit scouting', 'The five pit answers'],
  ['photos', 'Pit photos', 'Links that stop working after an hour'],
  ['autos', 'Auto paths', 'The autos we drew on the field'],
];

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function PartnerApps({ api, onClose }) {
  useEscape(onClose);
  const [keys, setKeys] = useState(null);
  const [name, setName] = useState('Stallyn Scout');
  const [made, setMade] = useState(null); // { key, name }: shown this once
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const r = await api.scoutPartners('list');
    if (r?.error) setNote(r.error);
    else setKeys(r.keys || []);
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const make = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    setNote('');
    const r = await api.scoutPartners('make', { name: name.trim() });
    setBusy(false);
    if (r?.error) return setNote(r.error);
    setMade({ key: r.key, name: name.trim(), copied: '' });
    load();
  };
  const revoke = async (k) => {
    if (!(await confirmDialog({ title: `Turn off the key for ${k.name}?`, body: `Their site can’t send entries with it any more${k.canRead ? ', or read our scouting' : ''}. Entries already sent stay.`, okLabel: 'Revoke', danger: true }))) return;
    const r = await api.scoutPartners('revoke', { id: k.id });
    if (r?.error) setNote(r.error);
    load();
  };
  // Reading on or off, or what it reads. Shown at once; the server's answer wins.
  const setShare = async (k, change) => {
    if (change.canRead === true && !(await confirmDialog({ title: `Let ${k.name} read our scouting?`, body: 'Their site will see what you tick here, with the name of the teammate who scouted each entry. Our notes never leave. Teammates see a line on the scouting screens saying it’s shared.', okLabel: 'Turn on' }))) return;
    setKeys((list) => list.map((x) => (x.id === k.id ? { ...x, canRead: change.canRead ?? x.canRead, share: { ...x.share, ...(change.share || {}) } } : x)));
    setNote('');
    const r = await api.scoutPartners('share', { id: k.id, ...change });
    if (r?.error) setNote(r.error);
    load();
  };
  const copyDocs = async () => setNote((await copy(feedDocs({ url: FEED_URL, readUrl: READ_URL }))) ? 'Copied the docs. Paste them in a message to the other site’s owner.' : 'Couldn’t copy here. The same docs are in docs/scout-api.md.');
  const live = (keys || []).filter((k) => !k.revoked);
  const old = (keys || []).filter((k) => k.revoked);

  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog s2-partners" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Partner apps">
          <div className="panel-head">
            <h2>Partner apps</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted small">
            Another team’s scouting site can send us the entries its owner chooses to share. Make a key, send it with the docs to that site’s owner, and their entries show up in Scout with
            their site’s name. You can also let a key read our scouting. We never sign in to or read their site.
          </p>
          {made ? (
            <div className="s2-key-once" role="status">
              <p>
                <b>The key for {made.name}.</b> This is the only time it’s shown. Copy it now and send it privately.
              </p>
              <code className="s2-key mono">{made.key}</code>
              <div className="s2-key-btns">
                <button className="btn primary" onClick={async () => setMade({ ...made, copied: (await copy(made.key)) ? 'key' : 'fail' })}>
                  <Icon name="copy" size={16} /> {made.copied === 'key' ? 'Copied' : 'Copy key'}
                </button>
                <button className="btn" onClick={copyDocs}>
                  <Icon name="doc" size={16} /> Copy the docs
                </button>
                <button className="btn" onClick={() => setMade(null)}>
                  I saved it
                </button>
              </div>
              {made.copied === 'fail' && <p className="muted small">Couldn’t copy here: select the key and copy it by hand.</p>}
            </div>
          ) : (
            <div className="s2-key-make">
              <label className="mf-field">
                <span>Partner app’s name</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value.slice(0, PARTNER_NAME_MAX))} maxLength={PARTNER_NAME_MAX} placeholder="Stallyn Scout" onKeyDown={(e) => e.key === 'Enter' && make()} />
              </label>
              <button className="btn primary" onClick={make} disabled={!name.trim() || busy}>
                <Icon name="lock" size={16} /> {busy ? 'Making…' : 'Make a key'}
              </button>
            </div>
          )}
          {note && <p className="pm-sync-note small">{note}</p>}
          <div className="sc-sub-head">
            <h2>Keys</h2>
            <button className="text-btn small" onClick={copyDocs}>
              <Icon name="doc" size={14} /> Copy the docs
            </button>
          </div>
          {keys == null ? (
            <p className="muted small">Loading…</p>
          ) : live.length === 0 ? (
            <p className="sc-empty">No keys yet.</p>
          ) : (
            <ul className="s2-keys">
              {live.map((k) => (
                <li key={k.id} className="s2-keyrow s2-keyrow-live">
                  <div className="s2-keyrow-top">
                    <div className="grow">
                      <b>{k.name}</b>
                      <span className="muted small">
                        <span className="mono">{k.hint}…</span> · made {relTime(k.createdAt)}
                      </span>
                      <span className="muted small">
                        {k.lastUsedAt ? <>Last used {relTime(k.lastUsedAt)}</> : 'Not used yet'} · <span className="mono">{k.received}</span> {k.received === 1 ? 'entry' : 'entries'} received
                      </span>
                    </div>
                    <button className="btn danger-text" onClick={() => revoke(k)}>
                      Revoke
                    </button>
                  </div>
                  <ReadSettings k={k} onChange={(change) => setShare(k, change)} />
                </li>
              ))}
            </ul>
          )}
          {old.length > 0 && (
            <details className="s2-old-keys">
              <summary className="muted small">{old.length} turned off</summary>
              <ul className="s2-keys">
                {old.map((k) => (
                  <li key={k.id} className="s2-keyrow off">
                    <div className="grow">
                      <b>{k.name}</b>
                      <span className="muted small">
                        <span className="mono">{k.hint}…</span> · revoked {relTime(k.revokedAt)} · <span className="mono">{k.received}</span> received
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="muted tiny s2-endpoint">
            Their site sends to <span className="mono">{FEED_URL}</span>
            {live.some((k) => k.canRead) && (
              <>
                {' '}
                and reads from <span className="mono">{READ_URL}</span>
              </>
            )}
          </p>
        </div>
      </div>
    </Overlay>
  );
}

// One key's "Can read our scouting": the switch, what it reads, and its last read.
function ReadSettings({ k, onChange }) {
  const on = !!k.canRead;
  const share = k.share || {};
  return (
    <div className={`s2-read${on ? ' on' : ''}`}>
      <label className="s2-read-head">
        <span className="grow">
          <b>Can read our scouting</b>
          <span className="muted small">{on ? 'Their site can read what’s ticked below, with each scout’s name.' : 'Off: their site can only send to us.'}</span>
        </span>
        <span className="switch">
          <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange({ canRead: e.target.checked })} aria-label={`${k.name} can read our scouting`} />
          <span />
        </span>
      </label>
      {on && (
        <>
          <div className="s2-share-checks" role="group" aria-label={`What ${k.name} can read`}>
            {SHARES.map(([id, label, hint]) => {
              const disabled = id === 'photos' && !share.pit;
              return (
                <label key={id} className={disabled ? 'off' : ''}>
                  <input type="checkbox" checked={!!share[id] && !disabled} disabled={disabled} onChange={(e) => onChange({ share: { [id]: e.target.checked } })} />
                  <span>
                    {label}
                    <span className="muted small">{disabled ? 'Turn on pit scouting first' : hint}</span>
                  </span>
                </label>
              );
            })}
          </div>
          <p className="muted small s2-read-never">Only our own team’s scouting at each event. Never our notes, or anything other partners sent us.</p>
          <span className="muted small">
            {k.lastReadAt ? <>Last read {relTime(k.lastReadAt)}</> : 'Not read yet'} · <span className="mono">{k.reads || 0}</span> {k.reads === 1 ? 'read' : 'reads'} · <span className="mono">{k.sent || 0}</span> {k.sent === 1 ? 'entry' : 'entries'} sent
          </span>
        </>
      )}
    </div>
  );
}
