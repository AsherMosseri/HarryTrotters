// Small pet game rules fixed before the 4.0 launch:
//   - "+5 XP" and "grew to level 5" wait while a run is being played (they
//     sit at the top of the screen, right on the score)
//   - Practice, pressed after running out of steam, is for that visit to the
//     song: it used to be saved, and turned every rhythm game to practice
//   - in Pit Drums the pet stands above the words Low and High on a phone
//   - where Back goes from a pet game
import { checks } from './assert.mjs';
import { holdXp, onXpHold, xpHeld } from '../src/petXp.js';
import { DEFAULTS, afterVisitChange, forVisit } from '../src/petgames/jamSettings.js';
import { SIDE_LABEL, drumsPet } from '../src/petgames/beat.js';
import { afterGame } from '../src/petgames/leave.js';

const { eq, ok, done } = checks();

// ---------- XP pop-ups ----------
ok(xpHeld() === false, 'nothing holds the pop-ups at first');
let told = 0;
const stop = onXpHold(() => (told += 1));
const letGo = holdXp();
ok(xpHeld() === true, 'a run holds them');
const letGo2 = holdXp();
letGo();
ok(xpHeld() === true, 'still held while another run is on');
letGo();
ok(xpHeld() === true, 'letting go twice counts once');
letGo2();
ok(xpHeld() === false, 'and they show when the last run is over');
eq(told, 2, 'the screen hears of it starting and ending, once each');
stop();
holdXp()();
eq(told, 2, 'and not after it stopped listening');

// ---------- Practice ----------
const saved = { ...DEFAULTS, practice: false, speed: 2 };
eq(forVisit(saved, false), saved, 'without the Practice button the settings are as saved');
eq(forVisit(saved, true).practice, true, 'with it, this visit is practice');
eq(saved.practice, false, 'and what is saved is left alone');
const faster = afterVisitChange(saved, true, { ...forVisit(saved, true), speed: 3 });
eq([faster.saved.speed, faster.saved.practice, faster.visit], [3, false, true], 'changing the speed during it saves the speed, not the practice');
const off = afterVisitChange(saved, true, { ...forVisit(saved, true), practice: false });
eq([off.saved.practice, off.visit], [false, false], 'switching practice off in Settings ends it');
const on = afterVisitChange(saved, false, { ...saved, practice: true });
eq([on.saved.practice, on.visit], [true, false], 'switching it on in Settings is a choice, and is saved');
const kept = { ...saved, practice: true };
const both = afterVisitChange(kept, true, { ...forVisit(kept, true), speed: 3 });
eq([both.saved.practice, both.visit], [true, true], 'practice someone had on already stays on');

// ---------- the pet in Pit Drums ----------
for (const [w, h] of [[320, 568], [390, 844], [820, 1180], [844, 390]]) {
  const laneW = Math.round(Math.max(84, Math.min(150, w * 0.3)));
  const cs = Math.round(Math.max(48, Math.min(96, Math.min(w, h) * 0.13)));
  const L = { game: 'drums', w, h, laneW, cs, x: [w / 2 - laneW / 2 - 6, w / 2 + laneW / 2 + 6], floorY: h - 58 };
  const at = drumsPet(L);
  ok(at.y <= h - SIDE_LABEL.bottom - SIDE_LABEL.height, `${w}x${h}: its feet are above the word Low`);
  ok(at.x - cs / 2 >= 0, `${w}x${h}: and it is on the screen`);
}

// ---------- Back ----------
eq(afterGame({ game: 'hop', from: 'arcade' }, { game: 'hop' }), 'close', 'Hop from the Arcade goes back to the Arcade');
eq(afterGame({ game: 'catch', from: 'arcade' }, { game: 'catch' }), 'close', 'so does Catch');
eq(afterGame({ game: 'rally', from: 'arcade' }, { game: 'rally', level: 3 }), 'menu', 'Rally goes back to its levels');
eq(afterGame({ game: 'rally', from: 'arcade' }, { game: 'rally', level: 0, mode: 'infinite' }), 'close', 'but an endless Rally goes to the Arcade');
eq(afterGame({ game: 'jam', from: 'arcade' }, { game: 'jam', songId: 'x' }), 'menu', 'a song goes back to the songs');
eq(afterGame({ from: 'arcade' }, { game: 'hop' }), 'menu', 'a game picked from the boards goes back to them');
eq(afterGame({ game: 'hop', from: 'arcade' }, { game: 'stack' }), 'menu', 'a different game than the one tapped goes to the menu');
eq(afterGame({ game: 'hop' }, { game: 'hop' }), 'menu', 'and from the Market it is the menu, as before');
done();
