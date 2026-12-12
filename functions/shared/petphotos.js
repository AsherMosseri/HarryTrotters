// Photos of real pets (3.0.9). A person adds one cut-out photo of their real
// pet; it shows beside their drawn pet once team management approves it. The
// photo is cut out on the device (src/bgRemove.js), so the original never
// leaves it; only the small PNG sticker is uploaded. The plain checks live
// here so the server (functions/petphotos.js) and the demo (demoStore.js) run
// the same ones. Nothing here costs or pays coins.
//
// Two docs per person, both under the id of the name they joined with:
//   petPhotoRequests/{id}  their latest photo and where it stands (pending,
//                          approved, declined, with the reason); read by them
//                          and team management
//   petPhotos/{id}         the approved photo everyone sees; written only when
//                          team management approves (replacing a photo keeps
//                          the old approved one showing until the new one is
//                          approved)

import { mergePetDocs, petsIn, petsInOrder } from './pets.js';

export const CAPTION_MAX = 30;
export const NOTE_MAX = 140;
export const DAILY_LIMIT = 3;
// The PNG sticker the app makes is under 250 KB; the storage rules cap it here.
export const MAX_BYTES = 400 * 1024;
export const MAX_DIM = 600; // the app makes them at most 512 pixels on the long side
export const PHOTO_ACTIONS = ['submitPhoto', 'removePhoto', 'photoDecide'];

// One photo per pet (3.9.2). Your first pet's photo (also the one on your
// profile) is the doc under your id, as before; each other pet has its own,
// under "<id>--<when it was adopted>", and its docs say which pet (pet: born).
// A pet that had its own slot keeps it if it later becomes your first pet.
export const cleanBorn = (v) => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
};
export const petSlot = (id, born) => (born ? `${id}--${born}` : id);
// Which slot a photo for this pet goes in: its own when it isn't the first
// pet, or when it already has one; else the first pet's (the person's id).
export const slotFor = (id, { born = 0, lead = true, ownExists = false } = {}) => (born && (!lead || ownExists) ? petSlot(id, born) : id);
// A person's pets in the order the app shows them (src/market.js puts a doc
// whose pets are out of order back in order before showing it), so "first pet"
// means the same pet to the app and to the server. Without this, a second pet
// on screen could be the first one in the stored doc, and its photo went to the
// first pet's slot (it never showed on the pet it was sent for).
export function photoPets(doc) {
  if (!doc) return [];
  return petsIn(petsInOrder(doc) ? doc : mergePetDocs(doc.person, [doc]));
}

// A PNG's width and height from its first bytes (the server reads them from
// the uploaded file, so the app can't claim a size), or null if it isn't a PNG.
export function pngSize(bytes) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!bytes || bytes.length < 24 || sig.some((b, i) => bytes[i] !== b)) return null;
  if (String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]) !== 'IHDR') return null;
  const u32 = (i) => ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
  return { w: u32(16), h: u32(20) };
}

export const cleanCaption = (s) =>
  String(s ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CAPTION_MAX);
export const cleanNote = (s) =>
  String(s ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NOTE_MAX);

const note = (title, body = '') => ({ note: { title, body } });

// Where the app uploads to: petphotos/<the device's uid>/<name>.png. The
// server also checks the file is really there, is a PNG and is small enough.
export const pathFor = (uid, name) => `petphotos/${uid}/${name}.png`;
export const pathOk = (path, uid) => typeof path === 'string' && path.startsWith(`petphotos/${uid}/`) && /^petphotos\/[A-Za-z0-9]{1,64}\/[\w-]{1,60}\.png$/.test(path);

// Adding or replacing your photo.
//   input: { caption }  (the file itself is checked by the server: path, type, size)
//   mine: your latest request doc (or null); day: today's team day
// Returns { note } to refuse, or { request, drop: [paths to delete] }.
// No pet needed (3.1): without one, the photo shows on your profile and in Market, Pets.
export function submitCheck(input, { me, off, mine, file, day, now, pet = 0 }) {
  if (off) return note('Photos are off right now.');
  if (!file || !file.url || !file.path) return note('That photo didn’t upload. Try again.');
  if (!(file.w >= 8 && file.w <= MAX_DIM && file.h >= 8 && file.h <= MAX_DIM)) return note('That picture is the wrong size.', 'Try cutting it out again.');
  const tries = mine?.tries?.day === day ? mine.tries.n || 0 : 0;
  if (tries >= DAILY_LIMIT) return note(`That’s ${DAILY_LIMIT} photos today.`, 'Try again tomorrow.');
  // A photo still waiting for an answer is replaced; the approved one (which
  // the live doc holds) is only removed once its replacement is approved.
  const drop = mine?.status === 'pending' && mine.path && mine.path !== file.path ? [mine.path] : [];
  return {
    request: {
      by: me,
      url: file.url,
      path: file.path,
      w: file.w,
      h: file.h,
      caption: cleanCaption(input?.caption),
      status: 'pending',
      at: now,
      decidedBy: '',
      decidedAt: 0,
      note: '',
      tries: { day, n: tries + 1 },
      ...(pet ? { pet } : {}),
    },
    drop,
  };
}

// Team management's answer to a waiting photo, or taking an approved one down.
//   decision: 'approve' | 'decline' | 'remove'
// Returns { note } to refuse, or { request, live, drop } where live is the doc
// to show to everyone (null: no photo shows).
export function decideCheck(input, { request, live, me, now }) {
  const decision = input?.decision;
  if (!['approve', 'decline', 'remove'].includes(decision)) return note('Approve, decline or remove?');
  const why = cleanNote(input?.note);
  if (decision === 'remove') {
    if (!live) return note('There’s no photo showing.');
    // A newer photo may be waiting; it stays waiting.
    const waiting = request?.status === 'pending';
    return {
      live: null,
      request: waiting
        ? request
        : { ...(request || {}), by: live.by, ...(live.pet ? { pet: live.pet } : {}), status: 'declined', url: '', path: '', decidedBy: me, decidedAt: now, note: why || 'Taken down by team management.' },
      drop: live.path ? [live.path] : [],
      told: 'removed',
    };
  }
  if (!request || request.status !== 'pending') return note('That photo was already answered.');
  if (decision === 'decline')
    return {
      live,
      request: { ...request, status: 'declined', url: '', path: '', decidedBy: me, decidedAt: now, note: why || 'Team management didn’t approve this one.' },
      drop: request.path ? [request.path] : [],
      told: 'declined',
    };
  return {
    live: { by: request.by, url: request.url, path: request.path, w: request.w || 0, h: request.h || 0, caption: request.caption, at: now, decidedBy: me, ...(request.pet ? { pet: request.pet } : {}) },
    request: { ...request, status: 'approved', decidedBy: me, decidedAt: now, note: '' },
    drop: live?.path && live.path !== request.path ? [live.path] : [],
    told: 'approved',
  };
}

// The owner takes their photo back (both the waiting one and the showing
// one). Their request doc stays as an empty record so the daily limit holds.
export function removeCheck({ request, live, me }) {
  const has = (request && request.status !== 'removed') || live;
  if (!has) return note('There’s no photo to remove.');
  return {
    drop: [...new Set([request?.path, live?.path].filter(Boolean))],
    request: { by: request?.by || me, status: 'removed', url: '', path: '', caption: '', at: request?.at || 0, tries: request?.tries || null, ...(request?.pet || live?.pet ? { pet: request?.pet || live?.pet } : {}) },
  };
}

// What a person sees of their own photo: the one showing, and where the
// latest one stands.
export function viewPhoto({ request, live }) {
  const waiting = request?.status === 'pending' ? request : null;
  const declined = request?.status === 'declined' ? request : null;
  return { showing: live || null, waiting, declined };
}
