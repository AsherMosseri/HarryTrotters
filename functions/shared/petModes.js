// The pet games' difficulties and modes (3.5), shared by every pet game
// (Pet Hop, Pet Rally, Pet Jam; 3.6: Pet Stack, Pet Catch, Pet Putt), the picker on the Pet games screen
// (src/components/petgames/ModePicker.jsx), the server's score checks
// (shared/petgames.js) and the demo. No imports, so any game's rules can use it.
//
// Seven difficulties everyone picks from before playing, easiest first, plus
// Infinite: a run with no end that gets harder the further you go.
// 3.9: Nightmare, way past Impossible, added at the end (index 6).
//
// The order is fixed: a difficulty's index (diffIndex) is stored in Pet Jam's
// level numbers (song × 10 + index), and the first three are Pet Jam's
// easy, normal and hard from 3.4. Add new ones only at the end.

export const DIFFS = ['easy', 'normal', 'hard', 'harder', 'wayharder', 'impossible', 'nightmare'];
export const INFINITE = 'infinite';
export const MODES = [...DIFFS, INFINITE];
export const DEFAULT_MODE = 'normal';

export const MODE_NAMES = {
  easy: 'Easy',
  normal: 'Normal',
  hard: 'Hard',
  harder: 'Harder',
  wayharder: 'Way harder',
  impossible: 'Impossible',
  nightmare: 'Nightmare',
  infinite: 'Infinite',
};

// What each one means, in a line, for any game. A game can say it its own way
// in MODE_LINES (below); the picker shows the game's line, or this one.
export const MODE_BLURBS = {
  easy: 'Gentle and forgiving. A good place to start.',
  normal: 'The way the game was made to be played.',
  hard: 'Faster, with less room for mistakes.',
  harder: 'Faster still. Bring your focus.',
  wayharder: 'Only for people who have the game down.',
  impossible: 'Brutal. It can be beaten, but only with a near-perfect run.',
  nightmare: 'Only for the best. Almost nobody will finish this.',
  infinite: 'No end: it starts easy and gets harder the further you go.',
};

// Each game's own lines.
export const MODE_LINES = {
  hop: {
    easy: 'Slow, wide gaps and a soft fall.',
    normal: 'The classic Pet Hop.',
    hard: 'Faster, with narrower gaps.',
    harder: 'Narrow gaps, and some towers slide up and down.',
    wayharder: 'Fast, narrow, and lots of moving towers.',
    impossible: 'Tiny gaps, top speed, every tower moving. Brutal, but it can be beaten.',
    nightmare: 'Way past Impossible: the tiniest gaps, top speed, fast towers out of step and gusts of wind. Almost nobody will finish this.',
    infinite: 'Starts easy and gets harder with every gap, on past Nightmare.',
  },
  rally: {
    easy: 'Grippy tires and a seat belt: your pet stays in.',
    normal: 'No seat belt. A hard landing can bounce your pet out.',
    hard: 'A looser seat, less grip and a twitchier car.',
    harder: 'Slippery, bouncy, and wider gaps to jump.',
    wayharder: 'Your pet barely stays in. Land every jump softly.',
    impossible: 'Ice-slick tires, a very loose pet and no room for error. Brutal, but it can be beaten.',
    nightmare: 'Way past Impossible: your pet pops out on a medium bump, the least grip and the strongest wind. Almost nobody will finish this.',
    infinite: 'One endless track. The further you drive, the harder it gets.',
  },
  jam: {
    easy: 'The main notes of the tune, far apart. Learn the song.',
    normal: 'The whole tune, with the long notes held.',
    hard: 'Every note of the tune, plus grace notes and short runs on the beat.',
    harder: 'Faster singing: runs, trills and a few two-note harmonies.',
    wayharder: 'Quick runs and trills all the way through, and misses cost more.',
    impossible: 'The fastest runs and trills, harmonies on the big hits and tight timing. Brutal, but it can be beaten.',
    nightmare: 'Way past Impossible: the whole band to play, the tightest timing and misses that hurt. Almost nobody will finish this.',
    infinite: 'One endless song through every style, faster and busier until you run out of breath.',
  },
  // 3.8: Beat Run, Beat Pads and Pit Drums (no Infinite yet).
  run: {
    easy: 'The main sung notes to jump, far apart, and no ducking.',
    normal: 'Jump on the tune, glide over long notes and duck on the backbeat.',
    hard: 'More of the tune to jump, closer together.',
    harder: 'Duck on every snare, and the notes come quicker.',
    wayharder: 'Quick jumps all the way through, and misses cost more.',
    impossible: 'Every note you can fit, at top speed with tight timing. Brutal, but it can be beaten.',
    nightmare: 'Way past Impossible: the band’s parts too, the fastest speed and the tightest timing. Almost nobody will finish this.',
  },
  pads: {
    easy: 'One target at a time, far apart, with plenty of warning.',
    normal: 'The whole tune, with slides on the long notes.',
    hard: 'Every note of the tune, closer together.',
    harder: 'Two targets at once on the harmonies, and less warning.',
    wayharder: 'Quick runs of targets, and misses cost more.',
    impossible: 'The fastest runs, the least warning and tight timing. Brutal, but it can be beaten.',
    nightmare: 'Way past Impossible: the band’s parts too, almost no warning and the tightest timing. Almost nobody will finish this.',
  },
  drums: {
    easy: 'The kick and the snare on the beat.',
    normal: 'The eighth notes, crashes and short drumrolls.',
    hard: 'Sixteenths, and a kick with a snare is a big hit.',
    harder: 'The toms join in.',
    wayharder: 'Quiet snares and longer rolls, and misses cost more.',
    impossible: 'The whole kit and the fastest fills, with tight timing. Brutal, but it can be beaten.',
    nightmare: 'Way past Impossible: every hit on the kit, the fastest rolls and the tightest timing. Almost nobody will finish this.',
  },
  // 3.6
  stack: {
    easy: 'Slow parts, a wide start and a big window for a perfect drop.',
    normal: 'The classic Pet Stack: it speeds up as the tower grows.',
    hard: 'Faster parts and a smaller window for a perfect drop.',
    harder: 'Faster still, and each part moves at its own speed.',
    wayharder: 'A narrow start, quick parts and perfect drops that grow it back less.',
    impossible: 'Top speed from the first part and a tiny perfect window. Brutal, but it can be beaten.',
    nightmare: 'Way past Impossible: faster parts that change speed, the tiniest window and no growing back. Almost nobody will finish this.',
    infinite: 'No top: it starts easy and speeds up past Nightmare as you climb.',
  },
  catch: {
    easy: 'Slow parts, a wide bin, and a missed part costs nothing.',
    normal: 'Six waves. A missed part breaks your combo.',
    hard: 'Faster parts and more things to dodge.',
    harder: 'A missed part costs a heart now.',
    wayharder: 'Quick parts, a narrow bin and lots of sparks.',
    impossible: 'Parts rain down, the bin is small and every miss hurts. Brutal, but it can be beaten.',
    nightmare: 'Way past Impossible: parts pour down, fake gold gears, the smallest bin, and a miss costs a heart. Almost nobody will finish this.',
    infinite: 'Endless waves that keep getting faster, until your hearts run out.',
  },
  putt: {
    easy: 'A big cup, a long aiming guide and a slow green.',
    normal: 'The classic Pet Putt: up to 8 strokes a hole.',
    hard: 'A shorter guide, a smaller cup and a faster green.',
    harder: 'Faster moving parts. Par plus 2 strokes at most.',
    wayharder: 'A tiny guide and a quick green. Read the walls.',
    impossible: 'Almost no guide, a small cup and par plus 1 at most. Brutal, but it can be beaten.',
    nightmare: 'Way past Impossible: no aiming guide, a tiny cup, an ice-fast green and par at most. Almost nobody will finish this.',
    infinite: 'New holes every time, harder as you go. Sink as many as you can before your spare strokes run out.',
  },
  // 3.11
  defense: {
    easy: 'Slow junk, plenty of scrap and 20 lives. Learn the towers.',
    normal: 'The classic Pet Defense: 12 waves and 15 lives.',
    hard: 'Tougher junk, a little faster, and less scrap to start.',
    harder: 'More junk in every wave and 10 lives.',
    wayharder: 'Quick, tough junk and 8 lives. Upgrade wisely.',
    impossible: 'Big waves, tough junk and only 5 lives. Brutal, but it can be beaten.',
    nightmare: 'Way past Impossible: the toughest junk, 17 waves and just 3 lives. Almost nobody will finish this.',
    infinite: 'Wave after wave on the Practice Field, harder every time, on past Nightmare. How many can you clear?',
  },
};

export const isDiff = (m) => DIFFS.includes(m);
export const isMode = (m) => MODES.includes(m);
// 0 (Easy) to 6 (Nightmare); -1 for anything else.
export const diffIndex = (m) => DIFFS.indexOf(m);
// A mode from anywhere (a stored choice, an old call): a known one, or Normal.
export const modeOr = (m, fallback = DEFAULT_MODE) => (isMode(m) ? m : fallback);
export const modeName = (m) => MODE_NAMES[m] || MODE_NAMES[DEFAULT_MODE];
export const modeLine = (game, m) => MODE_LINES[game]?.[m] || MODE_BLURBS[m] || '';
