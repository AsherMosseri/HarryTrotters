// A chat's notification choices (4.0's Notifications page). The saved values
// are the same everywhere: 'all', 'mentions', 'none'.
const LEVELS = [
  ['all', 'All', 'Every message.'],
  ['mentions', 'Mentions', 'Only when someone @mentions you or your subteam.'],
  ['none', 'Off', 'Nothing from this chat.'],
];
// With one other person there's nobody else to mention: On or Off.
const ONE = [
  ['all', 'On', 'Every message.'],
  ['none', 'Off', 'Nothing from this chat.'],
];
const oneToOne = (conv, me) => conv.kind === 'dm' && (conv.people || []).filter((n) => n !== me).length === 1;

export const levelsFor = (conv, me) => (oneToOne(conv, me) ? ONE : LEVELS);
export const levelWord = (conv, me, value) => (levelsFor(conv, me).find(([v]) => v === value) || LEVELS.find(([v]) => v === value))?.[1] || '';
export const levelHint = (value) => LEVELS.find(([v]) => v === value)?.[2] || '';
