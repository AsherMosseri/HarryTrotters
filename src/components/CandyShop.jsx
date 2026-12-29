import { useState } from 'react';
import { WhenSure } from './Waiting.jsx';
import { candyShelf, candyStatus, cleanPerk } from '../../functions/shared/market.js';
import { REQUESTS_TO } from '../config.js';
import { useMarket } from '../market.js';
import { coinStyled, withExact } from '../coinFormat.js';
import { Avatar, CloseIcon, Overlay, PlainName } from './common.jsx';
import { Coins } from './Coins.jsx';
import { CoinNum } from './CoinNum.jsx';
import { confirmDialog } from './Dialogs.jsx';
import { Icon } from './shell/icons.jsx';
import ServerButton from './ServerButton.jsx';
import { useEscape } from '../util.js';

// The candy shop: real candy Asher keeps at the lab. Buying is a call to the
// server (functions/market.js buy), which checks the balance and the stock
// and takes one off in the same transaction. The order waits until Asher
// hands it over (he taps Handed over, or the buyer taps I got it); if he
// cancels it, the coins come back. Only Asher stocks, prices and turns items
// on (firestore.rules); team management sees what's owed.

const OWNER_FIRST = REQUESTS_TO.split(' ')[0];
const first = (n = '') => n.split(' ')[0];
const said = (r) => [r?.note?.title, r?.note?.body].filter(Boolean).join(' ');
const dayClock = (ms) => new Date(ms).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const chip = (s) => <span className={`mk-status s-${s}`}>{candyStatus(s, OWNER_FIRST)}</span>;

export function candyOwed(purchases = []) {
  return purchases.filter((p) => p.candy && p.status === 'waiting').sort((a, b) => a.at - b.at);
}

export function CandyShelf({ actor, balance, buy, busy, onToast }) {
  const market = useMarket();
  const isOwner = !!actor.admin && actor.name === REQUESTS_TO;
  const isManager = !!actor.admin;
  const [editing, setEditing] = useState(null);
  const items = candyShelf(market.perks).filter((p) => isOwner || p.active !== false);
  const owed = candyOwed(market.purchases);
  const run = async (fn, data) => {
    const r = await market.run(fn, data);
    if (!r?.ok) onToast(said(r) || 'That didn’t go through.');
    return r;
  };
  const decide = async (p, status) => {
    if (
      status === 'cancelled' &&
      !(await confirmDialog({
        title: `Cancel ${first(p.person)}’s ${p.name.toLowerCase()}?`,
        body: withExact(`${first(p.person)} gets ${coinStyled(p.price)} coins back.`, p.price),
        okLabel: 'Cancel and refund',
        cancelLabel: 'Keep it',
        danger: true,
      }))
    )
      return;
    const r = await run('marketManage', { action: 'decide', id: p.id, status });
    if (r?.ok) onToast(status === 'handed' ? 'Marked as handed over.' : 'Canceled. The coins are back.');
  };
  const toggle = async (p) => {
    const clean = cleanPerk({ ...p, candy: true, active: p.active === false });
    try {
      await market.savePerk(p.id, clean);
    } catch (e) {
      onToast(e?.message || 'That didn’t save.');
    }
  };
  return (
    <>
      {isManager && owed.length > 0 && (
        <section className="mk-sec">
          <div className="sec-head">
            <h2>Candy owed ({owed.length})</h2>
          </div>
          <ul className="mk-list">
            {owed.map((p) => (
              <li key={p.id} className="mk-row">
                <Avatar name={p.person} size={30} />
                <span className="grow">
                  <b>
                    {p.emoji} {p.name}
                  </b>
                  <span className="muted tiny">
                    <PlainName name={p.person} /> · {dayClock(p.at)}
                  </span>
                </span>
                <span className="mk-row-btns">
                  <button className="btn small primary" onClick={() => decide(p, 'handed')}>
                    Handed over
                  </button>
                  <button className="btn small" onClick={() => decide(p, 'cancelled')}>
                    Cancel
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="mk-sec">
        <div className="sec-head">
          <h2>Candy shop</h2>
          {isOwner && (
            <button className="text-btn" onClick={() => setEditing({})}>
              <Icon name="plus" size={16} /> Add an item
            </button>
          )}
        </div>
        <p className="muted small">
          Real candy at the lab. Buy it here and {OWNER_FIRST} hands it to you.
          {isOwner && ' Items you haven’t turned on stay hidden from everyone else.'}
        </p>
        {items.length ? (
          <ul className="mk-grid cy-grid">
            {items.map((p) => {
              const item = `perk:${p.id}`;
              const out = p.stock != null && p.stock <= 0;
              const off = p.active === false;
              return (
                <li key={p.id} className={`mk-card cy-card${off ? ' off' : ''}`}>
                  <div className="cy-emoji" aria-hidden="true">
                    {p.emoji || '🍬'}
                  </div>
                  <div className="mk-card-top">
                    <b>{p.name}</b>
                    <span className="mk-price">
                      <Coins n={p.price} size={15} />
                    </span>
                  </div>
                  <p className="mk-meta tiny">
                    {[off && 'Hidden', out ? 'Out of stock' : p.stock != null ? `${p.stock} left` : isOwner && 'No limit'].filter(Boolean).join(' · ') || ' '}
                  </p>
                  <div className="mk-card-btns">
                    <ServerButton
                      className="btn small mk-buy"
                      disabled={!market.coinsOn || off || out || p.price > balance || !!busy}
                      onClick={async () => {
                        const ok = await confirmDialog({
                          title: `Buy ${p.name.toLowerCase()}?`,
                          body: withExact(`${coinStyled(p.price)} coins. ${OWNER_FIRST} hands it to you at the lab.`, p.price),
                          okLabel: 'Buy',
                        });
                        if (ok) buy(item, {}, () => onToast(`Bought. ${OWNER_FIRST} will hand it over.`));
                      }}
                    >
                      {out ? 'Out of stock' : p.price > balance ? 'Not enough coins' : busy === item ? 'Buying…' : 'Buy'}
                    </ServerButton>
                    {isOwner && (
                      <span className="mk-manage">
                        <button className="link-btn small" onClick={() => toggle(p)}>
                          {off ? 'Turn on' : 'Hide'}
                        </button>
                        <button className="link-btn small" onClick={() => setEditing(p)}>
                          Edit
                        </button>
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted"><WhenSure of="?Perks">No candy for sale right now.</WhenSure></p>
        )}
      </section>
      <YourCandy actor={actor} onToast={onToast} />
      {editing && <CandyEditor item={editing} onClose={() => setEditing(null)} onToast={onToast} />}
    </>
  );
}

// Your own candy orders, and I got it on one still waiting. Also on the Perks
// shelf for someone without 4.0 (the Candy shelf came with it): orders from
// before it was held back stay theirs to see.
export function YourCandy({ actor, onToast }) {
  const market = useMarket();
  const mine = market.purchases.filter((p) => p.candy && p.person === actor.name).sort((a, b) => b.at - a.at).slice(0, 20);
  const run = async (fn, data) => {
    const r = await market.run(fn, data);
    if (!r?.ok) onToast(said(r) || 'That didn’t go through.');
    return r;
  };
  if (!mine.length) return null;
  return (
    <section className="mk-sec">
      <div className="sec-head">
        <h2>Your candy</h2>
      </div>
      <ul className="mk-list">
        {mine.map((p) => (
          <li key={p.id} className="mk-row">
            <span className="grow">
              <b>
                {p.emoji} {p.name}
              </b>
              <span className="muted tiny">
                <CoinNum n={p.price} className="mono" /> coins · {dayClock(p.at)}
              </span>
            </span>
            {chip(p.status)}
            {p.status === 'waiting' && (
              <button className="btn small" onClick={() => run('buy', { action: 'candyGot', id: p.id })}>
                I got it
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function CandyEditor({ item, onClose, onToast }) {
  const market = useMarket();
  const isNew = !item.id;
  useEscape(onClose);
  const [f, setF] = useState({
    name: item.name || '',
    emoji: item.emoji || '🍬',
    price: item.price ?? '',
    stock: item.stock ?? '',
    active: isNew ? true : item.active !== false,
  });
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const save = async () => {
    const clean = cleanPerk({ ...f, desc: '', candy: true });
    if (clean.error) return setError(clean.error);
    try {
      // A new item gets its own id so it's a candy doc from the start.
      await market.savePerk(item.id || `candy-${Date.now().toString(36)}`, clean);
      onToast(isNew ? 'Added to the candy shop.' : 'Saved.');
      onClose();
    } catch (e) {
      setError(e?.message || 'That didn’t save.');
    }
  };
  const remove = async () => {
    if (!(await confirmDialog({ title: `Remove ${item.name.toLowerCase()}?`, body: 'Orders already made stay in the list.', okLabel: 'Remove', danger: true }))) return;
    try {
      await market.deletePerk(item.id);
      onClose();
    } catch (e) {
      setError(e?.message || 'That didn’t go through.');
    }
  };
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog mk-editor" role="dialog" aria-label={isNew ? 'Add candy' : 'Edit candy'} onClick={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <h2>{isNew ? 'Add candy' : 'Edit candy'}</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <div className="fields">
            <label className="field-label" htmlFor="cy-title">
              Candy
            </label>
            <input id="cy-title" className="input" maxLength={60} value={f.name} onChange={set('name')} placeholder="Small candy" />
            <label className="field-label" htmlFor="cy-emoji">
              Emoji
            </label>
            <input id="cy-emoji" className="input mk-num" maxLength={16} value={f.emoji} onChange={set('emoji')} />
            <label className="field-label" htmlFor="cy-price">
              Price
            </label>
            <input id="cy-price" className="input mk-num" type="number" inputMode="numeric" min={1} value={f.price} onChange={set('price')} />
            <label className="field-label" htmlFor="cy-stock">
              In stock
            </label>
            <input id="cy-stock" className="input mk-num" type="number" inputMode="numeric" min={0} value={f.stock} onChange={set('stock')} placeholder="No limit" />
            <span />
            <label className="pet-toggle">
              <input type="checkbox" checked={f.active} onChange={set('active')} /> For sale
            </label>
          </div>
          <p className="muted tiny">Leave In stock empty for no limit. Each sale takes one off; set it again to restock.</p>
          {error && <p className="danger small">{error}</p>}
          <div className="row gap mk-editor-btns">
            {!isNew && !item.seed && (
              <button className="btn danger" onClick={remove}>
                Remove
              </button>
            )}
            <span className="spacer" />
            <button className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" onClick={save}>
              {isNew ? 'Add' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
