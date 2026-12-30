import { useState } from 'react';
import { Avatar, CloseIcon, Overlay, PlainName } from './common.jsx';
import { Row, Switch } from './Ads.jsx';
import { COMMANDS, GROUPS } from '../commands.js';
import { ALWAYS_ON, COIN_GROUPS, whereFor } from '../../functions/shared/commandRules.js';
import { ICON as ARCADE_ICON, LABEL as ARCADE_LABEL } from '../../functions/shared/arcade.js';
import { useEscape } from '../util.js';
import { useCoinFormat } from './CoinNum.jsx';
import { Coin } from './Coin.jsx';
import { confirmDialog } from './Dialogs.jsx';
import { WhenSure } from './Waiting.jsx';
import { Icon } from './shell/icons.jsx';
import { findCommands, houseNumbers } from '../adminPages.js';

// Asher's 🤖 Commands page: turn slash commands on and off, pick the channels
// each group works in, and see how the casino is doing. Saved to
// settings/team → commands (functions/shared/commandRules.js reads it).

const GAMES = {
  slots: ['🎰', 'Slots'],
  dice: ['🎲', 'Dice'],
  coinflip: ['🪙', 'Coin flip'],
  roulette: ['🎡', 'Roulette'],
  blackjack: ['🃏', 'Blackjack'],
  crash: ['🚀', 'Crash'],
  mines: ['💣', 'Mines'],
  highlow: ['🔼', 'High-low'],
  ...Object.fromEntries(Object.keys(ARCADE_LABEL).map((k) => [k, [ARCADE_ICON[k], ARCADE_LABEL[k]]])),
};

export default function CommandsPage({ cfg = {}, channels, bank, nameOf, lottery, onSave, onClose }) {
  // Coin amounts follow Coin numbers (Appearance).
  const f = useCoinFormat();
  // With the gold J coin after them (the one coin picture).
  const coins = (n) => (
    <>
      {f.n(n)} <Coin size={15} />
    </>
  );
  const signed = f.signed;
  useEscape(onClose);
  const [tab, setTab] = useState('on');
  const off = cfg.off || [];
  const where = (g) => whereFor(g, cfg);
  // Always save every group's channels, so nothing old is left behind.
  const save = (patch) => {
    const next = { off, where: Object.fromEntries(GROUPS.map(([g]) => [g, where(g)])), ...patch };
    onSave(next);
  };
  const setOn = (names, on) => save({ off: on ? off.filter((n) => !names.includes(n)) : [...new Set([...off, ...names])] });
  const setWhere = (g, list) => save({ where: { ...Object.fromEntries(GROUPS.map(([k]) => [k, where(k)])), [g]: list } });
  const chans = channels.filter((c) => c.id !== 'announcements');
  const h = houseNumbers(bank, nameOf);
  // 125 commands: a search box, and each group folded until you open it.
  const [q, setQ] = useState('');
  const [open, setOpen] = useState([]);
  const found = findCommands(GROUPS, COMMANDS, q);
  // A whole group off is for everyone, right away: it asks (turning on doesn't).
  const flip = async (label, names, allOn) => {
    if (allOn) {
      const ok = await confirmDialog({
        title: `Turn off all of ${label}?`,
        body: `${names.length} ${names.length === 1 ? 'command stops' : 'commands stop'} working for everyone right away. You can turn them back on here.`,
        okLabel: 'Turn all off',
        danger: true,
      });
      if (!ok) return;
    }
    setOn(names, !allOn);
  };
  const arcadeOnly = GROUPS.filter(([g]) => COIN_GROUPS.includes(g));
  const offCount = off.filter((n) => !ALWAYS_ON.includes(n)).length;

  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog ads-settings cmd-admin" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Commands">
          <div className="panel-head">
            <h2>Commands</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <div className="ads-pause">
            <div className="grow">
              <b>{offCount ? `${COMMANDS.length - offCount} of ${COMMANDS.length} commands on` : `All ${COMMANDS.length} commands on`}</b>
              <span className="muted small">Changes apply right away, for everyone.</span>
            </div>
          </div>
          <div className="segmented ads-tabs" role="tablist">
            {[
              ['on', 'On / off'],
              ['where', 'Where'],
              ['house', 'Casino'],
            ].map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                className={`plain-seg${tab === id ? ' on' : ''}`}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="ads-body">
            {tab === 'on' && (
              <>
                <input className="input cmd-find" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a command" aria-label="Find a command" />
                {found.map(({ id: g, label, list }) => {
                  const names = COMMANDS.filter((c) => c.group === g).map((c) => c.name).filter((n) => !ALWAYS_ON.includes(n));
                  const allOn = names.every((n) => !off.includes(n));
                  const offHere = names.filter((n) => off.includes(n)).length;
                  const searching = !!q.trim();
                  const shown = searching || open.includes(g);
                  return (
                    <section key={g} className="cmd-admin-group cmd-fold">
                      <div className="cmd-admin-head">
                        <button className="cmd-fold-btn" aria-expanded={shown} disabled={searching} onClick={() => setOpen(shown ? open.filter((x) => x !== g) : [...open, g])}>
                          <Icon name={shown ? 'chevronUp' : 'chevronDown'} size={16} />
                          <h4>{label}</h4>
                          <span className="muted small">
                            {searching ? `${list.length} found` : list.length}
                            {offHere > 0 && ` · ${offHere} off`}
                          </span>
                        </button>
                        {shown && !searching && names.length > 0 && (
                          <button className="link-btn small" onClick={() => flip(label, names, allOn)}>
                            {allOn ? 'Turn all off' : 'Turn all on'}
                          </button>
                        )}
                      </div>
                      {shown &&
                        list.map((c) => (
                          <div key={c.name} className={`cmd-admin-row cmd-two${off.includes(c.name) ? ' off' : ''}`}>
                            <span className="grow cmd-two-text">
                              <code>/{c.name}</code>
                              <span className="muted small">{c.desc}</span>
                            </span>
                            {ALWAYS_ON.includes(c.name) ? (
                              <span className="muted tiny">Always on</span>
                            ) : (
                              <Switch checked={!off.includes(c.name)} onChange={(v) => setOn([c.name], v)} label={`/${c.name} on`} />
                            )}
                          </div>
                        ))}
                    </section>
                  );
                })}
                {!found.length && <p className="muted small">No command matches “{q.trim()}”.</p>}
              </>
            )}

            {tab === 'where' && (
              <>
                <p className="muted small">Pick the channels each kind of command works in. Anywhere includes DMs.</p>
                {GROUPS.filter(([g]) => !COIN_GROUPS.includes(g)).map(([g, label]) => {
                  const w = where(g);
                  return (
                    <section key={g} className="cmd-admin-group">
                      <Row title={label} hint={w ? (w.length ? w.map((c) => `#${c}`).join(', ') : 'Nowhere') : 'Anywhere'}>
                        <Switch checked={!w} onChange={(v) => setWhere(g, v ? null : ['arcade'])} label={`${label} anywhere`} />
                      </Row>
                      {w && (
                        <div className="ads-people">
                          {chans.map((c) => {
                            const on = w.includes(c.id);
                            return (
                              <button
                                key={c.id}
                                className={`chip${on ? ' on' : ''}`}
                                aria-pressed={on}
                                onClick={() => setWhere(g, on ? w.filter((x) => x !== c.id) : [...w, c.id])}
                              >
                                {on ? '✓ ' : ''}#{c.name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  );
                })}
                {/* Coins and games: #arcade only, always (3.2). Nothing to switch, so not among the switches. */}
                <section className="cmd-admin-group">
                  <h4>Only in #arcade</h4>
                  <p className="muted small">Coins and games always live there.</p>
                  <ul className="cmd-plain-list">
                    {arcadeOnly.map(([g, label]) => (
                      <li key={g}>{label.replace(/ \(in #arcade\)$/, '')}</li>
                    ))}
                  </ul>
                </section>
              </>
            )}

            {tab === 'house' && (
              <>
                <div className="cmd-house">
                  <div>
                    <span className="muted small">House profit</span>
                    <b className={`cmd-big ${h.house >= 0 ? 'pos' : 'neg'}`}>{signed(h.house)} <Coin size={15} /></b>
                  </div>
                  <div>
                    <span className="muted small">Games played</span>
                    <b className="cmd-big">{h.played.toLocaleString()}</b>
                  </div>
                  <div>
                    <span className="muted small">Players won</span>
                    <b className="cmd-big">{coins(h.won)}</b>
                  </div>
                  <div>
                    <span className="muted small">Players lost</span>
                    <b className="cmd-big">{coins(h.lost)}</b>
                  </div>
                </div>
                <div className="muted small">
                  /work and /beg (and, before 3.0, /daily and game prizes) have handed out {coins(Math.max(0, h.economy))} so far.
                  {lottery?.pot ? <> The lottery pot is {coins(lottery.pot)}.</> : ''}
                </div>
                <h4>
                  By game <span className="muted small cmd-h-note">what the house made</span>
                </h4>
                {h.games.length ? (
                  <ul className="cmd-games">
                    {h.games.map((r) => (
                      <li key={r.g}>
                        <span className="cmd-games-icon" aria-hidden="true">
                          {GAMES[r.g]?.[0]}
                        </span>
                        <span className="cmd-games-text">
                          <b>{GAMES[r.g]?.[1] || r.g}</b>
                          <span className="muted small">
                            {r.played.toLocaleString('en-US')} played · paid out {f.n(r.won)} · took in {f.n(r.lost)}
                          </span>
                        </span>
                        <b className={`cmd-games-net ${r.house >= 0 ? 'pos' : 'neg'}`}>{signed(r.house)}</b>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted small"><WhenSure of="?Bank">No games yet (per-game numbers start with version 2.62).</WhenSure></p>
                )}
                <p className="muted tiny">
                  Player-vs-player bets move coins between people, so they even out; games against Trotbot count for the house.
                </p>
                <div className="cmd-house-lists">
                  {[
                    ['Biggest winners', h.winners.filter((p) => p.result > 0)],
                    ['Biggest losers', h.losers.filter((p) => p.result < 0)],
                  ].map(([title, list]) => (
                    <div key={title}>
                      <h4>{title}</h4>
                      {list.length ? (
                        <ol className="cmd-leaders">
                          {list.map((p) => (
                            <li key={p.name}>
                              <Avatar name={p.name} size={28} />
                              <span className="cmd-games-text">
                                <PlainName name={p.name} />
                                <span className="muted small">
                                  {p.played.toLocaleString('en-US')} {p.played === 1 ? 'game' : 'games'}
                                </span>
                              </span>
                              <b className={p.result >= 0 ? 'pos' : 'neg'}>{signed(p.result)}</b>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="muted small"><WhenSure of="?Bank">Nobody yet.</WhenSure></p>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </Overlay>
  );
}
