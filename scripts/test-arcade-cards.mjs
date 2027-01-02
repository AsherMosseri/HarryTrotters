// The game cards outside and inside the Arcade (4.0, phase 2).
//
// Outside the Arcade (#arcade, for everyone without 4.0) every game card must
// look exactly as it did before the Arcade's own look: each sample card
// (arcade-cards.mjs) is rendered the way the chat renders it and compared,
// markup for markup, with arcade-cards.golden.json (made from the cards as
// they were). Inside the Arcade (ArcadeMode on) every card still renders,
// with its Arcade look.
//
// Run: node scripts/test-arcade-cards.mjs
// After a change to a chat card you meant to make: UPDATE=1 node scripts/test-arcade-cards.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { checks } from './assert.mjs';
import { NOW, ME, sampleCards } from './arcade-cards.mjs';

const { eq, ok, done } = checks();
const GOLDEN = new URL('./arcade-cards.golden.json', import.meta.url);

// One clock for every render (timers and "left" lines read it).
Date.now = () => NOW;
// new Date() too: the lottery ticket's number is the year.
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...a) {
    super(...(a.length ? a : [NOW]));
  }
};
performance.now = () => 1000;
Math.random = () => 0.5;

const { createServer } = await import('vite');
const server = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'error',
  appType: 'custom',
  resolve: { preserveSymlinks: true },
  ssr: { external: ['react', 'react-dom', 'firebase'] },
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const React = (await import('react')).default;
const { renderToStaticMarkup } = await import('react-dom/server');
const silence = console.error;
let out = 0;
try {
  const { CommandCard } = await server.ssrLoadModule('/src/components/chat/Commands.jsx');
  const mode = await server.ssrLoadModule('/src/components/arcade/arcadeMode.js').catch(() => null);
  const { ControlsContext } = await server.ssrLoadModule('/src/controls.js');
  const { coinRules } = await server.ssrLoadModule('/functions/shared/coins.js');
  const h = React.createElement;
  // 4.0 on: the controls a 4.0 teammate's app has.
  const four = { ...ControlsContext._currentValue, v4: true, rules: coinRules(true), rulesFor: () => coinRules(true) };
  // The markup, without what changes from one run to the next.
  const clean = (html) => html.replace(/ data-since="\d+"/g, '');
  const render = (m, inArcade, v4 = inArcade) => {
    const bare = h(CommandCard, { m, me: ME, conv: 'arcade', onMove: () => {}, onBuy: () => {}, onRun: () => {}, onTourney: () => {} });
    const card = v4 ? h(ControlsContext.Provider, { value: four }, bare) : bare;
    // React warns about layout effects on the server; nothing to see here.
    console.error = () => {};
    try {
      return clean(renderToStaticMarkup(inArcade && mode ? h(mode.ArcadeMode.Provider, { value: true }, card) : card));
    } finally {
      console.error = silence;
    }
  };
  const cards = sampleCards();
  const names = new Set(cards.map((m) => m.cmd.name));
  for (const g of ['slots', 'dice', 'coinflip', 'roulette', 'blackjack', 'crash', 'mines', 'highlow', 'lottery', 'jackpot', 'chess', 'checkers', 'reversi', 'dots', 'mancala', 'fiveinrow', 'backgammon', 'morris', 'connect4', 'tictactoe', 'battleship', 'empire', 'rps', 'duel', 'trivia', 'hangman', 'typerace', 'heist', 'challenge', 'tetris', 'minesweep', 'battle', 'tourney'])
    ok(names.has(g), `a sample ${g} card`);

  // Without 4.0 (#arcade as it is), and with 4.0 (the chat's cards for a 4.0 teammate).
  const key = (m) => `${m.id} ${m.cmd.name}${m.cmd.status ? ` ${m.cmd.status}` : ''}`;
  const outside = Object.fromEntries([...cards.map((m) => [key(m), render(m, false, false)]), ...cards.map((m) => [`${key(m)} (4.0)`, render(m, false, true)])]);
  if (process.env.UPDATE === '1') {
    writeFileSync(GOLDEN, `${JSON.stringify(outside, null, 1)}\n`);
    console.log(`Wrote ${Object.keys(outside).length} cards to arcade-cards.golden.json`);
  }
  const golden = JSON.parse(readFileSync(GOLDEN, 'utf8'));
  eq(Object.keys(outside), Object.keys(golden), 'the same sample cards as the golden copy');
  for (const [k, html] of Object.entries(outside)) {
    if (html === golden[k]) ok(true, `${k}: unchanged in #arcade`);
    else {
      let i = 0;
      while (html[i] === golden[k]?.[i]) i++;
      ok(false, `${k}: unchanged in #arcade (differs at ${i}: …${html.slice(Math.max(0, i - 80), i + 80)}… was …${String(golden[k]).slice(Math.max(0, i - 80), i + 80)}…)`);
    }
    ok(!/\barc-play|\barcm-/.test(html), `${k}: no Arcade-only markup in #arcade`);
  }

  // ---------- inside the Arcade ----------
  ok(!!mode, 'the Arcade mode switch exists (arcade/arcadeMode.js)');
  if (mode) {
    eq(mode.ArcadeMode._currentValue, false, 'the Arcade look is off unless the Arcade turns it on');
    for (const m of cards) {
      let html = '';
      let error = null;
      try {
        html = render(m, true);
      } catch (e) {
        error = e;
      }
      ok(!error && html.length > 0, `${m.id} ${m.cmd.name}: renders in the Arcade${error ? ` (${error.message})` : ''}`);
    }
    const inside = (name) => cards.filter((m) => m.cmd.name === name).map((m) => render(m, true)).join('');
    // The Arcade's own pieces show for the games that have them.
    ok(/arcm-cabinet/.test(inside('slots')), 'slots: the arcade cabinet');
    ok(/arcm-tray/.test(inside('dice')), 'dice: the felt tray');
    ok(/arcm-rgrid/.test(inside('roulette')), 'roulette: the betting grid');
    ok(/arcm-booth/.test(inside('jackpot')) && /arcm-booth/.test(inside('lottery')), 'lottery and jackpot: the ticket booth');
    // The chat's own card header (Trotbot · /slots) stays out of the Arcade's game screen.
    ok(!/class="cmd-head"/.test(inside('slots')), 'no chat card header in the Arcade');
    // Board games open as the full game view, with a turn banner.
    ok(/chess-view/.test(inside('chess')), 'chess: the full board view');
    ok(/bs-view|bs-place/.test(inside('battleship')), 'battleship: the full board view');
    ok(/em-view/.test(inside('empire')), 'Parts Empire: the full board view');
    ok(/arcm-turn/.test(inside('connect4')) && /arcm-turn/.test(inside('tictactoe')), 'connect four and tic-tac-toe: the turn banner');
    ok(/in-view/.test(inside('connect4')), 'connect four: the big grid');
    // Party games
    ok(/arcm-hands/.test(inside('rps')) && /arcm-reveal/.test(inside('rps')), 'rock paper scissors: big hands and the reveal');
    ok(/arcm-quiz/.test(inside('trivia')), 'trivia: the quiz-show card');
    ok(/arcm-keys/.test(inside('hangman')), 'hangman: the letter keyboard');
    ok(/arcm-lanes/.test(inside('typerace')), 'type race: the race lanes');
    ok(/arcm-seats/.test(inside('heist')) && /arcm-vault/.test(inside('heist')), 'heist: the crew seats and the vault');
    ok(/arcm-vault open/.test(inside('heist')), 'heist: the vault opens when the crew gets away');
    ok(/arcm-split/.test(inside('challenge')), 'challenge: the split-screen versus card');
    // Pets and solo
    ok(/arcm-arena/.test(inside('battle')), 'pet battle: the arena');
    ok(/arcm-bracket/.test(inside('tourney')) && /tn-rounds/.test(inside('tourney')), 'tournaments: the bracket on the card');
    ok(/arcm-solo/.test(inside('tetris')) && /arcm-solo/.test(inside('minesweep')), 'tetris and minesweeper: the race cards');
    // Across the Arcade: one Share place, and a win burst that respects the motion settings.
    const gameSrc = readFileSync(new URL('../src/components/arcade/ArcadeGame.jsx', import.meta.url), 'utf8');
    ok(/share && !over &&/.test(gameSrc), 'game screen: Share in the header only while the game is going');
    const playCss = readFileSync(new URL('../src/components/arcade/play.css', import.meta.url), 'utf8');
    const burst = playCss.split('\n').filter((l) => /arc-win-burst[^{]*\{[^}]*(display: block|animation)/.test(l));
    ok(burst.length > 0 && burst.every((l) => l.includes("[data-anim~='celebrate']:not(.calm-chat)")), 'the win burst plays only with Celebrations on and not in Calm chat');
    const anims = playCss.split('\n').filter((l) => /\banimation(-name)?:\s*(?!none)/.test(l));
    ok(anims.every((l) => /data-anim~='(move|celebrate)'/.test(l)), 'every Arcade animation sits behind a motion setting');
  }
  // Only the Arcade's game screen turns the Arcade look on.
  const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
  const { readdirSync, statSync } = await import('node:fs');
  const all = [];
  const walk = (dir) => {
    for (const f of readdirSync(new URL(`../src/${dir}`, import.meta.url))) {
      const p = `${dir}/${f}`;
      if (statSync(new URL(`../src/${p}`, import.meta.url)).isDirectory()) walk(p);
      else if (/\.jsx?$/.test(f)) all.push(p);
    }
  };
  walk('components');
  const turnsOn = all.filter((p) => /ArcadeMode\.Provider value=\{true\}|<ArcadeMode\.Provider value(?!=\{false\})/.test(src(p)));
  ok(turnsOn.every((p) => p.startsWith('components/arcade/')), `only the Arcade turns its look on (${turnsOn.join(', ')})`);
} catch (e) {
  console.error = silence;
  console.error(e);
  out = 1;
} finally {
  await server.close();
}
if (out) process.exit(out);
done();
