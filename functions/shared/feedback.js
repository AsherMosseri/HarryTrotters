// 4.0's Feedback (what was "Feature requests"): the pure parts, shared by the
// app, the demo and the server's notifications (scripts/test-feedback.mjs).
//
// A requests doc may carry two optional fields (older apps leave them out,
// and the rules accept them either way):
//   type  'bug' | 'idea' | 'change'   (missing or unknown: 'idea')
//   tags  up to MAX_TAGS area tags from TAG_GROUPS (unknown ones are dropped)
// A Bug may also carry a screenshot (shot: { id, path, url, thumbUrl, ... }).

export const FEEDBACK_TYPES = [
  { id: 'bug', label: 'Bug' },
  { id: 'idea', label: 'Idea' },
  { id: 'change', label: 'Change something' },
];
const TYPE_IDS = FEEDBACK_TYPES.map((t) => t.id);
export const MAX_TAGS = 3;

// The area tags, in groups (Asher's list, Dec 13). The id is the label.
export const TAG_GROUPS = [
  { id: 'team', label: 'Team work', tags: ['Tasks', 'Milestones', 'Shifts and lab log', 'Check-ins', 'Chat', 'Notifications'] },
  { id: 'robot', label: 'Robot and build', tags: ['Robot', 'Code', 'CAD', 'Electrical', 'Parts', 'Resources', 'Learn'] },
  { id: 'comp', label: 'Competition', tags: ['Scout', 'Match log', 'Judging', 'Outreach'] },
  { id: 'fun', label: 'Fun', tags: ['Games', 'Casino', 'Pets', 'Pet City', 'Market', 'Coins'] },
  { id: 'app', label: 'The app', tags: ['Looks and themes', 'Speed', 'Sign-in', 'Other'] },
];
export const ALL_TAGS = TAG_GROUPS.flatMap((g) => g.tags);
const GROUP_OF = new Map(TAG_GROUPS.flatMap((g) => g.tags.map((t) => [t, g.id])));
// Which group a tag is in (its chip's color), or ''.
export const tagGroup = (tag) => GROUP_OF.get(tag) || '';

// An old request (no type) reads as an Idea.
export const typeOf = (r) => (TYPE_IDS.includes(r?.type) ? r.type : 'idea');
export const typeLabel = (id) => FEEDBACK_TYPES.find((t) => t.id === id)?.label || 'Idea';
// The tags that count: known ones, no repeats, at most MAX_TAGS.
export function cleanTags(tags) {
  if (!Array.isArray(tags)) return [];
  return [...new Set(tags.filter((t) => GROUP_OF.has(t)))].slice(0, MAX_TAGS);
}
export const tagsOf = (r) => cleanTags(r?.tags);

// Tapping a tag in the picker: on or off, never past MAX_TAGS (a fourth tap
// does nothing).
export function toggleTag(tags, tag) {
  const now = cleanTags(tags);
  if (now.includes(tag)) return now.filter((t) => t !== tag);
  if (!GROUP_OF.has(tag) || now.length >= MAX_TAGS) return now;
  return [...now, tag];
}

// The fields a new piece of feedback saves (text is checked as before).
// The screenshot only goes with a Bug.
export function feedbackFields({ type, tags, shot } = {}) {
  const t = TYPE_IDS.includes(type) ? type : 'idea';
  return { type: t, tags: cleanTags(tags), ...(t === 'bug' && shot && typeof shot === 'object' ? { shot } : {}) };
}

// The list's filters: a type ('' for all) and area tags (any of them).
export function feedbackFilter({ type = '', tags = [] } = {}) {
  const want = cleanTags(tags);
  return (r) => (!type || typeOf(r) === type) && (!want.length || tagsOf(r).some((t) => want.includes(t)));
}

// The words people see: "Feedback" with 4.0, "Feature requests" without it.
export function feedbackWords(four) {
  return four
    ? { title: 'Feedback', menu: 'Feedback', open: 'Open in Feedback', sentBy: (first) => `${first} sent feedback`, sent: 'Your feedback' }
    : { title: 'Feature requests', menu: 'Request a feature', open: 'Open in Feature requests', sentBy: (first) => `${first} requested a feature`, sent: 'Your idea' };
}

// The notification when the owner moves someone's request along.
const NEWS = { planned: 'is planned', working: 'is being worked on', done: 'was added', declined: 'is on hold for now' };
export function requestNews(status, four = false) {
  return NEWS[status] ? `${feedbackWords(four).sent} ${NEWS[status]}` : '';
}
// What the owner's notification says about a new one.
export function newRequestTitle(first, r, four = false) {
  if (!four) return feedbackWords(false).sentBy(first);
  const t = typeOf(r);
  return t === 'bug' ? `${first} reported a bug` : t === 'change' ? `${first} asked to change something` : `${first} sent an idea`;
}
