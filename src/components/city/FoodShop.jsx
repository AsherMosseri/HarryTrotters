import { useState } from 'react';
import { useMarket } from '../../market.js';
import { useEscape } from '../../util.js';
import { CloseIcon, Overlay } from '../common.jsx';
import { Coins } from '../Coins.jsx';
import { PetItems } from '../PetItems.jsx';

// Pet City's food shop: the same pet items as Market, Pets, with the same
// server call (market.run('buy'), functions/market.js). Nothing new about
// feeding: same prices, same rules. balance is only for the "Not enough
// coins" label; the server checks the real one.
export default function FoodShop({ balance, onClose }) {
  const market = useMarket();
  useEscape(onClose);
  const list = market.petsOf(market.me);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const said = (r) => [r?.note?.title, r?.note?.body].filter(Boolean).join(' ');
  const buy = async (item, extra = {}, done) => {
    setBusy(item);
    const r = await market.run('buy', { item, ...extra });
    setBusy('');
    if (r?.ok) done?.(r);
    else setNote(said(r) || 'That didn’t go through.');
    return r;
  };
  const known = typeof balance === 'number' || typeof balance === 'bigint';
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog city-shop" role="dialog" aria-label="Food shop" onClick={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <h2>Food shop</h2>
            <span className="spacer" />
            {known && (
              <span className="city-shop-bal muted small">
                You have <Coins n={balance} size={15} />
              </span>
            )}
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          {!list.length ? (
            <p className="muted">Adopt a pet in Market, Pets, and you can feed it here.</p>
          ) : (
            <>
              {!market.coinsOn && <p className="mk-off">Jackson coins are off right now, so the shop only has extra helpings.</p>}
              <PetItems list={list} balance={known ? balance : Infinity} buy={buy} busy={busy} onToast={setNote} preview />
            </>
          )}
          {note && (
            <p className="city-shop-note small" role="status">
              {note}
            </p>
          )}
        </div>
      </div>
    </Overlay>
  );
}
