import { createContext, useContext } from 'react';
import { COMMANDS } from './commands.js';
import { COIN_GROUPS } from '../functions/shared/commandRules.js';
import { V4_COMMANDS, has4 } from '../functions/shared/v4.js';
import { coinRules } from '../functions/shared/coins.js';
import { REQUESTS_TO } from './config.js';

// Asher's switches (settings/controls): tabs, channels, and features that are
// off for everyone but him. Off means hidden everywhere in the app, old posts
// included; nothing is deleted, so turning one back on brings it all back.
// The Firestore rules and the play function refuse what they can while it's
// off (see featureOff in firestore.rules), using the same ids.
export const FEATURE_GROUPS = [
  [
    'chat',
    'Chat',
    [
      ['gifs', 'GIFs', 'The GIF button, GIFs in chat, and GIF profile pictures'],
      ['photos', 'Photos', 'Sending photos and photos already in chat'],
      ['files', 'Files and videos', 'Attaching files, and files already in chat'],
      ['polls', 'Polls', 'Making, answering, and seeing polls (required ones too)'],
      ['stickers', 'Stickers', 'Sending stickers and stickers already in chat'],
      ['teamEmoji', 'Team emoji', 'Custom :emoji: in messages, reactions, and the picker'],
      ['reactions', 'Reactions', 'Reacting to messages and seeing reactions'],
      ['replies', 'Replies', 'Replying to a message, and the quoted message above replies'],
      ['editing', 'Editing messages', 'Changing a message after it’s sent'],
      ['pins', 'Pins', 'Pinning messages and the pinned list'],
      ['search', 'Search', 'Searching chat'],
      ['linkPreviews', 'Link previews', 'Website and YouTube previews under links'],
      ['formatting', 'Text formatting', 'Bold, italics, and the rest (messages show as plain text)'],
      ['mentions', '@mentions', 'Mentioning people and subteams'],
      ['everyone', '@everyone', 'Notifying the whole team'],
      ['makeTask', 'Make a task from a message', 'The Task button on messages'],
    ],
  ],
  [
    'profiles',
    'Profiles and fun',
    [
      ['profilePictures', 'Profile pictures', 'Everyone shows as their initials'],
      ['gifAvatars', 'GIF profile pictures', 'Animated profile pictures show as initials'],
      ['status', 'Custom status', 'The status line under names'],
      ['decorations', 'Avatar decorations', 'Decorations and stickers around profile pictures'],
      ['nameEffects', 'Name effects', 'Animated and colored names'],
      ['nameplates', 'Nameplates', 'Backgrounds behind names'],
      ['fonts', 'Name fonts', 'Custom fonts for names'],
      ['borders', 'Borders', 'Borders around people’s messages and profile cards'],
      ['banners', 'Profile banners', 'Banner pictures and colors on profiles'],
      ['profileEffects', 'Profile effects', 'Animations that play over profiles'],
      ['profileColors', 'Profile colors', 'Custom colors on profile cards'],
      ['coins', 'Jackson coins', 'Coins, the casino, games, and coin commands'],
      ['hiddenCoins', 'Hidden coins', 'Little coins that now and then show up around the app to tap'],
      ['goals', 'Daily and weekly goals', 'Goals on Today and in Jackson coins, and the coins they pay'],
      ['bigWins', 'Big win posts', 'Trotbot’s “hit 8× on Crash” line in #arcade after a big casino win'],
      ['jackpot', 'Daily jackpot', 'Tickets for the 6 PM jackpot in #arcade (a day already bought into is still drawn)'],
      ['petBattles', 'Pet battles', 'Battling a teammate’s pet (with Jackson coins off, battles still work, just with no bets)'],
      ['casinoOnShift', 'Casino and games during shifts', 'Off: nobody can start, accept or join a casino or arcade game while they’re clocked in'],
      ['ads', 'Ads', 'Every ad in the app'],
      ['themes', 'Themes', 'Color themes (everyone gets the standard look)'],
      ['catParty', 'Robot dance party', 'The team logo surprise'],
    ],
  ],
  [
    'team',
    'Team tools',
    [
      ['checkins', 'Lab check-ins', 'Who’s-going-to-the-lab questions'],
      ['requiredPolls', 'Required polls', 'Polls in #announcements that everyone has to answer'],
      ['requests', 'Feature requests', 'Sending ideas to you'],
      ['channelRequests', 'Channel requests', 'Teammates asking for a channel (public or private) and team management answering'],
      ['electrical', 'Electrical diagram', 'The diagram in Resources'],
    ],
  ],
];
export const FEATURES = FEATURE_GROUPS.flatMap(([, , list]) => list);
export const LAB_LOG_MODES = [
  ['required', 'Required'],
  ['optional', 'Optional'],
  ['off', 'Off'],
];

// What a component sees. Asher (unless he's previewing) is never switched off.
// v4: 4.0 is on for this viewer (shared/v4.js has4: the owner, or everyone
// once he launches it); rules: their coin rules; rulesFor(name): anyone's
// (for a card or a ceiling about someone else).
const ALL_ON = { exempt: true, isOn: () => true, tabOn: () => true, channelOn: () => true, labLog: 'required' };
const NO_V4 = { v4: false, rules: coinRules(false), rulesFor: () => coinRules(false) };
export const ControlsContext = createContext({ ...ALL_ON, ...NO_V4 });
export const useControls = () => useContext(ControlsContext);
export const useFeature = (id) => useContext(ControlsContext).isOn(id);
// Is 4.0 on for me? (every 3.13–3.15 thing in the app asks this)
export const useV4 = () => useContext(ControlsContext).v4 === true;
// My coin rules, for the texts and checks that depend on them.
export const useCoinRules = () => useContext(ControlsContext).rules || coinRules(false);

// The 4.0 part of the controls, from settings/controls and whether the viewer
// is the owner (signed in as himself, not previewing).
export function v4Of(doc, ownerHere) {
  const live = doc?.v4Live === true;
  const v4 = has4(doc, ownerHere);
  return { v4, rules: coinRules(v4), rulesFor: (name) => coinRules(live || name === REQUESTS_TO) };
}

export function makeControls(doc, exempt, legacyHiddenTabs = [], ownerHere = exempt) {
  const four = v4Of(doc, ownerHere);
  if (exempt) return { ...ALL_ON, ...four, doc: doc || {} };
  const d = doc || {};
  const off = new Set(d.off || []);
  const tabs = new Set([...(d.tabsOff || []), ...legacyHiddenTabs]);
  const channels = new Set(d.channelsOff || []);
  return {
    exempt: false,
    doc: d,
    isOn: (id) => !off.has(id),
    tabOn: (id) => !tabs.has(id),
    channelOn: (id) => !channels.has(id),
    labLog: d.labLog || 'required',
    ...four,
  };
}

// How many things are off (for the Controls page and its menu item).
export const offCount = (d = {}) =>
  (d.off || []).length + (d.tabsOff || []).length + (d.channelsOff || []).length + (d.labLog && d.labLog !== 'required' ? 1 : 0);

// Commands that belong to a switched-off feature count as off too (the
// Commands page's own switches stay as they are). Same rule as the play function.
export { COIN_GROUPS };
// loansOn: Controls, Loans is on (or it's the owner); off hides /loan, and
// loansOff says that's the only reason, so /loan pay still runs (commands.js).
// Pet battles (/battle) aren't a coin command here: with coins off they still
// work, with no bets (the play function refuses a bet); they have their own switch.
// Without 4.0 the board games, Parts Empire, /games, /tournament and /jackpot
// are off too (shared/v4.js V4_COMMANDS): not listed, not suggested, not run.
// The Daily jackpot switch off hides /jackpot the same way.
export function commandCfgFor(cfg = {}, controls, { loansOn = true } = {}) {
  const extra = COMMANDS.filter(
    (c) =>
      (!controls.v4 && V4_COMMANDS.includes(c.name)) ||
      (c.name === 'poll' && !controls.isOn('polls')) ||
      (c.name === 'jackpot' && !controls.isOn('jackpot')) ||
      (c.name === 'battle' ? !controls.isOn('petBattles') : COIN_GROUPS.includes(c.group) && !controls.isOn('coins')),
  ).map((c) => c.name);
  // Still off (hidden from the / menu and /help); soon: why, for blocked().
  const soon = controls.v4 ? [] : V4_COMMANDS;
  const out = extra.length ? { ...cfg, off: [...new Set([...(cfg.off || []), ...extra])], ...(soon.length && { soon }) } : cfg;
  if (loansOn || (out.off || []).includes('loan')) return out;
  return { ...out, off: [...(out.off || []), 'loan'], loansOff: true };
}

// A profile as everyone else sees it: switched-off looks taken out. Only for
// showing; editors keep the real profile so saving never erases anything.
const GIF_RE = /\.gif(\?|$)|giphy\.com/i;
export function profileView(p, isOn) {
  if (!p) return p;
  const out = { ...p };
  const gif = GIF_RE.test(p.photo?.url || '');
  if (!isOn('profilePictures') || (gif && (!isOn('gifAvatars') || !isOn('gifs')))) delete out.photo;
  if (!isOn('status')) delete out.status;
  if (!isOn('decorations')) {
    delete out.decoration;
    delete out.decorationCustom;
  }
  if (!isOn('nameplates')) delete out.nameplate;
  if (!isOn('borders')) {
    delete out.msgBorder;
    delete out.cardBorder;
  }
  if (!isOn('banners')) {
    delete out.banner;
    delete out.bannerColor;
  }
  if (!isOn('profileEffects')) {
    delete out.effect;
    delete out.effectCustom;
  }
  if (!isOn('profileColors')) delete out.theme;
  if (out.nameStyle && (!isOn('nameEffects') || !isOn('fonts'))) {
    const ns = { ...out.nameStyle };
    if (!isOn('nameEffects')) {
      delete ns.effect;
      delete ns.colors;
    }
    if (!isOn('fonts')) delete ns.font;
    out.nameStyle = ns;
  }
  return out;
}

// Coin commands' cards in chat (casino, economy, games) hide with the coins.
// Pet battle cards follow their own switch instead (Message.jsx messageShows).
const COIN_COMMANDS = new Set(COMMANDS.filter((c) => COIN_GROUPS.includes(c.group) && c.name !== 'battle').map((c) => c.name));
export const isCoinCommand = (name) => COIN_COMMANDS.has(name);
