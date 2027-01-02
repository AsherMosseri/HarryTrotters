import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInAnonymously,
  signOut as fbSignOut,
} from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  getDoc,
  getDocFromCache,
  getDocFromServer,
  onSnapshot as fsOnSnapshot,
  serverTimestamp,
  writeBatch as fsWriteBatch,
  increment,
  deleteDoc as fsDeleteDoc,
  setDoc as fsSetDoc,
  updateDoc as fsUpdateDoc,
  deleteField,
  arrayUnion,
  arrayRemove,
  query,
  orderBy,
  limit,
  startAfter,
  getDocs,
  getDocsFromServer,
  FieldPath,
  where,
  waitForPendingWrites,
  runTransaction,
} from 'firebase/firestore';
import {
  getStorage,
  ref as fileRef,
  uploadBytes as fsUploadBytes,
  uploadBytesResumable as fsUploadBytesResumable,
  getDownloadURL,
  deleteObject as fsDeleteObject,
} from 'firebase/storage';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { FUNCTIONS_REGION, REQUESTS_TO, firebaseConfig, VAPID_KEY } from '../config.js';
import { pushSupport } from './push.js';
import {
  describeChanges,
  derivedFields,
  newTaskDefaults,
  newMilestoneDefaults,
  newPartDefaults,
  newRunDefaults,
  itemId,
  personId,
} from './diff.js';
import { withRemoved } from './merge.js';
import { checkPicks, myPicks, usesVoteButton } from '../../functions/shared/polls.js';
import { API_FNS } from '../../functions/shared/api.js';
import { RUNS_KEPT } from '../../functions/shared/checklists.js';
import { TASK_LISTS, applyListOp } from '../../functions/shared/taskLists.js';
import { OTHER as WISH_OTHER, categoryList, mergeCategories, newWish, partFromWish, statusPatch as wishStatusPatch, wishesIn } from '../../functions/shared/wishlist.js';
import { nameKey } from '../../functions/shared/team.js';
import { NEXT } from '../next.js';
import { swOptions } from '../offline.js';
import { forgetLists, listening } from './heard.js';
import { watchSignIn } from './signInCheck.js';
import { FILM_NEEDS_4, filmOf, nextAt, stopped } from '../film/rules.js';
import { serverNow } from '../serverTime.js';
import { browserIsOnline, forgetUnsent, heardFromServer, isOnline, needsInternet, setServerReachable, settleLeftover, trackWrite } from '../connection.js';

const app = initializeApp(firebaseConfig);
// Who this device is signed in as is kept on the device (the same places
// getAuth uses), so starting never has to wait for the network. Two things
// made it wait anyway, "Connecting…" for 11 seconds on one bar:
// - getAuth also sets up sign-in pop-ups, which the app doesn't use: on phones
//   and in Safari it loads Google's code and a hidden page for them, and
//   nothing starts until those have come or failed. Not set up here.
// - it asks the server about the saved account before saying who it is. With
//   no connection it just goes ahead with the saved one; now it always does.
//   Nothing is let in by that: the server checks the token on every read,
//   App.jsx checks the device's members doc on each open, and the question
//   itself is asked a few seconds later, behind the app (signInCheck.js).
// scripts/test-open.mjs checks that the SDK still has that step by this name;
// without it, starting would only be slow again.
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence] });
if (auth.reloadAndSetCurrentUserOrClear) auth.reloadAndSetCurrentUserOrClear = (user) => auth.directlySetCurrentUser(user);
watchSignIn({
  current: () => auth.currentUser,
  // The same as leaving, without asking a server that has already said no:
  // no more notifications here, and Sign in comes up.
  out: () => {
    saveToken('');
    forgetLists();
    try {
      localStorage.removeItem(`member-${auth.currentUser?.uid}`);
      localStorage.removeItem('loading-4'); // 4.0's loading screen (splash.js)
    } catch {
      /* private mode */
    }
    return fbSignOut(auth);
  },
});
const storage = getStorage(app);
// The offline copy of the team's data (IndexedDB, shared by every tab): the
// last-known schedule, tasks, checklists and chat stay readable with no
// internet, and writes made offline wait there and send when it's back.
// Everything the app is listening to stays in it however big it gets. Only
// once it passes CACHE_MAX is the oldest of the rest (older chat pages
// scrolled back to, lists closed long ago) cleared out, so it can't grow
// without end. (The team's data is far below that, so in practice nothing
// is cleared.)
const CACHE_MAX = 100 * 1024 * 1024;
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager(), cacheSizeBytes: CACHE_MAX }),
});

// Every listener, followed by heard.js: which lists the app really has, and
// which it hasn't heard about yet. The first answer usually comes from the
// offline copy. If that one is empty, it's held back until the server has
// answered: it may only mean the list was never saved here ("No tasks yet" to
// someone with ten). With no answer coming (offline, or HOLD is up), it's
// passed on after all, so a page isn't left on "Loading…".
const HOLD = 12000;
const isEmpty = (snap) => (snap.docs ? snap.empty : !snap.exists());
function onSnapshot(ref, ...rest) {
  const opts = typeof rest[0] === 'function' ? null : rest.shift();
  const [next, onError] = rest;
  const report = listening();
  // The ones that ask for metadata tell a saved answer from the server's themselves.
  const started = Date.now();
  const holdFor = () => (browserIsOnline() ? Math.max(0, HOLD - (Date.now() - started)) : 0);
  if (opts?.includeMetadataChanges) {
    let wait = null;
    const stop = fsOnSnapshot(
      ref,
      opts,
      (snap) => {
        clearTimeout(wait);
        if (!snap.metadata.fromCache) report('sure', isEmpty(snap));
        else if (!isEmpty(snap)) report('heard');
        else wait = setTimeout(() => report('stuck'), holdFor());
        next(snap);
      },
      (e) => {
        clearTimeout(wait);
        report('refused');
        onError?.(e);
      },
    );
    return () => {
      clearTimeout(wait);
      stop();
    };
  }
  let sure = false;
  let passed = false; // it has been told something already
  let held = null; // the empty answer waiting
  let timer = null;
  let stopAsking = null;
  const answered = () => {
    sure = true;
    clearTimeout(timer);
    stopAsking?.();
    stopAsking = null;
  };
  const pass = () => {
    clearTimeout(timer);
    const snap = held;
    held = null;
    passed = true;
    if (!snap) return;
    next(snap);
    if (!sure) report('stuck'); // not an answer: nothing is saved here and nobody has said
  };
  const got = (snap) => {
    if (!snap.metadata.fromCache && !sure) answered();
    if (!sure && !passed && isEmpty(snap)) {
      held = snap;
      clearTimeout(timer);
      timer = setTimeout(pass, holdFor());
    } else {
      clearTimeout(timer);
      held = null;
      passed = true;
      next(snap);
    }
    if (sure) report('sure', isEmpty(snap));
    else if (!isEmpty(snap)) report('heard');
    // The server saying "yes, that's still right" isn't news to a listener
    // like this one, so ask to be told that once.
    if (!sure && !stopAsking)
      stopAsking = fsOnSnapshot(
        ref,
        { includeMetadataChanges: true },
        (s) => {
          if (s.metadata.fromCache || sure) return;
          answered();
          pass();
          report('sure', isEmpty(s));
        },
        () => {},
      );
  };
  const failed = (e) => {
    clearTimeout(timer);
    stopAsking?.();
    stopAsking = null;
    report('refused'); // nothing more is coming: the screen says what it can
    onError?.(e);
  };
  const stop = opts ? fsOnSnapshot(ref, opts, got, failed) : fsOnSnapshot(ref, got, failed);
  return () => {
    clearTimeout(timer);
    stopAsking?.();
    stopAsking = null;
    stop();
  };
}

// Writes land in the offline copy at once, but the server's "done" only comes
// with a connection. With none (or Wi-Fi that's connected but dead) a screen
// that waits for it would wait forever, so once the write is safely queued we
// carry on. A late refusal from the rules just takes the change back out.
// Each write is counted as waiting to send until the server answers it (the
// offline strip's "3 changes waiting to send"; connection.js trackWrite),
// except quiet ones: background bookkeeping (who's online, what you've read).
const SAVE_WAIT = 6000;
function queued(p, quiet = false) {
  if (!quiet) trackWrite(p);
  p.then(heardFromServer, () => {});
  return Promise.race([p, new Promise((r) => setTimeout(r, isOnline() ? SAVE_WAIT : 0))]);
}
const setDoc = (...a) => queued(fsSetDoc(...a));
const updateDoc = (...a) => queued(fsUpdateDoc(...a));
const deleteDoc = (...a) => queued(fsDeleteDoc(...a));
const quietSetDoc = (...a) => queued(fsSetDoc(...a), true);
const quietDeleteDoc = (...a) => queued(fsDeleteDoc(...a), true);
// Counted like the others, but this one says whether the server really did it
// (it waits as long as that takes: race it).
const deleteHeard = (...a) => sureOf(fsDeleteDoc(...a));
// A person's change made in a transaction is waiting to send too.
const sending = (...a) => trackWrite(runTransaction(...a));
function sureOf(p) {
  queued(p);
  return p.then(() => true, () => false);
}
function writeBatch(dbRef, { quiet = false } = {}) {
  const batch = fsWriteBatch(dbRef);
  const commit = batch.commit.bind(batch);
  batch.commit = () => queued(commit(), quiet);
  return batch;
}
// Changes made on an earlier visit that were still waiting when the app
// closed: counted until Firestore has sent everything it had waiting.
settleLeftover(waitForPendingWrites(db));

// Firestore throws on undefined anywhere in what it's given: left out instead.
const noUndefined = (x) =>
  Array.isArray(x) ? x.map(noUndefined) : x && Object.getPrototypeOf(x) === Object.prototype ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).map(([k, v]) => [k, noUndefined(v)])) : x;

// Coins can't wait offline (coin safety): a spend or grant queued on the
// device would show before the server has taken it. Refused at once instead.
const coinWrite = (write) => (isOnline() ? write() : Promise.reject(needsInternet()));

// Pictures, files and anything else that goes through Storage can't wait in
// the offline copy: say so right away instead of hanging.
const UPLOAD_OFFLINE = 'Needs a connection to upload. Try again when you’re back online.';
const uploadBytes = (...a) => (browserIsOnline() ? fsUploadBytes(...a) : Promise.reject(needsInternet(UPLOAD_OFFLINE)));
const deleteObject = (...a) => (browserIsOnline() ? fsDeleteObject(...a) : Promise.reject(needsInternet()));
function uploadBytesResumable(...a) {
  if (!browserIsOnline()) throw needsInternet(UPLOAD_OFFLINE);
  return fsUploadBytesResumable(...a);
}

// The app's callables go through one always-warm server function, `api`
// (functions/api.js), which runs the same code as the function of that name,
// so a tap never waits for a sleeping one to start. The names it takes are in
// functions/shared/api.js; the others (ftcEvents, recap) are called directly.
// Before the first one, the app asks `api` once whether it's live and which
// names it takes. Not deployed yet (or an older one): those calls go to the
// functions by name, as before, and it asks again in a couple of minutes.
// The question comes first so a request is never sent twice.
const API_ROUTED = new Set(API_FNS);
const API_RETRY = 2 * 60000;
let apiProbe = null; // { at, live, names: Promise<Set | null> }
function apiNames() {
  if (apiProbe && (apiProbe.live || Date.now() - apiProbe.at < API_RETRY)) return apiProbe.names;
  const probe = { at: Date.now(), live: false };
  probe.names = httpsCallable(getFunctions(app, FUNCTIONS_REGION), 'api', { timeout: 10000 })({ fn: 'ping' }).then(
    (r) => {
      probe.live = true;
      return new Set(Array.isArray(r.data?.fns) ? r.data.fns : []);
    },
    () => null,
  );
  apiProbe = probe;
  return probe.names;
}

// Server functions (coins, games, market, accounts…) only work online. Offline
// they say so plainly at once instead of spinning.
function callable(name, { timeout = 30000, offline } = {}) {
  const fns = getFunctions(app, FUNCTIONS_REGION);
  const direct = httpsCallable(fns, name, { timeout });
  const viaApi = API_ROUTED.has(name) ? httpsCallable(fns, 'api', { timeout }) : null;
  async function call(data) {
    if (viaApi && (await apiNames())?.has(name)) {
      try {
        return await viaApi({ fn: name, data });
      } catch (e) {
        // `api` doesn't take this name (nothing ran): ask the function itself.
        if (e?.code === 'functions/invalid-argument' && e.details?.unknownFn) return direct(data);
        throw e;
      }
    }
    return direct(data);
  }
  return async (data) => {
    if (!browserIsOnline()) throw needsInternet(offline);
    try {
      return await call(data);
    } catch (e) {
      // No answer at all (the same codes the server uses for its own bugs, so only when offline).
      if (!isOnline() && ['functions/internal', 'functions/unavailable', 'functions/deadline-exceeded'].includes(e?.code)) throw needsInternet(offline);
      // A function that isn't live yet (not found), or one that failed without saying why
      // ("internal"), which is what the first minutes after a deploy look like.
      if (e?.code === 'functions/not-found' || (e?.code === 'functions/internal' && /^internal(\s*\[\d+\])?$/i.test(String(e.message || ''))))
        throw Object.assign(new Error('This part isn’t available yet. Try again in a minute.'), { code: e.code });
      // Online but no answer (a slow connection, or the minutes of a deploy).
      if (['functions/unavailable', 'functions/deadline-exceeded'].includes(e?.code))
        throw Object.assign(new Error('Can’t reach the server right now. Try again in a minute.'), { code: e.code });
      throw e;
    }
  };
}

// Whether Firestore's live listener is really talking to the server: a
// listener on a small public doc reports "from cache" once it isn't. Starts
// when the device is signed in.
let watchingServer = false;
function watchServer() {
  if (watchingServer) return;
  watchingServer = true;
  let seen = false; // heard from the server at least once
  let timer = null;
  onSnapshot(
    namesDoc,
    { includeMetadataChanges: true },
    (snap) => {
      clearTimeout(timer);
      if (!snap.metadata.fromCache) {
        seen = true;
        return setServerReachable(true);
      }
      // The first answer is often the cached copy while the server connects.
      if (seen) setServerReachable(false);
      else timer = setTimeout(() => setServerReachable(false), 5000);
    },
    () => {},
  );
}

const tasksCol = collection(db, 'tasks');
// members/{uid}: who a device is signed in as (written by the account function
// after a password check; only readable by that device); people/{uid} is the
// public name list everyone on the team can read.
const membersCol = collection(db, 'members');
const peopleCol = collection(db, 'people');
const milestonesCol = collection(db, 'milestones');
const rolesCol = collection(db, 'roles');
const settingsDoc = doc(db, 'settings', 'team');
// Name changes made by managers; readable before joining so the join screen is current.
const namesDoc = doc(db, 'settings', 'names');
const partsCol = collection(db, 'parts');
// Robot wishlist (functions/shared/wishlist.js); its categories are in settings/wishlist.
const wishesCol = collection(db, 'wishes');
const wishCatsDoc = doc(db, 'settings', 'wishlist');
// Kudos (4.0, functions/shared/kudos.js): the team reads them, only the kudos function writes.
const kudosCol = collection(db, 'kudos');
const checklistsCol = collection(db, 'checklists');
const resourcesCol = collection(db, 'resources');
const diagramsCol = collection(db, 'diagrams');
const notesCol = collection(db, 'notes');
const runsCol = collection(db, 'runs');
const matchesCol = collection(db, 'matches');
const batteriesCol = collection(db, 'batteries');
const channelsCol = collection(db, 'channels');
const dmsCol = collection(db, 'dms');
const profilesCol = collection(db, 'profiles');
const presenceCol = collection(db, 'presence');
const emojiCol = collection(db, 'emoji');
const stickersCol = collection(db, 'stickers');
const requestsCol = collection(db, 'requests');
const shiftsCol = collection(db, 'shifts');
const labLogsCol = collection(db, 'labLogs');
const shiftPlansCol = collection(db, 'shiftPlans');
const checkinsCol = collection(db, 'checkins');
const shiftEditsCol = collection(db, 'shiftEdits');
const shiftRequestsCol = collection(db, 'shiftRequests');
const isDm = (conv) => conv.startsWith('dm:');
const convCol = (conv) => (isDm(conv) ? collection(dmsCol, conv.slice(3), 'messages') : collection(channelsCol, conv, 'messages'));
const convFolder = (conv) => `chat/${conv.replace(':', '-')}`;
const robotVersionsCol = collection(db, 'robotVersions');
const robotPinsCol = collection(db, 'robotPins');
const robotLayoutsCol = collection(db, 'robotLayouts');
const inboxCol = (name) => collection(db, 'inbox', personId(name), 'items');
const pushTokensCol = collection(db, 'pushTokens');
const PUSH_TOKEN_KEY = 'ftc32313-push-token';

// Registers the service worker and gets this device's push address (token).
async function pushToken() {
  const { getMessaging, getToken } = await import('firebase/messaging');
  const reg = await navigator.serviceWorker.register('./sw.js', swOptions);
  await navigator.serviceWorker.ready;
  const opts = { serviceWorkerRegistration: reg, ...(VAPID_KEY ? { vapidKey: VAPID_KEY } : {}) };
  try {
    return await getToken(getMessaging(app), opts);
  } catch (e) {
    // Safari sometimes fails the very first registration; once more usually works.
    console.warn('getToken, retrying', e);
    await new Promise((r) => setTimeout(r, 1500));
    return getToken(getMessaging(app), opts);
  }
}
const savedToken = () => {
  try {
    return localStorage.getItem(PUSH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
};
const saveToken = (t) => {
  try {
    if (t) localStorage.setItem(PUSH_TOKEN_KEY, t);
    else localStorage.removeItem(PUSH_TOKEN_KEY);
  } catch {
    /* private mode: the token is still saved in the database */
  }
};
// This device's notification subscription, ended without asking the server
// (signing out with no Wi-Fi): what's still sent to it goes nowhere.
let leavingUid = ''; // the account that's signing out (leave)
async function endPushHere() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    await (await reg?.pushManager?.getSubscription())?.unsubscribe();
  } catch {
    /* no subscription here */
  }
}

const millis = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : (v ?? null));

function readDoc(snap) {
  const data = snap.data({ serverTimestamps: 'estimate' });
  const out = { id: snap.id, ...data };
  for (const k of ['createdAt', 'updatedAt', 'completedAt', 'at', 'joinedAt', 'deletedAt']) {
    if (k in out) out[k] = millis(out[k]);
  }
  return out;
}

// A deleted message's pictures and files.
async function deleteMessageFiles(msg) {
  if (msg.photo) await deletePhotoFiles(msg.photo);
  for (const f of msg.files || []) await deleteObject(fileRef(storage, f.path)).catch(() => {});
  if (msg.gif?.path) await deleteObject(fileRef(storage, msg.gif.path)).catch(() => {});
}

// Who uploaded a file (this device's sign-in): kept on the file, so the
// uploader can delete it later (storage.rules; team management can always).
const uploadedBy = () => ({ customMetadata: { uid: auth.currentUser?.uid || '' } });

// Uploads a full-size and thumbnail JPEG under folder/; returns where they live.
async function uploadPhoto(folder, { full, thumb }) {
  const id = itemId();
  const base = `${folder}/${id}`;
  const [url, thumbUrl] = await Promise.all(
    [
      [`${base}.jpg`, full],
      [`${base}-thumb.jpg`, thumb],
    ].map(async ([path, blob]) => {
      const r = fileRef(storage, path);
      await uploadBytes(r, blob, { contentType: 'image/jpeg', ...uploadedBy() });
      return getDownloadURL(r);
    }),
  );
  return { id, path: base, url, thumbUrl };
}

async function deletePhotoFiles(photo) {
  await Promise.all(
    [`${photo.path}.jpg`, `${photo.path}-thumb.jpg`].map((p) =>
      deleteObject(fileRef(storage, p)).catch((e) => {
        // Not there, or someone else's upload (only its uploader and team
        // management delete it): the post or task goes anyway.
        if (e.code !== 'storage/object-not-found' && e.code !== 'storage/unauthorized') throw e;
      }),
    ),
  );
}

const actorFields = (actor) => ({ by: actor.name, byUid: actor.uid });
// A shiftEdits record: the shift's times before (null for a new one) and after (null when deleted).
const editRecord = (shift, kind, after, actor, at, requestId) => ({
  shiftId: shift.id,
  person: shift.person,
  kind,
  ...actorFields(actor),
  at,
  before: shift.start != null ? { start: shift.start, end: shift.end ?? null } : null,
  after,
  ...(requestId ? { requestId } : {}),
});

async function callLearn(name, data) {
  return (await callable(name)(data)).data;
}

// A members/{uid} doc as the app uses it (pending: a new name waiting for
// team management).
function memberOf(snap) {
  if (!snap.exists()) return null;
  const d = snap.data();
  return { name: d.name, admin: d.admin === true, via: d.via || '', ...(d.pending === true && { pending: true }) };
}

export const firebaseStore = {
  mode: 'firebase',

  // Every device gets a silent anonymous account; signing in with a name and
  // password (the account function) is what actually grants access.
  onAuth(cb, onError) {
    return onAuthStateChanged(auth, (user) => {
      if (user) {
        watchServer();
        cb({ uid: user.uid });
      } else signInAnonymously(auth).catch(onError);
    });
  },

  async getMember(uid) {
    try {
      return memberOf(await getDoc(doc(membersCol, uid)));
    } catch (err) {
      if (err.code === 'permission-denied') return null;
      throw err;
    }
  },
  // Every signed-in device watches its own members doc: a waiting device sees
  // the pending mark go away when they let it in, and the doc goes when team
  // management turns it away or removes the person. cb(member, { cached }):
  // cached is true for an answer from the device's saved copy, which can't
  // tell that the doc is gone (offline, or the server hasn't answered yet).
  subscribeMember(uid, cb, onError) {
    return onSnapshot(doc(membersCol, uid), (snap) => cb(memberOf(snap), { cached: snap.metadata.fromCache }), onError);
  },
  // This device was signed out by the server: stop pushes it would get.
  forgetDevice() {
    saveToken('');
    forgetLists();
  },
  // New names waiting to be let in (team management only; the account
  // function's approve / turnAway answers them).
  subscribeJoinRequests(cb, onError) {
    return onSnapshot(collection(db, 'joinRequests'), (snap) => cb(snap.docs.map(readDoc).sort((a, b) => (a.at || 0) - (b.at || 0))), onError);
  },

  // Accounts (functions/index.js account): status, create, signIn, change,
  // list, reset. Returns { ok, member } or { error } (or what was asked for).
  async account(data) {
    const call = callable('account', { offline: 'Needs a connection. Get online and try again.' });
    try {
      return (await call(data)).data;
    } catch (e) {
      // No answer from the server (the minutes during a deploy before the
      // account function is up): say so instead of "internal".
      if (['functions/internal', 'functions/not-found'].includes(e?.code))
        throw Object.assign(new Error('Can’t reach the server right now. Try again in a minute.'), { code: e.code });
      throw e;
    }
  },
  // A new device's team code: the server checks it (and limits wrong tries)
  // and gives the team's names to pick from. { names } or { error }.
  async signInNames(code) {
    const call = callable('signInNames', { offline: 'Needs a connection. Get online and try again.' });
    try {
      return (await call({ code })).data;
    } catch (e) {
      if (['functions/internal', 'functions/not-found'].includes(e?.code))
        throw Object.assign(new Error('Can’t reach the server right now. Try again in a minute.'), { code: e.code });
      throw e;
    }
  },
  // Asher asked to reset this person's password (they answer with account()).
  subscribeResetRequest(name, cb) {
    return onSnapshot(
      doc(db, 'resetRequests', personId(name)),
      (snap) => cb(snap.exists() ? snap.data() : null),
      () => cb(null),
    );
  },
  // Setting up a name on a new device: the rules accept this only with the
  // right team code (after signInNames said so), and the account function
  // then lets the name get a password.
  saveSetupTicket(uid, name, code) {
    return setDoc(doc(db, 'setupTickets', uid), { name, code: code.trim().toLowerCase(), at: Date.now() });
  },

  // Forget this device; it gets a fresh anonymous account and must re-enter the code.
  // hurry: a promise that resolves when they'd rather not wait (switchUser.js).
  async leave({ hurry = new Promise(() => {}) } = {}) {
    leavingUid = auth.currentUser?.uid || '';
    const enough = Promise.race([hurry, new Promise((r) => setTimeout(r, isOnline() ? SAVE_WAIT : 0))]).then(() => false);
    const offline = auth.currentUser ? Promise.race([deleteDoc(doc(presenceCol, auth.currentUser.uid)).catch(() => {}), hurry]) : null;
    // Stop sending this person's notifications to a device they've left.
    const token = savedToken();
    if (token) {
      const gone = deleteHeard(doc(pushTokensCol, token));
      // The server hasn't said it's gone, and once they're signed out this
      // device can't ask again: end its subscription, so what's still sent to
      // it reaches nobody.
      if (!(await Promise.race([gone, enough]))) await Promise.race([endPushHere(), new Promise((r) => setTimeout(r, 1000))]);
    }
    saveToken('');
    forgetLists();
    globalThis.caches?.delete('robot-files').catch(() => {}); // bigModel.js
    await offline;
    if (auth.currentUser) {
      try {
        localStorage.removeItem(`member-${auth.currentUser.uid}`);
        localStorage.removeItem('loading-4'); // 4.0's loading screen (splash.js)
      } catch {
        /* private mode */
      }
    }
    return fbSignOut(auth).then(forgetUnsent, (e) => {
      leavingUid = '';
      throw e;
    });
  },

  // Notifications (written by the Cloud Functions in functions/).
  subscribeInbox(name, cb, onError) {
    return onSnapshot(query(inboxCol(name), orderBy('at', 'desc'), limit(40)), (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  markInboxRead(name, ids, read = true) {
    const batch = writeBatch(db, { quiet: true });
    for (const id of ids) batch.update(doc(inboxCol(name), id), { read });
    return batch.commit();
  },
  clearInbox(name, ids) {
    const batch = writeBatch(db);
    for (const id of ids) batch.delete(doc(inboxCol(name), id));
    return batch.commit();
  },

  // Phone notifications on this device: 'on', 'off', 'blocked', 'home-screen'
  // (iPhone/iPad: only works from the Home Screen app), or 'unsupported'.
  pushStatus() {
    if (NEXT) return 'next';
    const support = pushSupport();
    if (support !== 'ok') return support;
    if (Notification.permission === 'denied') return 'blocked';
    return Notification.permission === 'granted' && savedToken() ? 'on' : 'off';
  },
  // Call straight from a tap: Safari only shows the permission prompt then.
  async enablePush(actor) {
    if (NEXT) return 'next';
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return this.pushStatus();
    const token = await pushToken();
    const old = savedToken();
    if (old && old !== token) await deleteDoc(doc(pushTokensCol, old)).catch(() => {});
    await setDoc(doc(pushTokensCol, token), { uid: actor.uid, person: actor.name, ua: navigator.userAgent.slice(0, 200), at: Date.now() });
    saveToken(token);
    return 'on';
  },
  async disablePush() {
    const token = savedToken();
    saveToken('');
    if (!token) return 'off';
    await deleteDoc(doc(pushTokensCol, token)).catch(() => {});
    const { getMessaging, deleteToken } = await import('firebase/messaging');
    await deleteToken(getMessaging(app)).catch(() => {});
    return 'off';
  },
  // On each visit: tokens can change, and the device may now be someone else's.
  async refreshPush(actor) {
    if (this.pushStatus() !== 'on') return;
    const token = await pushToken();
    if (token !== savedToken()) await deleteDoc(doc(pushTokensCol, savedToken())).catch(() => {});
    await setDoc(doc(pushTokensCol, token), { uid: actor.uid, person: actor.name, ua: navigator.userAgent.slice(0, 200), at: Date.now() });
    saveToken(token);
  },

  subscribePeople(cb, onError) {
    return onSnapshot(peopleCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },

  subscribeTasks(cb, onError) {
    return onSnapshot(tasksCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },

  async createTask(data, actor) {
    const ref = doc(tasksCol);
    const batch = writeBatch(db);
    batch.set(ref, {
      ...newTaskDefaults(data),
      createdAt: serverTimestamp(),
      createdBy: actor.name,
      updatedAt: serverTimestamp(),
      updatedBy: actor.name,
      completedAt: data.status === 'done' ? serverTimestamp() : null,
    });
    batch.set(doc(collection(ref, 'activity')), { type: 'created', ...actorFields(actor), at: serverTimestamp() });
    await batch.commit();
    return ref.id;
  },

  async updateTask(id, patch, actor, prev) {
    const changes = describeChanges(prev, patch);
    if (!changes.length) return;
    const ref = doc(tasksCol, id);
    const batch = writeBatch(db);
    batch.update(ref, {
      ...patch,
      ...derivedFields(prev, patch, serverTimestamp()),
      updatedAt: serverTimestamp(),
      updatedBy: actor.name,
    });
    for (const c of changes) {
      batch.set(doc(collection(ref, 'activity')), { ...c, ...actorFields(actor), at: serverTimestamp() });
    }
    await batch.commit();
  },

  // One change to a task's checklist or links (shared/taskLists.js), applied
  // to the newest copy: in a transaction when online, so two people ticking
  // steps at once don't undo each other; offline, to this device's copy
  // (it goes through when the Wi-Fi is back).
  async updateTaskList(id, field, op, actor, local) {
    if (!TASK_LISTS.includes(field)) throw new Error('That isn’t a list on a task.');
    const ref = doc(tasksCol, id);
    const same = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);
    if (isOnline()) {
      try {
        await sending(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) return;
          const prev = snap.data();
          const next = applyListOp(prev[field], op);
          if (same(next, prev[field])) return;
          tx.update(ref, { [field]: next, updatedAt: serverTimestamp(), updatedBy: actor.name });
          for (const c of describeChanges(prev, { [field]: next })) {
            tx.set(doc(collection(ref, 'activity')), { ...c, ...actorFields(actor), at: serverTimestamp() });
          }
        });
        return;
      } catch (e) {
        // The connection went: save it the offline way below. A refusal is a refusal.
        if (!['unavailable', 'deadline-exceeded', 'failed-precondition', 'aborted'].includes(e?.code)) throw e;
      }
    }
    const next = applyListOp(local?.[field], op);
    if (same(next, local?.[field])) return;
    return firebaseStore.updateTask(id, { [field]: next }, actor, local);
  },

  // Take it: you on a task nobody has. true once it's yours, false if someone
  // got there first (or it's gone): checked on the server's copy in the same
  // transaction, so it never replaces them, whoever you are. With no internet
  // it waits and adds you beside whoever's on it by then.
  async takeTask(id, actor, local) {
    const ref = doc(tasksCol, id);
    const mine = { assignees: [actor.name] };
    const log = (prev) => describeChanges(prev, mine).map((c) => ({ ...c, ...actorFields(actor), at: serverTimestamp() }));
    if (isOnline()) {
      try {
        return await sending(db, async (tx) => {
          const now = (await tx.get(ref)).data();
          if (!now || now.deletedAt || now.assignees?.length) return false;
          tx.update(ref, { ...mine, updatedAt: serverTimestamp(), updatedBy: actor.name });
          for (const c of log(now)) tx.set(doc(collection(ref, 'activity')), c);
          return true;
        });
      } catch (e) {
        // Look once more to say what happened. Someone's save can land between
        // this one's look and its save: the rules don't let a member take them
        // off, so they refuse this one, and a refusal isn't tried again. Or the
        // connection dropped for a moment, with this one saved or not.
        const now = (await getDocFromServer(ref).catch(() => null))?.data();
        if (now?.assignees?.length) return now.assignees.includes(actor.name);
        // The connection went: save it the offline way below. A refusal is a refusal.
        if (!['unavailable', 'deadline-exceeded', 'failed-precondition', 'aborted'].includes(e?.code)) throw e;
      }
    }
    const batch = writeBatch(db);
    batch.update(ref, { assignees: arrayUnion(actor.name), updatedAt: serverTimestamp(), updatedBy: actor.name });
    for (const c of log(local)) batch.set(doc(collection(ref, 'activity')), c);
    await batch.commit();
    return true;
  },

  // "Deleting" moves a task to Recently deleted; it can be restored for 30 days.
  async trashTask(id, actor, restore = false) {
    const ref = doc(tasksCol, id);
    const batch = writeBatch(db);
    batch.update(ref, { deletedAt: restore ? null : serverTimestamp(), deletedBy: restore ? '' : actor.name });
    batch.set(doc(collection(ref, 'activity')), {
      type: 'change',
      field: 'deleted',
      to: restore ? 'restored' : 'deleted',
      ...actorFields(actor),
      at: serverTimestamp(),
    });
    await batch.commit();
  },

  // Permanent delete (managers only, per the rules), including photo files.
  async deleteTask(id, photos = []) {
    await deleteDoc(doc(tasksCol, id));
    await Promise.all(photos.map(deletePhotoFiles));
  },

  // Photos: a full-size and a thumbnail JPEG in Cloud Storage; the task keeps
  // their URLs in a `photos` array (arrayUnion, so simultaneous uploads don't clash).
  async addTaskPhoto(taskId, { full, thumb, width, height }, actor) {
    const photo = { ...(await uploadPhoto(`tasks/${taskId}`, { full, thumb })), width, height, by: actor.name, at: Date.now() };
    const ref = doc(tasksCol, taskId);
    const batch = writeBatch(db);
    batch.update(ref, { photos: arrayUnion(photo), updatedAt: serverTimestamp(), updatedBy: actor.name });
    batch.set(doc(collection(ref, 'activity')), {
      type: 'change',
      field: 'photos',
      to: 'added',
      ...actorFields(actor),
      at: serverTimestamp(),
    });
    await batch.commit();
  },

  async removeTaskPhoto(taskId, photo, actor) {
    const ref = doc(tasksCol, taskId);
    const batch = writeBatch(db);
    batch.update(ref, { photos: arrayRemove(photo), updatedAt: serverTimestamp(), updatedBy: actor.name });
    batch.set(doc(collection(ref, 'activity')), {
      type: 'change',
      field: 'photos',
      to: 'removed',
      ...actorFields(actor),
      at: serverTimestamp(),
    });
    await batch.commit();
    await deletePhotoFiles(photo);
  },

  subscribeActivity(taskId, cb, onError) {
    // Sorted client-side so pending server timestamps (local estimates) order correctly.
    return onSnapshot(
      collection(tasksCol, taskId, 'activity'),
      (snap) => cb(snap.docs.map(readDoc).sort((a, b) => (a.at ?? 0) - (b.at ?? 0))),
      onError,
    );
  },

  async addComment(taskId, text, actor) {
    const ref = doc(tasksCol, taskId);
    const batch = writeBatch(db);
    batch.set(doc(collection(ref, 'activity')), { type: 'comment', text, ...actorFields(actor), at: serverTimestamp() });
    batch.update(ref, { commentCount: increment(1) });
    await batch.commit();
  },

  subscribeMilestones(cb, onError) {
    return onSnapshot(milestonesCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },

  async createMilestone(data, actor) {
    const ref = doc(milestonesCol);
    await setDoc(ref, {
      ...newMilestoneDefaults(data),
      createdAt: serverTimestamp(),
      createdBy: actor.name,
      updatedAt: serverTimestamp(),
      updatedBy: actor.name,
    });
    return ref.id;
  },

  updateMilestone(id, patch, actor) {
    return setDoc(doc(milestonesCol, id), { ...patch, updatedAt: serverTimestamp(), updatedBy: actor.name }, { merge: true });
  },

  // Also unlinks the milestone's tasks so they don't point at nothing.
  async deleteMilestone(id, taskIds) {
    const batch = writeBatch(db);
    batch.delete(doc(milestonesCol, id));
    for (const t of taskIds) batch.update(doc(tasksCol, t), { milestoneId: '' });
    await batch.commit();
  },

  subscribeRoles(cb, onError) {
    return onSnapshot(rolesCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },

  saveRole(id, data, actor) {
    return setDoc(doc(rolesCol, id), { ...data, updatedAt: serverTimestamp(), updatedBy: actor.name });
  },

  subscribeNames(cb, onError) {
    return onSnapshot(namesDoc, (snap) => cb((snap.exists() && snap.data().renames) || {}), onError);
  },
  // Team management besides the owner (settings/managers, written by the
  // server only): null until that doc exists (functions/shared/roster.js).
  subscribeManagers(cb, onError) {
    return onSnapshot(doc(db, 'settings', 'managers'), (snap) => cb(snap.exists() ? snap.data() : null), onError);
  },

  // Renames go through the server (functions/renames.js): it checks the new
  // name (not a manager's, Asher's or anyone else's), records it, and moves
  // the person's tasks, milestones, DMs and org-chart entry. { ok } or { error }.
  async renamePerson(oldName, newName, role) {
    return (await callable('renamePerson')({ from: oldName, to: newName, role })).data;
  },

  subscribeSettings(cb, onError) {
    return onSnapshot(settingsDoc, (snap) => cb(snap.exists() ? snap.data() : {}), onError);
  },

  // A merge: a key a map no longer has has to be GONE in the patch (merge.js), not just left out.
  saveSettings(patch, actor) {
    return setDoc(settingsDoc, { ...withRemoved(patch, deleteField), updatedAt: serverTimestamp(), updatedBy: actor.name }, { merge: true });
  },
  // Team management marks someone inactive or keeps them active (Roster);
  // mode '' clears it, back to the 3-week rule (functions/shared/activity.js).
  // Through the server (functions/managers.js activeMode): a manager's status
  // is the owner's to set. { ok } or { error }.
  async setActiveMode(name, mode) {
    return (await callable('activeMode')({ name, mode })).data;
  },
  // The owner makes someone team management or not (functions/managers.js).
  async setManager(name, on) {
    return (await callable('setManager')({ name, on })).data;
  },
  // The whole ads setup at once (mergeFields, so turned-off overrides go away).
  saveAdSettings(ads, actor) {
    return setDoc(
      settingsDoc,
      { ads, updatedAt: serverTimestamp(), updatedBy: actor.name },
      { mergeFields: ['ads', 'updatedAt', 'updatedBy'] },
    );
  },
  // Pretend-ad views and taps, one doc per ad, added up from every device.
  subscribeAdStats(cb) {
    return onSnapshot(
      collection(db, 'adStats'),
      (snap) => cb(Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]))),
      () => {},
    );
  },
  bumpAdStats(counts, name) {
    const batch = writeBatch(db);
    if (name) {
      const views = Object.values(counts).reduce((t, c) => t + (c.views || 0), 0);
      const taps = Object.values(counts).reduce((t, c) => t + (c.taps || 0), 0);
      batch.set(
        doc(db, 'adPeople', personId(name)),
        { name, views: increment(Math.min(views, 2000)), taps: increment(Math.min(taps, 100)) },
        { merge: true },
      );
    }
    for (const [id, c] of Object.entries(counts)) {
      batch.set(
        doc(db, 'adStats', id),
        { views: increment(Math.min(c.views || 0, 500)), taps: increment(Math.min(c.taps || 0, 50)) },
        { merge: true },
      );
    }
    return batch.commit();
  },
  // Jackson coins ledger: spending, gifts, and Asher's bonuses.
  // On an error, keep what was there (an empty ledger would hand back every
  // coin spent and every prize claimed today).
  // cb(entries, { cached }): cached is true while the answer is this device's
  // saved copy, which can be only part of the ledger (subscribeMyCoins saves
  // just one person's entries); it's called again once the server's is in.
  subscribeCoins(cb) {
    let cachedBefore = null;
    return onSnapshot(
      collection(db, 'coins'),
      { includeMetadataChanges: true },
      (snap) => {
        const cached = snap.metadata.fromCache;
        // Only a write of yours being confirmed: nothing new to count.
        if (cached === cachedBefore && !snap.docChanges().length) return;
        cachedBefore = cached;
        cb(snap.docs.map(readDoc), { cached });
      },
      (e) => console.warn('coins', e),
    );
  },
  // Only the entries one person's balance is counted from: theirs, sent by
  // them, or sent to them, under any name they've had (names: their current
  // name first, then the old ones). The same three reads the server makes for
  // a balance (functions/index.js freshCoins), so both count the same entries.
  // cb gets nothing until all three have answered (a part of the ledger would
  // be a wrong balance).
  subscribeMyCoins(names, cb) {
    const spellings = [...new Set(names)].slice(0, 30);
    const parts = {};
    const send = () => {
      if (Object.keys(parts).length < 3) return;
      const all = new Map();
      for (const list of Object.values(parts)) for (const x of list) all.set(x.id, x);
      // In id order, like the whole collection comes.
      cb([...all.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)));
    };
    const offs = ['person', 'from', 'to'].map((field) =>
      onSnapshot(
        query(collection(db, 'coins'), where(field, 'in', spellings)),
        (snap) => {
          parts[field] = snap.docs.map(readDoc);
          send();
        },
        (e) => console.warn('coins', field, e),
      ),
    );
    return () => offs.forEach((off) => off());
  },
  addCoinTx(tx) {
    return coinWrite(() => setDoc(doc(collection(db, 'coins')), { ...tx, at: Date.now() }));
  },
  deleteCoinTx(id) {
    return coinWrite(() => deleteDoc(doc(db, 'coins', id)));
  },
  // The market and pets (functions/market.js). Perks are team management's to
  // add and change; buying, tournaments and pets go through the server:
  // market('buy' | 'joinTournament' | 'marketManage' | 'pet', data) → { ok } or { note }.
  subscribePerks(cb) {
    return onSnapshot(
      collection(db, 'perks'),
      (snap) => cb(snap.docs.map(readDoc)),
      (e) => console.warn('perks', e),
    );
  },
  savePerk(id, data, actor) {
    const ref = id ? doc(db, 'perks', id) : doc(collection(db, 'perks'));
    return setDoc(ref, { ...data, by: actor.name, ...(id ? { updatedAt: Date.now() } : { at: Date.now() }) }, { merge: true });
  },
  deletePerk(id) {
    return deleteDoc(doc(db, 'perks', id));
  },
  subscribePurchases(cb) {
    return onSnapshot(
      collection(db, 'purchases'),
      (snap) => cb(snap.docs.map(readDoc)),
      (e) => console.warn('purchases', e),
    );
  },
  subscribePets(cb) {
    return onSnapshot(
      collection(db, 'pets'),
      (snap) => cb(snap.docs.map(readDoc)),
      (e) => console.warn('pets', e),
    );
  },
  // Offers to give a pet away that you made or got (the rules let you read
  // only those); the two lists are joined here.
  subscribePetGifts(name, cb) {
    const parts = { from: [], to: [] };
    const send = () => cb([...parts.from, ...parts.to.filter((g) => !parts.from.some((x) => x.id === g.id))]);
    const offs = ['from', 'to'].map((field) =>
      onSnapshot(
        query(collection(db, 'petGifts'), where(field, '==', name)),
        (snap) => {
          parts[field] = snap.docs.map(readDoc);
          send();
        },
        (e) => console.warn('petGifts', e),
      ),
    );
    return () => offs.forEach((off) => off());
  },
  // Team events (functions/petevents.js): the event with its progress, and
  // the event gear people earned. Read-only here; petEvent({ action }) asks
  // the server to refresh the sums, mark a reward seen, or (team management)
  // create, edit or end an event.
  subscribePetEvents(cb) {
    return onSnapshot(
      collection(db, 'petEvents'),
      (snap) => cb(snap.docs.map(readDoc)),
      (e) => console.warn('petEvents', e),
    );
  },
  subscribePetUnlocks(cb) {
    return onSnapshot(
      collection(db, 'petUnlocks'),
      (snap) => cb(snap.docs.map(readDoc)),
      (e) => console.warn('petUnlocks', e),
    );
  },
  async petEvent(req) {
    return (await callable('petEvent')(req)).data;
  },
  // Best scores in the pet games (functions/petgames.js), for the team
  // boards. Read-only here; market('pet', { action: 'gameScore' }) sends one.
  subscribePetGames(cb) {
    return onSnapshot(
      collection(db, 'petGames'),
      (snap) => cb(snap.docs.map(readDoc)),
      (e) => console.warn('petGames', e),
    );
  },
  // Pet battle records (petBattles, written by the play function when a
  // battle ends): each pet's wins, losses and draws.
  subscribePetBattles(cb) {
    return onSnapshot(
      collection(db, 'petBattles'),
      (snap) => cb(snap.docs.map(readDoc)),
      (e) => console.warn('petBattles', e),
    );
  },
  // Photos of real pets (functions/petphotos.js). The approved ones everyone
  // sees; the waiting and answered ones are yours (or all of them, for team
  // management). The device uploads its own small PNG sticker; the pet
  // callable's submitPhoto then checks the file and makes the photo's link.
  subscribePetPhotos(cb) {
    return onSnapshot(
      collection(db, 'petPhotos'),
      (snap) => cb(snap.docs.map(readDoc)),
      (e) => console.warn('petPhotos', e),
    );
  },
  subscribePetPhotoRequests(actor, names, cb) {
    if (actor.admin)
      return onSnapshot(
        collection(db, 'petPhotoRequests'),
        (snap) => cb(snap.docs.map(readDoc)),
        (e) => console.warn('petPhotoRequests', e),
      );
    // One listener a name (the rules read a doc by the name it was made under).
    const parts = {};
    const offs = names.map((n) =>
      onSnapshot(
        query(collection(db, 'petPhotoRequests'), where('by', '==', n)),
        (snap) => {
          parts[n] = snap.docs.map(readDoc);
          cb(Object.values(parts).flat());
        },
        (e) => console.warn('petPhotoRequests', e),
      ),
    );
    return () => offs.forEach((off) => off());
  },
  // Pets that died (functions/petdeath.js): everyone reads the memorials.
  subscribePetMemorials(cb) {
    return onSnapshot(
      collection(db, 'petMemorials'),
      (snap) => cb(snap.docs.map(readDoc)),
      (e) => console.warn('petMemorials', e),
    );
  },
  // Asking Asher to turn pet death off: your own ask (one listener a name you've
  // gone by, like the photos), or every one of them for Asher.
  subscribePetDeathOff(actor, names, cb) {
    if (actor.admin && actor.name === REQUESTS_TO)
      return onSnapshot(
        collection(db, 'petDeathOff'),
        (snap) => cb(snap.docs.map(readDoc)),
        (e) => console.warn('petDeathOff', e),
      );
    const parts = {};
    const offs = names.map((n) =>
      onSnapshot(
        query(collection(db, 'petDeathOff'), where('by', '==', n)),
        (snap) => {
          parts[n] = snap.docs.map(readDoc);
          cb(Object.values(parts).flat());
        },
        (e) => console.warn('petDeathOff', e),
      ),
    );
    return () => offs.forEach((off) => off());
  },
  async uploadPetPhoto(blob, actor) {
    const path = `petphotos/${actor.uid}/${itemId()}.png`;
    await uploadBytes(fileRef(storage, path), blob, { contentType: 'image/png' });
    return { path };
  },
  subscribeTournaments(cb) {
    return onSnapshot(
      collection(db, 'tournaments'),
      (snap) => cb(snap.docs.map(readDoc)),
      (e) => console.warn('tournaments', e),
    );
  },
  async market(fn, data) {
    return (await callable(fn)(data)).data;
  },
  // What happens after an ad's booking / order (see adOrders.js); only yours.
  subscribeAdOrders(name, cb) {
    return onSnapshot(
      query(collection(db, 'adOrders'), where('by', '==', name)),
      (snap) => cb(snap.docs.map(readDoc)),
      () => cb([]),
    );
  },
  async addAdOrder(order, actor) {
    const ref = doc(collection(db, 'adOrders'));
    await setDoc(ref, { ...order, by: actor.name });
    return ref.id;
  },
  deleteAdOrder(id) {
    return deleteDoc(doc(db, 'adOrders', id));
  },
  // Ads teammates submit and book for certain dates (Asher approves them).
  subscribeAdSubmissions(cb) {
    return onSnapshot(
      collection(db, 'adSubmissions'),
      (snap) => cb(snap.docs.map(readDoc)),
      () => cb([]),
    );
  },
  submitAd(data, actor) {
    return setDoc(doc(collection(db, 'adSubmissions')), { ...data, by: actor.name, status: 'pending', note: '', at: Date.now() });
  },
  updateAdSubmission(id, patch) {
    return updateDoc(doc(db, 'adSubmissions', id), patch);
  },
  deleteAdSubmission(id) {
    return deleteDoc(doc(db, 'adSubmissions', id));
  },
  subscribeAdPeople(cb) {
    return onSnapshot(
      collection(db, 'adPeople'),
      (snap) => cb(Object.fromEntries(snap.docs.map((d) => [d.data().name, d.data()]))),
      () => cb({}),
    );
  },
  async resetAdStats() {
    const [snap, people] = await Promise.all([getDocs(collection(db, 'adStats')), getDocs(collection(db, 'adPeople'))]);
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    people.docs.forEach((d) => batch.delete(d.ref));
    return batch.commit();
  },

  subscribeParts(cb, onError) {
    return onSnapshot(partsCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },

  createPart(data, actor) {
    return setDoc(doc(partsCol), {
      ...newPartDefaults(data),
      createdAt: serverTimestamp(),
      createdBy: actor.name,
      updatedAt: serverTimestamp(),
      updatedBy: actor.name,
    });
  },

  updatePart(id, patch, actor) {
    return updateDoc(doc(partsCol, id), { ...patch, updatedAt: serverTimestamp(), updatedBy: actor.name });
  },

  deletePart(id) {
    return deleteDoc(doc(partsCol, id));
  },

  // Robot wishlist. Votes are one field per person (votes.<name>), so two
  // people tapping +1 at once don't overwrite each other.
  subscribeWishes(cb, onError) {
    return onSnapshot(wishesCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  // Kudos (4.0): the newest 300, newest first. Only the server writes them.
  subscribeKudos(cb, onError) {
    return onSnapshot(query(kudosCol, orderBy('at', 'desc'), limit(300)), (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  // functions/kudos.js: { action: 'send', to, text } or { action: 'remove', id } → { ok, id } or { note }.
  async kudos(req) {
    return (await callable('kudos')(req)).data;
  },
  subscribeWishCategories(cb, onError) {
    return onSnapshot(wishCatsDoc, (snap) => cb(snap.exists() ? snap.data().categories || null : null), onError);
  },
  async createWish(fields, actor) {
    const ref = doc(wishesCol);
    await setDoc(ref, { ...newWish(fields, actor), createdAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: actor.name });
    return ref.id;
  },
  updateWish(id, patch, actor) {
    return updateDoc(doc(wishesCol, id), { ...patch, updatedAt: serverTimestamp(), updatedBy: actor.name });
  },
  setWishStatus(id, status, reason, actor) {
    return updateDoc(doc(wishesCol, id), { ...wishStatusPatch(status, actor, reason), updatedAt: serverTimestamp(), updatedBy: actor.name });
  },
  voteWish(id, name, on) {
    return updateDoc(doc(wishesCol, id), new FieldPath('votes', name), on ? true : deleteField());
  },
  async deleteWish(wish) {
    await deleteDoc(doc(wishesCol, wish.id));
    if (wish.photo?.path) await deletePhotoFiles(wish.photo).catch((e) => console.warn('wish photo', e));
  },
  async uploadWishPhoto({ full, thumb, width, height }, actor) {
    return { ...(await uploadPhoto(`wishes/${itemId()}`, { full, thumb })), width, height, by: actor.name, at: Date.now() };
  },
  deleteWishPhoto(photo) {
    return deletePhotoFiles(photo);
  },
  // "Add to Parts": the part and the wish's link to it, together.
  async addWishToParts(wish, actor) {
    const part = doc(partsCol);
    const batch = writeBatch(db);
    batch.set(part, {
      ...newPartDefaults(partFromWish(wish)),
      createdAt: serverTimestamp(),
      createdBy: actor.name,
      updatedAt: serverTimestamp(),
      updatedBy: actor.name,
    });
    batch.update(doc(wishesCol, wish.id), { partId: part.id, updatedAt: serverTimestamp(), updatedBy: actor.name });
    await batch.commit();
    return part.id;
  },
  // The category editor's Save: what changed between start and mine goes onto
  // the newest list (shared/wishlist.js mergeCategories), and wishes in a
  // deleted category move to Other. Online it's a transaction, so two saves at
  // the same moment both count; offline it goes onto `now`, this device's copy,
  // and is sent when the Wi-Fi is back. { full: true }: no room, nothing saved.
  async saveWishCategories({ start, mine, now, wishes }, actor) {
    const { gone } = mergeCategories(start, mine, now);
    const moves = wishesIn(wishes, gone);
    const listOf = (categories) => ({ categories, by: actor.name, updatedAt: Date.now() });
    const toOther = () => ({ category: WISH_OTHER, updatedAt: serverTimestamp(), updatedBy: actor.name });
    if (isOnline()) {
      try {
        let full = false;
        for (let i = 0; !full && i < Math.max(1, moves.length); i += 400) {
          full = await sending(db, async (tx) => {
            const saved = i === 0 ? await tx.get(wishCatsDoc) : null;
            const next = saved && mergeCategories(start, mine, categoryList(saved.data()?.categories));
            if (next?.full) return true;
            // Not one that was deleted, or put in another category, meanwhile.
            const moving = await Promise.all(moves.slice(i, i + 400).map((id) => tx.get(doc(wishesCol, id))));
            if (next) tx.set(wishCatsDoc, listOf(next.cats));
            for (const w of moving) if (gone.includes(w.data()?.category)) tx.update(w.ref, toOther());
            return false;
          });
        }
        return { full };
      } catch (e) {
        if (['aborted', 'failed-precondition'].includes(e?.code)) throw new Error('Someone else was saving the categories too. Press Save again.');
        // The connection went: save it the offline way below. A refusal is a refusal.
        if (!['unavailable', 'deadline-exceeded'].includes(e?.code)) throw e;
      }
    }
    const { cats, full } = mergeCategories(start, mine, now);
    if (full) return { full };
    for (let i = 0; i < Math.max(1, moves.length); i += 400) {
      const batch = writeBatch(db);
      if (i === 0) batch.set(wishCatsDoc, listOf(cats));
      for (const id of moves.slice(i, i + 400)) batch.update(doc(wishesCol, id), toOther());
      await batch.commit();
    }
    return { full };
  },

  // Checklist items live in an `items` map keyed by item id, so two people
  // ticking different boxes at once don't overwrite each other.
  // Resources tab: the team's links, and diagrams (diagrams/electrical).
  subscribeResources(cb, onError) {
    return onSnapshot(resourcesCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  addResource(data, actor) {
    return setDoc(doc(resourcesCol), { ...data, ...actorFields(actor), at: Date.now() });
  },
  updateResource(id, patch, actor) {
    return updateDoc(doc(resourcesCol, id), { ...patch, updatedBy: actor.name, updatedAt: Date.now() });
  },
  deleteResource(id) {
    return deleteDoc(doc(resourcesCol, id));
  },
  // Private notes you keep about teammates: notes/{your id} = { owner, notes: { [name]: text } }.
  // How far each person has read each conversation ({ [conv key]: ms }), so
  // reading on the iPad marks it read on the phone too. Only yours.
  subscribeChatReads(owner, cb, onError) {
    return onSnapshot(doc(db, 'chatReads', personId(owner)), (snap) => cb(snap.exists() ? snap.data().reads || {} : {}), onError);
  },
  saveChatReads(owner, reads) {
    return quietSetDoc(doc(db, 'chatReads', personId(owner)), { owner, reads }, { merge: true });
  },
  // What this person has seen (src/seen.js: the welcome, the tour…), on that
  // same record. The two listeners share one read of it. cb gets { seen, had,
  // loaded, pending }: loaded is false while it's only this device's offline
  // copy, which can't say that something was never seen; pending is true while
  // something of ours in it hasn't reached the server.
  subscribeSeen(owner, cb, onError) {
    return onSnapshot(
      doc(db, 'chatReads', personId(owner)),
      { includeMetadataChanges: true },
      (snap) => cb({ seen: snap.data()?.seen || {}, had: snap.exists(), loaded: !snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites }),
      onError,
    );
  },
  // Only once the record is there (the app marks chats read on the first
  // open): the rules want it whole, and an empty map here would clear it.
  saveSeen(owner, seen) {
    if (!auth.currentUser) return Promise.resolve(); // signed out already: it would be refused
    return quietSetDoc(doc(db, 'chatReads', personId(owner)), { owner, seen }, { merge: true });
  },
  subscribeNotes(owner, cb, onError) {
    return onSnapshot(doc(notesCol, personId(owner)), (snap) => cb(snap.exists() ? snap.data().notes || {} : {}), onError);
  },
  saveNote(owner, about, text) {
    return setDoc(
      doc(notesCol, personId(owner)),
      { owner, notes: { [about]: text ? text.slice(0, 500) : deleteField() } },
      { merge: true },
    );
  },
  subscribeDiagram(id, cb, onError) {
    return onSnapshot(doc(diagramsCol, id), (snap) => cb(snap.exists() ? { id, ...snap.data() } : null), onError);
  },
  saveDiagram(id, data, actor) {
    return setDoc(doc(diagramsCol, id), { ...data, updatedBy: actor.name, updatedAt: Date.now() });
  },

  subscribeChecklists(cb, onError) {
    return onSnapshot(checklistsCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },

  // Returns the new checklist's id.
  async createChecklist(data, actor) {
    const ref = doc(checklistsCol);
    await setDoc(ref, { title: '', items: {}, ...data, createdAt: serverTimestamp(), createdBy: actor.name });
    return ref.id;
  },

  renameChecklist(id, title) {
    return updateDoc(doc(checklistsCol, id), { title });
  },

  setChecklistItem(id, item) {
    return updateDoc(doc(checklistsCol, id), { [`items.${item.id}`]: item });
  },

  patchChecklistItems(id, patches) {
    const update = {};
    for (const [itemId, patch] of Object.entries(patches)) {
      for (const [k, v] of Object.entries(patch)) update[`items.${itemId}.${k}`] = v;
    }
    return updateDoc(doc(checklistsCol, id), update);
  },

  removeChecklistItem(id, itemId) {
    return updateDoc(doc(checklistsCol, id), { [`items.${itemId}`]: deleteField() });
  },

  deleteChecklist(id) {
    return deleteDoc(doc(checklistsCol, id));
  },

  // 3.3: field updates ('items.<id>.order': 2, 'sections.<id>': {…}) and
  // removals in one write (moves, sections, notes, people, the reset setting).
  saveChecklistFields(id, fields = {}, remove = []) {
    const update = { ...fields };
    for (const k of remove) update[k] = deleteField();
    return updateDoc(doc(checklistsCol, id), update);
  },
  // An item to another list: off one and onto the other in one write.
  moveChecklistItem(fromId, toId, item, fields = {}) {
    const batch = writeBatch(db);
    batch.update(doc(checklistsCol, fromId), { [`items.${item.id}`]: deleteField() });
    batch.update(doc(checklistsCol, toId), { ...fields, [`items.${item.id}`]: item });
    return batch.commit();
  },
  // The cards' order: { [id]: order }.
  orderChecklists(orders) {
    const batch = writeBatch(db);
    for (const [id, order] of Object.entries(orders)) batch.update(doc(checklistsCol, id), { order });
    return batch.commit();
  },
  // Uncheck all: the run is saved and the ticks cleared in one write. The
  // run's id comes back at once (for Undo), offline too.
  saveChecklistRun(listId, run, fields = {}) {
    const ref = doc(collection(checklistsCol, listId, 'history'));
    const batch = writeBatch(db);
    batch.set(ref, run);
    if (Object.keys(fields).length) batch.update(doc(checklistsCol, listId), fields);
    return { id: ref.id, done: batch.commit() };
  },
  deleteChecklistRun(listId, runId) {
    return deleteDoc(doc(checklistsCol, listId, 'history', runId));
  },
  subscribeChecklistRuns(listId, cb, onError) {
    const q = query(collection(checklistsCol, listId, 'history'), orderBy('at', 'desc'), limit(RUNS_KEPT));
    return onSnapshot(q, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  // Photo proof on an item, stored by the item's id (it can move lists).
  async uploadChecklistPhoto(itemId, { full, thumb, width, height }, actor) {
    return { ...(await uploadPhoto(`checklists/${itemId}`, { full, thumb })), width, height, by: actor.name, at: Date.now() };
  },
  deleteChecklistPhoto(photo) {
    return deletePhotoFiles(photo);
  },

  subscribeRuns(cb, onError) {
    return onSnapshot(runsCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },

  createRun(data, actor) {
    return setDoc(doc(runsCol), {
      ...newRunDefaults(data),
      createdAt: serverTimestamp(),
      createdBy: actor.name,
      createdByUid: actor.uid,
    });
  },

  updateRun(id, patch, actor) {
    return updateDoc(doc(runsCol, id), { ...patch, updatedAt: serverTimestamp(), updatedBy: actor.name, updatedByUid: actor.uid });
  },

  deleteRun(id) {
    return deleteDoc(doc(runsCol, id));
  },

  // Competition matches (Today's pit screen). Team management keeps the
  // schedule; anyone logs our score, which is also saved as a run in the
  // match log. Writes land in the offline cache first, so this works in the pits.
  subscribeMatches(cb, onError) {
    return onSnapshot(matchesCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  // The event's full schedule (eventMatches/{event}): every match, both
  // alliances, scores. Saved by Pull from FTC Events; null until then.
  subscribeEventMatches(event, cb, onError) {
    if (!event) return cb(null), () => {};
    return onSnapshot(doc(db, 'eventMatches', String(event).toUpperCase()), (snap) => cb(snap.exists() ? snap.data() : null), onError);
  },
  // A changed label is a new id, so the old doc goes in the same write.
  saveMatch({ id, ...data }, actor, oldId = null) {
    const batch = writeBatch(db);
    if (oldId && oldId !== id) batch.delete(doc(matchesCol, oldId));
    batch.set(doc(matchesCol, id), { ...data, updatedAt: serverTimestamp(), updatedBy: actor.name }, { merge: true });
    return batch.commit();
  },
  deleteMatch(id) {
    return deleteDoc(doc(matchesCol, id));
  },
  logMatchScore(matchId, run, ours, result, actor) {
    const batch = writeBatch(db);
    const runRef = ours.runId ? doc(runsCol, ours.runId) : doc(runsCol);
    batch.set(
      runRef,
      ours.runId
        ? { ...run, updatedAt: serverTimestamp(), updatedBy: actor.name, updatedByUid: actor.uid }
        : { ...newRunDefaults(run), createdAt: serverTimestamp(), createdBy: actor.name, createdByUid: actor.uid },
      { merge: true },
    );
    batch.update(doc(matchesCol, matchId), {
      ours: { ...ours, runId: runRef.id },
      result,
      updatedAt: serverTimestamp(),
      updatedBy: actor.name,
    });
    return batch.commit();
  },
  // Robot batteries (src/batteries.js). Everyone changes a status; team
  // management adds, edits and removes them. Plain writes: offline they land
  // in the local cache and reach the server when the Wi-Fi is back.
  subscribeBatteries(cb, onError) {
    return onSnapshot(batteriesCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  addBattery(data) {
    return setDoc(doc(batteriesCol), data);
  },
  // Several statuses in one write (a swap changes two batteries): [{ id, patch }].
  changeBatteries(changes) {
    const batch = writeBatch(db);
    for (const { id, patch } of changes) batch.update(doc(batteriesCol, id), patch);
    return batch.commit();
  },
  updateBattery(id, patch) {
    return updateDoc(doc(batteriesCol, id), patch);
  },
  deleteBattery(id) {
    return deleteDoc(doc(batteriesCol, id));
  },
  // Scouting (the Scout page). Writes return at once from the local cache
  // (the caller doesn't wait for the server), so scouting works on bad Wi-Fi.
  subscribeScoutTeams(cb, onError) {
    return onSnapshot(collection(db, 'scoutTeams'), (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  subscribeScoutEntries(cb, onError) {
    return onSnapshot(collection(db, 'scoutEntries'), (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  subscribeScoutPicks(cb, onError) {
    return onSnapshot(doc(db, 'scoutPicks', 'main'), (snap) => cb(snap.exists() ? snap.data() : {}), onError);
  },
  // A team added or fixed by hand (team management can change anything; anyone adds a missing one).
  saveScoutTeam({ number, ...data }, actor) {
    return setDoc(doc(db, 'scoutTeams', String(number)), { number, ...data, updatedAt: serverTimestamp(), updatedBy: actor.name }, { merge: true });
  },
  deleteScoutTeam(number) {
    return deleteDoc(doc(db, 'scoutTeams', String(number)));
  },
  // Free notes on a team: anyone on the team.
  saveScoutNotes(number, notes, actor) {
    return updateDoc(doc(db, 'scoutTeams', String(number)), { notes, notesBy: actor.name, notesAt: Date.now(), updatedAt: serverTimestamp(), updatedBy: actor.name });
  },
  createScoutEntry(entry, actor) {
    return setDoc(doc(collection(db, 'scoutEntries')), {
      ...entry,
      createdBy: actor.name,
      createdByUid: actor.uid,
      createdAt: serverTimestamp(),
    });
  },
  updateScoutEntry(id, patch, actor) {
    return updateDoc(doc(db, 'scoutEntries', id), { ...patch, updatedAt: serverTimestamp(), updatedBy: actor.name });
  },
  deleteScoutEntry(id) {
    return deleteDoc(doc(db, 'scoutEntries', id));
  },
  // Scout 2.0 (4.0): a match's details and pit scouts (scoutData), and the
  // entries a partner site sent (scoutImports, written by the scoutFeed
  // function; the rules let only people with 4.0 read them).
  subscribeScoutData(cb, onError) {
    return onSnapshot(collection(db, 'scoutData'), (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  subscribeScoutImports(cb, onError) {
    return onSnapshot(collection(db, 'scoutImports'), (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  // A scouted match: the entry the old Scout screens show, and its details
  // under the same id, in one write (it waits offline like any entry).
  createScoutMatch(entry, detail, actor) {
    const ref = doc(collection(db, 'scoutEntries'));
    const batch = writeBatch(db);
    batch.set(ref, { ...noUndefined(entry), createdBy: actor.name, createdByUid: actor.uid, createdAt: serverTimestamp() });
    batch.set(doc(db, 'scoutData', ref.id), { kind: 'match', team: entry.team, event: entry.event || '', d: noUndefined(detail), by: actor.name, byUid: actor.uid, at: Date.now() });
    return batch.commit();
  },
  // patch: the entry's changes, always with its team and event. prev: the
  // details doc as it is (null for an entry from before 4.0, or from 3.12).
  updateScoutMatch(id, patch, detail, prev, actor) {
    const batch = writeBatch(db);
    batch.update(doc(db, 'scoutEntries', id), { ...noUndefined(patch), updatedAt: serverTimestamp(), updatedBy: actor.name });
    batch.set(
      doc(db, 'scoutData', id),
      noUndefined({
        kind: 'match',
        team: patch.team ?? prev?.team,
        event: prev?.event ?? patch.event ?? '',
        d: detail,
        by: prev?.by || actor.name,
        byUid: prev?.byUid || actor.uid,
        at: prev?.at || Date.now(),
        updatedAt: Date.now(),
      }),
    );
    return batch.commit();
  },
  deleteScoutMatch(id, hasDetail) {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'scoutEntries', id));
    if (hasDetail) batch.delete(doc(db, 'scoutData', id));
    return batch.commit();
  },
  // Who's watching which robot (shared/scout2.js watching): one small doc a
  // person, written on picking a robot and taken away on saving or leaving.
  // Quiet: not one of the changes the offline strip counts.
  saveScoutClaim({ team, event, match }, actor) {
    return quietSetDoc(doc(db, 'scoutData', `claim-${actor.uid}`), { kind: 'claim', team, event: event || '', d: { match, at: Date.now() }, by: actor.name, byUid: actor.uid, at: Date.now() });
  },
  clearScoutClaim(actor) {
    return quietDeleteDoc(doc(db, 'scoutData', `claim-${actor.uid}`));
  },
  // A new pit scout (id: made by the form, so its photos know where to go).
  createScoutPit(id, { team, event, d }, actor) {
    return setDoc(doc(db, 'scoutData', id), { kind: 'pit', team, event: event || '', d: noUndefined(d), by: actor.name, byUid: actor.uid, at: Date.now() });
  },
  // patch (pitSave.js pitPatch): only the answers that changed, so a save that
  // waited for Wi-Fi doesn't undo what somebody else did to the others.
  updateScoutPit(id, { set = {}, unset = [], add = [], take = [] }) {
    const ref = doc(db, 'scoutData', id);
    const batch = writeBatch(db);
    batch.update(ref, {
      ...Object.fromEntries(Object.entries(noUndefined(set)).map(([k, v]) => [`d.${k}`, v])),
      ...Object.fromEntries(unset.map((k) => [`d.${k}`, deleteField()])),
      ...(add.length ? { 'd.photos': arrayUnion(...add.map(noUndefined)) } : {}),
      updatedAt: Date.now(),
    });
    if (take.length) batch.update(ref, { 'd.photos': arrayRemove(...take.map(noUndefined)) });
    return batch.commit();
  },
  // Asked of the server, not of this device's copy. One: is it there at all?
  async getScoutPit(id) {
    return (await getDocFromServer(doc(db, 'scoutData', id))).exists();
  },
  async getScoutPits(team) {
    return (await getDocsFromServer(query(collection(db, 'scoutData'), where('team', '==', team)))).docs.map(readDoc).filter((x) => x.kind === 'pit');
  },
  deleteScoutData(id) {
    return deleteDoc(doc(db, 'scoutData', id));
  },
  async uploadScoutPhoto({ full, thumb, width, height }, actor) {
    return { ...(await uploadPhoto(`scout/${itemId()}`, { full, thumb })), width, height, by: actor.name, at: Date.now() };
  },
  deleteScoutPhoto(photo) {
    return deletePhotoFiles(photo);
  },
  // The owner's partner keys (functions/scoutFeed.js): list, make, revoke.
  async scoutPartners(action, data = {}) {
    return (await callable('scoutPartners')({ ...data, action })).data;
  },
  // { order, dont, taken }: team numbers (team management).
  saveScoutPicks(patch, actor) {
    return setDoc(doc(db, 'scoutPicks', 'main'), { ...patch, updatedAt: serverTimestamp(), updatedBy: actor.name }, { merge: true });
  },
  // The pit's queue countdown started by hand ({ round, at, by }), kept on
  // the "before queueing" checklist so anyone on the team can set it.
  setChecklistQueue(id, queue) {
    return updateDoc(doc(checklistsCol, id), { queue });
  },
  // Team life (functions/life.js): lab bingo ({} → your card, paying any
  // finished lines), score predictions ({ action: 'open' | 'guess' | 'lock' |
  // 'cancel', … }) and the weekly recap (team management: { action:
  // 'preview' | 'post' | 'skip' | 'unskip' }).
  async claimBingo(req) {
    return (await callable('claimBingo')(req || {})).data;
  },
  async predict(req) {
    return (await callable('predict')(req)).data;
  },
  async recap(req) {
    return (await callable('recap')(req)).data;
  },
  // Prediction rounds from the last two weeks (only the server writes them).
  subscribePredictions(cb, onError) {
    const since = Date.now() - 14 * 86400000;
    return onSnapshot(query(collection(db, 'predictions'), where('openedAt', '>=', since)), (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  // FTC Events API (functions/index.js ftcEvents): { action: 'events' } or
  // { action: 'sync', event }. Team management only.
  async ftcEvents(req) {
    return (await callable('ftcEvents', { timeout: 60000 })(req)).data;
  },
  // Team stats from FTCScout (functions/teamStats.js): one team's season
  // (teamStats/{number}), every team's line for lists (teamStatsIndex/{season}),
  // and a refresh: { teams: [numbers] } or { all: true } (team management).
  subscribeTeamStats(number, cb, onError) {
    return onSnapshot(doc(db, 'teamStats', String(number)), (snap) => cb(snap.exists() ? snap.data() : null), onError);
  },
  subscribeTeamStatsIndex(season, cb, onError) {
    return onSnapshot(doc(db, 'teamStatsIndex', String(season)), (snap) => cb(snap.exists() ? snap.data() : null), onError);
  },
  async refreshTeamStats(req) {
    return (await callable('teamStats', { timeout: 300000 })(req)).data;
  },

  // Learn (functions/learn.js): the server picks, grades and pays. These
  // throw with the server's message (shown in the game).
  async quizNext(req) {
    return callLearn('quizNext', req);
  },
  async quizAnswer(req) {
    return callLearn('quizAnswer', req);
  },
  async quizProgress() {
    return callLearn('quizProgress', {});
  },
  async quizReport(req) {
    return callLearn('quizReport', req);
  },
  async autoRun(req) {
    return callLearn('autoRun', req);
  },
  async dailyAnswer(req) {
    return callLearn('dailyAnswer', req);
  },
  // Your answer to a day's question (null until you answer).
  subscribeDailyAnswer(day, name, cb) {
    return onSnapshot(
      doc(db, 'dailyAnswers', `${day}_${personId(name)}`),
      (snap) => cb(snap.exists() ? snap.data() : null),
      (e) => (console.warn('daily answer', e), cb(null)),
    );
  },
  // Team management: reports about questions.
  subscribeQuizReports(cb) {
    return onSnapshot(
      query(collection(db, 'quizReports'), where('status', '==', 'open')),
      (snap) => cb(snap.docs.map(readDoc)),
      (e) => console.warn('quiz reports', e),
    );
  },
  handleQuizReport(id, status, actor) {
    return updateDoc(doc(db, 'quizReports', id), { status, handledBy: actor.name, handledAt: Date.now() });
  },

  // Chat. A conversation (conv) is a channel id, or 'dm:<id>' for a direct
  // message. Messages are ordered by the sender's clock (`at`, ms) so a message
  // shows in place immediately, before the server confirms it.
  subscribeChannel(conv, count, cb, onError) {
    const q = query(convCol(conv), orderBy('at', 'desc'), limit(count));
    return onSnapshot(q, (snap) => cb(snap.docs.map(readDoc).reverse()), onError);
  },

  // A conversation's newest message, live: cb(message, or null for none).
  // Nothing on this device doesn't mean there's none, so with no internet an
  // empty answer waits for the server's (its own change, so metadata counts).
  subscribeNewest(conv, cb, onError) {
    const q = query(convCol(conv), orderBy('at', 'desc'), limit(1));
    let told = false; // the latest answer was passed on
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        if (told && !snap.docChanges().length) return;
        told = !(snap.empty && snap.metadata.fromCache);
        if (!told) return;
        cb(snap.empty ? null : readDoc(snap.docs[0]));
      },
      onError,
    );
  },

  // Only what came after `since` (the newest `count` of it), oldest first: a
  // conversation that isn't on screen needs just its unread messages for the
  // badges, not its whole last page on every start.
  subscribeUnread(conv, since, count, cb, onError) {
    const q = query(convCol(conv), where('at', '>', since), orderBy('at', 'desc'), limit(count));
    return onSnapshot(q, (snap) => cb(snap.docs.map(readDoc).reverse()), onError);
  },

  // Offline this doesn't fail: it answers with what this phone has, which can
  // be nothing, or a full page from weeks earlier. partial says so, so nobody
  // takes it for the page that comes next.
  async loadOlderMessages(conv, beforeAt, count) {
    const snap = await getDocs(query(convCol(conv), orderBy('at', 'desc'), startAfter(beforeAt), limit(count)));
    const rows = snap.docs.map(readDoc).reverse();
    return snap.metadata.fromCache ? Object.assign(rows, { partial: true }) : rows;
  },

  // Everything from `at` on, live: older pages on screen keep up with pins,
  // reactions, votes and edits like the newest messages do.
  subscribeSince(conv, at, cb, onError) {
    return onSnapshot(query(convCol(conv), where('at', '>=', at), orderBy('at')), (snap) => cb(snap.docs.map(readDoc)), onError);
  },

  // One message, live (a game open in the game view: it keeps up even when
  // the card has scrolled out of the newest page).
  subscribeMessage(conv, id, cb, onError) {
    return onSnapshot(doc(convCol(conv), id), (snap) => cb(snap.exists() ? readDoc(snap) : null), onError);
  },

  // The newest `count` messages, for search.
  async recentMessages(conv, count) {
    const snap = await getDocs(query(convCol(conv), orderBy('at', 'desc'), limit(count)));
    return snap.docs.map(readDoc);
  },

  // A new message's id, made on this device (the app shows the message under
  // it right away, before the offline copy has it; sendMessage uses it).
  newMessageId(conv) {
    return doc(convCol(conv)).id;
  },
  // Done as soon as the message is in the offline copy, where it already shows
  // (as a pending message), not when the server says so: that can take
  // seconds on venue Wi-Fi, and the box kept the text and said "…" all that
  // time. A refusal that comes after that goes to onError. id and at: the ones
  // the app already showed it with (newMessageId).
  async sendMessage(conv, data, actor, photoFiles, { onError, id, at: shownAt } = {}) {
    const msg = { text: '', mentions: [], taskIds: [], replyTo: null, photo: null, reactions: {}, ...data };
    if (photoFiles)
      msg.photo = { ...(await uploadPhoto(convFolder(conv), photoFiles)), width: photoFiles.width, height: photoFiles.height };
    const at = shownAt || Date.now();
    const batch = fsWriteBatch(db);
    const ref = id ? doc(convCol(conv), id) : doc(convCol(conv));
    batch.set(ref, { ...msg, by: actor.name, byUid: actor.uid, at });
    // DMs keep their latest message on the DM itself, for the list.
    if (isDm(conv)) {
      const lastText =
        msg.text ||
        (msg.poll
          ? `📊 ${msg.poll.question}`
          : msg.sticker
            ? 'Sticker'
            : msg.files?.length
              ? `📎 ${msg.files[0].name}`
              : msg.gif
                ? 'GIF'
                : msg.photo
                  ? 'Photo'
                  : '');
      batch.update(doc(dmsCol, conv.slice(3)), { lastAt: at, lastBy: actor.name, lastText: lastText.slice(0, 120) });
    }
    const sent = trackWrite(batch.commit());
    // Reading it back from the offline copy waits in line behind the write,
    // so this answers once the write is in.
    const local = getDocFromCache(ref).then(
      () => {},
      () => {},
    );
    let answered = false;
    const done = Promise.race([sent, local]).finally(() => (answered = true));
    sent.catch((e) => answered && onError?.(e));
    return done;
  },

  // Animated GIFs are uploaded as-is (not shrunk to JPEG, which would freeze them).
  async uploadChatGif(conv, file) {
    const path = `${convFolder(conv)}/${itemId()}.gif`;
    const r = fileRef(storage, path);
    await uploadBytes(r, file, { contentType: 'image/gif', ...uploadedBy() });
    return { path, url: await getDownloadURL(r) };
  },

  editMessage(conv, id, patch) {
    return updateDoc(doc(convCol(conv), id), { ...patch, editedAt: Date.now() });
  },

  // Leaves a "Message deleted" placeholder so replies still make sense.
  async deleteMessage(conv, msg) {
    await updateDoc(doc(convCol(conv), msg.id), {
      deleted: true,
      text: '',
      photo: null,
      gif: null,
      poll: null,
      preview: null,
      taskIds: [],
      mentions: [],
      reactions: {},
      votes: {},
      supers: {},
      sticker: null,
      files: [],
      pinned: false,
    });
    await deleteMessageFiles(msg);
  },
  // Several at once (selected in chat). hard: gone for good, with no "Message
  // deleted" note (team management only; the rules allow deleting for them).
  async deleteMessages(conv, msgs, hard) {
    if (!hard) {
      for (const m of msgs) if (!m.deleted) await this.deleteMessage(conv, m);
      return;
    }
    for (let i = 0; i < msgs.length; i += 400) {
      const batch = writeBatch(db);
      for (const m of msgs.slice(i, i + 400)) batch.delete(doc(convCol(conv), m.id));
      await batch.commit();
    }
    for (const m of msgs) await deleteMessageFiles(m);
  },

  // reactions: { [emoji]: { [uid]: name } }, updated per person so taps don't collide.
  react(conv, id, emoji, actor, on) {
    return updateDoc(doc(convCol(conv), id), new FieldPath('reactions', emoji, actor.uid), on ? actor.name : deleteField());
  },

  // Super reactions (animated): supers: { [emoji]: { [uid]: name } }.
  superReact(conv, id, emoji, actor, on) {
    return updateDoc(doc(convCol(conv), id), new FieldPath('supers', emoji, actor.uid), on ? actor.name : deleteField());
  },

  // Any file (up to 25 MB): videos, PDFs, CAD files… Returns what the message keeps.
  async uploadChatFile(conv, file, onProgress) {
    const safe = file.name.replace(/[^\w.\- ]+/g, '_').slice(-80) || 'file';
    const path = `files/${conv.replace(':', '-')}/${itemId()}-${safe}`;
    const r = fileRef(storage, path);
    const task = uploadBytesResumable(r, file, { contentType: file.type || 'application/octet-stream', ...uploadedBy() });
    await new Promise((resolve, reject) =>
      task.on('state_changed', (s) => onProgress?.(s.bytesTransferred / s.totalBytes), reject, resolve),
    );
    return { name: file.name.slice(0, 120), size: file.size, type: file.type || '', url: await getDownloadURL(r), path };
  },

  removeReaction(conv, id, emoji) {
    return updateDoc(doc(convCol(conv), id), new FieldPath('reactions', emoji), deleteField());
  },
  removeSuperReaction(conv, id, emoji) {
    return updateDoc(doc(convCol(conv), id), new FieldPath('supers', emoji), deleteField());
  },

  // Polls: votes: { [optionId]: { [personKey]: name } }. One vote per person
  // (not per device); single-choice polls clear the person's other votes.
  // A poll with a pick rule (up to / exactly N) goes through votePicks, which
  // checks the rule before anything is written.
  async vote(conv, msg, optionId, actor, on, rename) {
    const me = personId(actor.name);
    if (msg.poll.closed) throw new Error('This poll has ended.');
    if (on && usesVoteButton(msg.poll)) return this.votePicks(conv, msg, [...myPicks(msg, actor.name, rename), optionId], actor, rename);
    if (on && msg.poll.selfVote === false && !checkPicks({ ...msg.poll, pick: { mode: 'any' }, multi: true }, [optionId], actor.name, rename).ok)
      throw new Error('You can’t vote for yourself here.');
    const args = [new FieldPath('votes', optionId, me), on ? actor.name : deleteField()];
    if (on && !msg.poll.multi)
      for (const o of msg.poll.options)
        if (o.id !== optionId && msg.votes?.[o.id]?.[me]) args.push(new FieldPath('votes', o.id, me), deleteField());
    return updateDoc(doc(convCol(conv), msg.id), ...args);
  },

  // Set a person's whole vote at once (a pick-N poll's Vote button, the
  // required-poll screen): the picks must follow the poll's rule, so a half
  // pick is never saved. Their other choices are cleared in the same write.
  // text: their own written answer, saved in the same write ('' takes it
  // away; undefined leaves it). It's one of their picks when writeCounts.
  async votePicks(conv, msg, ids, actor, rename, text) {
    const me = personId(actor.name);
    const written = text !== undefined ? !!text : !!msg.votes?.text?.[me]?.text;
    const check = checkPicks(msg.poll, ids, actor.name, rename, { written });
    if (!check.ok) throw new Error(check.why);
    const args = [];
    for (const o of msg.poll.options) {
      if (check.ids.includes(o.id)) args.push(new FieldPath('votes', o.id, me), actor.name);
      else if (msg.votes?.[o.id]?.[me] !== undefined) args.push(new FieldPath('votes', o.id, me), deleteField());
    }
    if (text !== undefined) args.push(new FieldPath('votes', 'text', me), text ? { name: actor.name, text, at: Date.now() } : deleteField());
    return updateDoc(doc(convCol(conv), msg.id), ...args);
  },

  // A written-answer poll: votes.text[person] = { name, text, at } (empty text removes it).
  answerPoll(conv, msg, text, actor) {
    const me = personId(actor.name);
    return updateDoc(
      doc(convCol(conv), msg.id),
      new FieldPath('votes', 'text', me),
      text ? { name: actor.name, text, at: Date.now() } : deleteField(),
    );
  },

  pin(conv, id, on, actor) {
    return updateDoc(doc(convCol(conv), id), { pinned: on, pinnedBy: on ? actor.name : '', pinnedAt: on ? Date.now() : 0 });
  },

  subscribePins(conv, cb, onError) {
    return onSnapshot(query(convCol(conv), where('pinned', '==', true)), (snap) => cb(snap.docs.map(readDoc)), onError);
  },

  // The author can hide a link preview (and put it back, for Undo).
  hidePreview(conv, id, preview = false) {
    return updateDoc(doc(convCol(conv), id), { preview });
  },

  // Channels team management added, renamed, or removed (defaults are in config.js).
  subscribeChannels(cb, onError) {
    return onSnapshot(channelsCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  saveChannel(id, data, actor) {
    return setDoc(doc(channelsCol, id), { ...data, updatedAt: Date.now(), updatedBy: actor.name }, { merge: true });
  },

  // Channel requests (functions/channels.js). Anyone asks; team management
  // answers. Everything that writes goes through the channelRequest function.
  // Private channels live in privateChannels (you only get the ones you're in;
  // team management gets all). Their messages are channels/{id}/messages.
  subscribeChannelRequests(actor, all, cb, onError) {
    const col = collection(db, 'channelRequests');
    const q = all ? col : query(col, where('by', '==', actor.name));
    return onSnapshot(q, (snap) => cb(snap.docs.map(readDoc).sort((a, b) => (a.at || 0) - (b.at || 0))), onError);
  },
  subscribePrivateChannels(actor, all, cb, onError) {
    const col = collection(db, 'privateChannels');
    const q = all ? col : query(col, where('members', 'array-contains', actor.name));
    return onSnapshot(q, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  // Team management renames, reorders or hides a private channel.
  savePrivateChannel(id, data, actor) {
    return updateDoc(doc(db, 'privateChannels', id), { ...data, updatedAt: Date.now(), updatedBy: actor.name });
  },
  async requestChannel(data) {
    return (await callable('channelRequest')({ action: 'request', ...data })).data;
  },
  async cancelChannelRequest(id) {
    return (await callable('channelRequest')({ action: 'cancel', id })).data;
  },
  // decision: { approve: true, name?, kind?, invitees? } or { decline: true, note? }
  async decideChannelRequest(id, decision) {
    const { approve, decline, ...rest } = decision;
    return (await callable('channelRequest')({ action: approve ? 'approve' : 'decline', id, ...rest })).data;
  },

  // Direct messages. 1-on-1 DMs have a fixed id so there's only ever one per pair.
  subscribeDms(actor, all, cb, onError) {
    const q = all ? dmsCol : query(dmsCol, where('people', 'array-contains', actor.name));
    return onSnapshot(q, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  async openDm(people, actor, name = '') {
    const sorted = [...new Set(people)].sort();
    const id = sorted.length === 2 ? sorted.map(personId).join('--') : itemId();
    const ref = doc(dmsCol, id);
    const existing = await getDoc(ref).catch(() => null);
    if (!existing?.exists())
      await setDoc(ref, {
        people: sorted,
        name,
        createdBy: actor.name,
        createdAt: Date.now(),
        lastAt: Date.now(),
        lastBy: '',
        lastText: '',
      });
    return `dm:${id}`;
  },
  renameDm(id, name) {
    return updateDoc(doc(dmsCol, id), { name });
  },

  // Profiles: picture, status, and notification settings, one doc per person.
  subscribeProfiles(cb, onError) {
    return onSnapshot(profilesCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  // Display names (3.12, functions/names.js): read by everyone, written only by the server.
  subscribeDisplayNames(cb, onError) {
    return onSnapshot(collection(db, 'displayNames'), (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  // { action: 'set', display } | { action: 'clear', person? }: { ok, display } or { note }.
  async displayName(req) {
    return (await callable('displayName')(req)).data;
  },
  // /ping: one round trip to the server.
  async ping() {
    const t = performance.now();
    await getDocFromServer(doc(db, 'settings', 'team')).catch(() => {});
    return Math.round(performance.now() - t);
  },
  // The casino and economy (slash commands): the play function rolls,
  // checks balances, and posts the result. Returns { ok } or { note }.
  async play(req) {
    return (await callable('play')(req)).data;
  },
  // The Arcade's Share (4.0, functions/arcadeShare.js): { kind, id, conv, note?, game?, mode? }
  // → { ok, id, conv, already? } or { note }.
  async arcadeShare(req) {
    return (await callable('arcadeShare')(req)).data;
  },
  // The Arcade's games that are still going (open, being placed or played),
  // however far back in #arcade they are: a game waiting on you never drops
  // out of the Arcade's lists because the channel got busy.
  subscribeLiveGames(cb, onError) {
    const q = query(convCol('arcade'), where('cmd.status', 'in', ['open', 'placing', 'playing', 'signup']), limit(60));
    return onSnapshot(q, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  // Casino reports (functions/disputes.js): report a result, and the owner's
  // (Asher's) refund / dismiss. The owner sees every report, anyone else
  // (other team managers too) their own. dispute(req) and disputeDecide(req)
  // return { ok } or { note }.
  // The Parts Empire board (functions/index.js empireBoard): { action: get|save|reset, board }.
  async empireBoard(req) {
    return (await callable('empireBoard')(req)).data;
  },
  async dispute(req) {
    return (await callable('dispute')(req)).data;
  },
  async disputeDecide(req) {
    return (await callable('disputeDecide')(req)).data;
  },
  // Refund every waiting report, or every one from { person } (the owner only):
  // { ok, refunded, coins, people, skipped: [{ id, by, game, why }] } or { note }.
  async disputeRefundAll(req) {
    return (await callable('disputeRefundAll')(req)).data;
  },
  // The owner's Refund / Take back on a game card in chat: { conv, msgId,
  // person, mode: 'refund' | 'takeback' }. The amount is the card's.
  async ownerRefund(req) {
    return (await callable('ownerRefund')(req)).data;
  },
  // Hidden coins (3.2, functions/earn.js): { action: 'spawn' } or { action: 'claim', token }.
  async hiddenCoin(req) {
    return (await callable('hiddenCoin')(req)).data;
  },
  // 3.2, the owner once: past coin cards into #arcade ({ dry } first).
  async moveToArcade(req) {
    return (await callable('moveToArcade', { timeout: 540000 })(req)).data;
  },
  // Its live progress while it runs: { run, moved, left }.
  watchMoveToArcade(cb) {
    return onSnapshot(
      doc(db, 'settings', 'moveToArcadeRun'),
      (snap) => cb(snap.data() || null),
      () => {},
    );
  },
  // Coin requests (/request @person amount; functions/coinRequests.js):
  // create, pay, decline, cancel, peek. Returns { ok } or { note }.
  async coinRequest(req) {
    return (await callable('coinRequest')(req)).data;
  },
  subscribeDisputes(actor, cb) {
    const owner = actor.admin && actor.name === REQUESTS_TO;
    const q = owner ? collection(db, 'disputes') : query(collection(db, 'disputes'), where('by', '==', actor.name));
    return onSnapshot(
      q,
      (snap) => cb(snap.docs.map(readDoc).sort((a, b) => b.at - a.at)),
      (e) => console.warn('disputes', e),
    );
  },
  // Loans (functions/loans.js): fn is 'loanRequest', 'loanRespond',
  // 'loanRepay' or 'loanManage'; each returns { ok, … } or { note }. The
  // borrower and lender see their loans; the owner (Asher) sees every bank
  // loan (the rules allow nothing more).
  async loan(fn, req) {
    return (await callable(fn)(req)).data;
  },
  subscribeLoans(actor, cb) {
    const owner = actor.admin && actor.name === REQUESTS_TO;
    const parts = {};
    const send = () => {
      const all = new Map();
      for (const list of Object.values(parts)) for (const l of list) all.set(l.id, l);
      cb([...all.values()].sort((a, b) => (b.updatedAt || b.askedAt || 0) - (a.updatedAt || a.askedAt || 0)));
    };
    const watch = (key, q) =>
      onSnapshot(
        q,
        (snap) => {
          parts[key] = snap.docs.map(readDoc);
          send();
        },
        (e) => console.warn('loans', key, e),
      );
    const col = collection(db, 'loans');
    const offs = [watch('borrower', query(col, where('borrower', '==', actor.name))), watch('lender', query(col, where('lender', '==', actor.name)))];
    if (owner) offs.push(watch('bank', query(col, where('bank', '==', true))));
    return () => offs.forEach((off) => off());
  },
  // Gambling buddy (functions/buddy.js): { action, buddy?, person?, password? };
  // returns { ok, done, lock } or { note }. The person and the buddy read
  // their lock; the owner (Asher) reads every one (the rules allow nothing more).
  async buddy(req) {
    return (await callable('buddy')(req)).data;
  },
  subscribeBuddy(actor, cb) {
    const owner = actor.admin && actor.name === REQUESTS_TO;
    const parts = {};
    const send = () => {
      const all = new Map();
      for (const list of Object.values(parts)) for (const l of list) all.set(l.id, l);
      cb([...all.values()]);
    };
    const watch = (key, q) =>
      onSnapshot(
        q,
        (snap) => {
          parts[key] = snap.docs.map(readDoc);
          send();
        },
        (e) => console.warn('buddy', key, e),
      );
    const col = collection(db, 'buddyLocks');
    const offs = owner
      ? [watch('all', col)]
      : [watch('person', query(col, where('person', '==', actor.name))), watch('buddy', query(col, where('buddy', '==', actor.name)))];
    return () => offs.forEach((off) => off());
  },
  subscribeLoanSettings(cb) {
    return onSnapshot(
      doc(db, 'settings', 'loans'),
      (snap) => cb(snap.data() || {}),
      () => cb({}),
    );
  },
  // Tetris and Minesweeper (functions/shared/funGames.js): the funGame
  // function starts a game (the seed) and finishes it (replays the moves).
  // What the server counts for someone: your own, or anyone's for team management.
  async coinCheck(req) {
    return (await callable('coinCheck')(req)).data;
  },
  async funGame(req) {
    return (await callable('funGame')(req)).data;
  },
  async submitTournamentScore(req) {
    return (await callable('submitTournamentScore')(req)).data;
  },
  // A race's live picture of each player's board (raceLive/{race}_{uid}).
  setRaceLive(race, data, actor) {
    const uid = auth.currentUser?.uid;
    if (!uid) return Promise.resolve();
    return quietSetDoc(doc(db, 'raceLive', `${race}_${uid}`), { ...data, race, uid, name: actor.name, at: Date.now() });
  },
  subscribeRaceLive(race, cb) {
    return onSnapshot(
      query(collection(db, 'raceLive'), where('race', '==', race)),
      (snap) => cb(snap.docs.map((d) => d.data())),
      () => cb([]),
    );
  },
  subscribeBank(cb) {
    return onSnapshot(
      collection(db, 'bank'),
      // By doc id, with the id on each (two docs can't hide each other, and one is counted once).
      (snap) => cb(Object.fromEntries(snap.docs.map((d) => [d.id, { ...d.data(), id: d.id }]))),
      (e) => console.warn('bank', e),
    );
  },
  // The coin season (settings/coinSeason, written by the coinSeason function)
  // and each finished season's hall of fame (coinSeasons).
  subscribeCoinSeason(cb) {
    return onSnapshot(
      doc(db, 'settings', 'coinSeason'),
      (snap) => cb(snap.data() || null),
      () => {},
    );
  },
  subscribeSeasons(cb) {
    return onSnapshot(
      collection(db, 'coinSeasons'),
      (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => cb([]),
    );
  },
  // The owner's reset and its undo (functions/coinSeason.js): { ok, … } or { note }.
  async coinSeason(req) {
    // Longer than the function itself may run (60 s), so a slow launch still gets its answer.
    return (await callable('coinSeason', { timeout: 70000 })(req)).data;
  },
  // Your goals docs for today and this week (goals/{key}_{day}, goals/{key}_w{mon}; functions/goals.js).
  subscribeGoals(name, day, mon, cb) {
    const key = nameKey(name);
    const got = { day: null, week: null };
    const send = () => cb({ ...got });
    const a = onSnapshot(doc(db, 'goals', `${key}_${day}`), (s) => ((got.day = s.exists() ? s.data() : null), send()), (e) => console.warn('goals', e));
    const b = onSnapshot(doc(db, 'goals', `${key}_w${mon}`), (s) => ((got.week = s.exists() ? s.data() : null), send()), (e) => console.warn('goals', e));
    return () => {
      a();
      b();
    };
  },
  // The owner's Usage page (functions/usage.js): { ok, at, usage }.
  async usage(req = {}) {
    return (await callable('usage')(req)).data;
  },
  // The daily jackpot (4.0): the latest few days' pot docs (today's, and the
  // last drawn ones for "last winner"), newest first.
  subscribeJackpot(cb) {
    return onSnapshot(
      query(collection(db, 'jackpot'), orderBy('drawAt', 'desc'), limit(4)),
      (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => cb([]),
    );
  },
  subscribeLottery(cb) {
    return onSnapshot(
      doc(db, 'lottery', 'current'),
      (snap) => cb(snap.data() || null),
      () => cb(null),
    );
  },
  // Asher's switches (settings/controls, controls.js): tabs, channels, and
  // features that are off for everyone but him.
  subscribeControls(cb) {
    return onSnapshot(
      doc(db, 'settings', 'controls'),
      (snap) => cb(snap.data() || {}),
      () => {},
    );
  },
  saveControls(patch, actor) {
    return setDoc(doc(db, 'settings', 'controls'), { ...patch, by: actor.name, updatedAt: Date.now() }, { merge: true });
  },
  // The launch film (src/film/rules.js): on plays it for everyone (again), off
  // stops showing it. Read and written in one go and only online, so a press
  // that didn't go through shows nothing anywhere, on this device either.
  async setFilm(on, actor) {
    if (!isOnline()) throw needsInternet();
    const ref = doc(db, 'settings', 'controls');
    await runTransaction(db, async (tx) => {
      const was = (await tx.get(ref)).data();
      if (on && was?.v4Live !== true) throw new Error(FILM_NEEDS_4);
      const film = on ? { at: nextAt(filmOf(was), serverNow()), by: actor.name } : stopped(actor.name);
      tx.set(ref, { film, by: actor.name, updatedAt: Date.now() }, { merge: true });
    });
  },
  // Asher's switch that shuts the app down for everyone else (settings/shutdown),
  // and what people write back from the shutdown screen (shutdownReplies).
  subscribeShutdown(cb) {
    return onSnapshot(
      doc(db, 'settings', 'shutdown'),
      (snap) => cb(snap.data() || null),
      () => {},
    );
  },
  setShutdown(data, actor) {
    return setDoc(doc(db, 'settings', 'shutdown'), { ...data, by: actor.name, updatedAt: Date.now() });
  },
  // A message in someone's shutdown chat with Asher: person is whose chat it
  // is (the teammate), name is who wrote it.
  sendShutdownReply(text, round, actor, person = actor.name) {
    return setDoc(doc(collection(db, 'shutdownReplies')), { text, round, person, name: actor.name, byUid: actor.uid, at: Date.now() });
  },
  subscribeShutdownThread(person, cb) {
    return onSnapshot(
      query(collection(db, 'shutdownReplies'), where('person', '==', person)),
      (snap) => cb(snap.docs.map(readDoc).sort((a, b) => a.at - b.at)),
      () => cb([]),
    );
  },
  subscribeShutdownReplies(cb) {
    return onSnapshot(
      query(collection(db, 'shutdownReplies'), orderBy('at', 'desc'), limit(300)),
      (snap) => cb(snap.docs.map(readDoc)),
      () => cb([]),
    );
  },
  deleteShutdownReply(id) {
    return deleteDoc(doc(db, 'shutdownReplies', id));
  },
  // /remind: the reminders function sends it to your 🔔 (and phone) when it's time.
  addReminder({ at, text, conv }, actor) {
    return setDoc(doc(collection(db, 'reminders')), { by: actor.name, at, text, conv: conv || '', created: Date.now() });
  },
  saveProfile(name, patch) {
    return setDoc(doc(profilesCol, personId(name)), { ...patch, name, updatedAt: Date.now() }, { merge: true });
  },
  // Pictures are cropped JPEGs, or GIFs kept as they are (animated).
  async uploadAvatar(name, blob, oldPath) {
    const gif = blob.type === 'image/gif';
    const path = `avatars/${personId(name)}-${itemId()}.${gif ? 'gif' : 'jpg'}`;
    const r = fileRef(storage, path);
    await uploadBytes(r, blob, { contentType: gif ? 'image/gif' : 'image/jpeg' });
    const photo = { url: await getDownloadURL(r), path };
    await this.saveProfile(name, { photo });
    if (oldPath) await deleteObject(fileRef(storage, oldPath)).catch(() => {});
    return photo;
  },
  async uploadBanner(name, blob, oldPath) {
    const gif = blob.type === 'image/gif';
    const path = `banners/${personId(name)}-${itemId()}.${gif ? 'gif' : 'jpg'}`;
    const r = fileRef(storage, path);
    await uploadBytes(r, blob, { contentType: gif ? 'image/gif' : 'image/jpeg' });
    const banner = { url: await getDownloadURL(r), path };
    await this.saveProfile(name, { banner });
    if (oldPath) await deleteObject(fileRef(storage, oldPath)).catch(() => {});
  },
  // A custom profile effect's picture (PNG/GIF/WebP/JPEG, shrunk first).
  async uploadEffectImage(name, file, oldPath) {
    const ext = { 'image/gif': 'gif', 'image/png': 'png', 'image/webp': 'webp' }[file.type] || 'jpg';
    const path = `effects/${personId(name)}-${itemId()}.${ext}`;
    const r = fileRef(storage, path);
    await uploadBytes(r, file, { contentType: file.type || 'image/png' });
    if (oldPath) await deleteObject(fileRef(storage, oldPath)).catch(() => {});
    return { url: await getDownloadURL(r), path };
  },
  // A picture or GIF for an ad (Asher's own or a teammate's booked spot).
  async uploadAdImage(name, blob) {
    const gif = blob.type === 'image/gif';
    const r = fileRef(storage, `adpics/${personId(name)}-${itemId()}.${gif ? 'gif' : 'jpg'}`);
    await uploadBytes(r, blob, { contentType: gif ? 'image/gif' : 'image/jpeg' });
    return getDownloadURL(r);
  },
  async removeBanner(name, oldPath) {
    await this.saveProfile(name, { banner: null });
    if (oldPath) await deleteObject(fileRef(storage, oldPath)).catch(() => {});
  },
  async removeAvatar(name, oldPath) {
    await this.saveProfile(name, { photo: null });
    if (oldPath) await deleteObject(fileRef(storage, oldPath)).catch(() => {});
  },
  // A removed picture or banner's file, once its Undo has run out.
  deleteProfileFile(path) {
    return path ? deleteObject(fileRef(storage, path)).catch(() => {}) : Promise.resolve();
  },

  // Who's online: each device writes a heartbeat (and what it's typing in).
  subscribePresence(cb, onError) {
    return onSnapshot(presenceCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  setPresence(actor, patch) {
    if (actor.uid === leavingUid) return Promise.resolve(); // signing out: they'd look online again
    // Offline, "online" and "typing" mean nothing, and a pile of them would send on reconnect.
    if (!isOnline()) return Promise.resolve();
    return quietSetDoc(doc(presenceCol, actor.uid), { name: actor.name, ...patch }, { merge: true });
  },

  // Team stickers, sent as their own message.
  subscribeStickers(cb, onError) {
    return onSnapshot(stickersCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  async addSticker(name, file, actor) {
    const ext = { 'image/gif': 'gif', 'image/png': 'png', 'image/webp': 'webp' }[file.type] || 'jpg';
    const ref = doc(stickersCol);
    const path = `stickers/${ref.id}.${ext}`;
    const r = fileRef(storage, path);
    await uploadBytes(r, file, { contentType: file.type || 'image/png' });
    await setDoc(ref, { name, url: await getDownloadURL(r), path, by: actor.name, at: Date.now() });
  },
  async deleteSticker(s) {
    await deleteDoc(doc(stickersCol, s.id));
    await deleteObject(fileRef(storage, s.path)).catch(() => {});
  },

  // Feature requests: anyone sends one and adds 👍; team management sets the
  // status and replies.
  subscribeRequests(cb, onError) {
    return onSnapshot(requestsCol, (snap) => cb(snap.docs.map(readDoc).sort((a, b) => b.at - a.at)), onError);
  },
  // Resolves the new request's id (/request posts a card that links to it).
  // extra: 4.0's Feedback fields (shared/feedback.js feedbackFields: type, tags, a Bug's screenshot).
  addRequest(text, actor, kind = '', extra = null) {
    const ref = doc(requestsCol);
    return setDoc(ref, { text, ...actorFields(actor), at: Date.now(), status: 'new', votes: {}, ...(kind ? { kind } : {}), ...(extra || {}) }).then(() => ref.id);
  },
  // A Bug's screenshot (Feedback, 4.0): shrunk JPEGs, a folder per photo, like wish photos.
  async uploadFeedbackPhoto({ full, thumb, width, height }, actor) {
    return { ...(await uploadPhoto(`feedback/${itemId()}`, { full, thumb })), width, height, by: actor.name, at: Date.now() };
  },
  updateRequest(id, patch, actor) {
    return updateDoc(doc(requestsCol, id), { ...patch, updatedBy: actor.name, updatedAt: Date.now() });
  },
  // vote: 'up' (👍), 'down' (👎), or null (neither). One at a time.
  voteRequest(id, name, vote) {
    return updateDoc(
      doc(requestsCol, id),
      new FieldPath('votes', name),
      vote === 'up' ? true : deleteField(),
      new FieldPath('downvotes', name),
      vote === 'down' ? true : deleteField(),
    );
  },
  // shot: a Bug's screenshot (Feedback), removed with it.
  async deleteRequest(id, shot = null) {
    await deleteDoc(doc(requestsCol, id));
    if (shot?.path) await deletePhotoFiles(shot).catch((e) => console.warn('feedback photo', e));
  },

  // Shifts: clock in/out (start and end in ms; end is null while running).
  // The lab log (labLog.js): logs from sinceDay on.
  // sure: cb also gets whether that's only what this device has saved so far
  // (offline, that can be a few of them, or none), and is told when it changes.
  subscribeLabLogs(sinceDay, cb, onError, sure = false) {
    return onSnapshot(query(labLogsCol, where('day', '>=', sinceDay)), { includeMetadataChanges: sure }, (snap) => cb(snap.docs.map(readDoc), snap.metadata.fromCache), onError);
  },
  // Older logs for the Lab log page (4.0): days from `from` up to (not
  // including) `to`, once (the newest month stays live above). Offline it
  // answers with what this device has saved, which can be nothing: partial
  // says so, so the page doesn't take it for everything.
  async loadLabLogs(from, to) {
    const snap = await getDocs(query(labLogsCol, where('day', '>=', from), where('day', '<', to)));
    const logs = snap.docs.map(readDoc);
    return snap.metadata.fromCache ? Object.assign(logs, { partial: true }) : logs;
  },
  // The Lab log page's reactions and comments (shared/labPage.js
  // threadsOf): #lab-log's messages about these logs, live. 30 ids per
  // query (Firestore's limit for "in").
  subscribeLabThreads(logIds, cb, onError) {
    const ids = [...new Set(logIds)].filter(Boolean);
    if (!ids.length) {
      cb([]);
      return () => {};
    }
    const parts = new Map();
    const chunks = [];
    for (let i = 0; i < ids.length; i += 30) chunks.push(ids.slice(i, i + 30));
    const offs = chunks.map((chunk, i) =>
      onSnapshot(
        query(convCol('lab-log'), where('labLog', 'in', chunk)),
        (snap) => {
          parts.set(i, snap.docs.map(readDoc));
          if (parts.size === chunks.length) cb([...parts.values()].flat());
        },
        onError,
      ),
    );
    return () => offs.forEach((off) => off());
  },
  // The Lab log page's server calls (4.0, functions/labLogTools.js):
  // { action: 'thread', id } or { action: 'nudge', person, day }.
  async labLogTools(req) {
    return (await callable('labLogTools')(req)).data;
  },
  // Season Wrapped (4.0, functions/wrapped.js): settings/wrapped says whether
  // it's open (the server writes it), and every read and action goes through
  // the wrapped function: { action: 'mine' | 'watched' | 'share' | 'preview' | 'open' | 'close', … }.
  subscribeWrapped(cb) {
    return onSnapshot(
      doc(db, 'settings', 'wrapped'),
      (snap) => cb(snap.data() || {}),
      () => cb({}),
    );
  },
  async wrapped(req) {
    return (await callable('wrapped')(req)).data;
  },
  // One log per person per day; the onLabLog function keeps #lab-log's post up to date.
  saveLabLog(id, log, actor) {
    return setDoc(doc(labLogsCol, id), { ...log, updatedAt: Date.now(), updatedBy: actor.name }, { merge: true });
  },
  // A photo for a lab log (already shrunk by preparePhoto), kept with #lab-log's photos.
  async uploadLabPhoto(prepared) {
    const up = await uploadPhoto(convFolder('lab-log'), prepared);
    return { url: up.url, thumbUrl: up.thumbUrl, path: up.path || '', width: prepared.width, height: prepared.height };
  },
  // A voice note (up to 30 s), named after the person so only they or team
  // management can remove it (storage.rules).
  async uploadLabVoice(blob, ms, actor) {
    const type = (blob.type || 'audio/mp4').split(';')[0];
    const ext = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/aac': 'aac' }[type] || 'm4a';
    const path = `voice/${personId(actor.name)}-${itemId()}.${ext}`;
    const r = fileRef(storage, path);
    await uploadBytes(r, blob, { contentType: type });
    return { url: await getDownloadURL(r), path, type, ms: Math.round(ms) };
  },
  deleteLabVoice(voice) {
    return voice?.path ? deleteObject(fileRef(storage, voice.path)).catch(() => {}) : Promise.resolve();
  },
  // How often the team uses each suggestion chip (ids from labLog.js CHIPS),
  // so the common ones come first.
  subscribeLabChips(cb) {
    return onSnapshot(
      doc(db, 'labChips', 'counts'),
      (snap) => cb(snap.data()?.counts || {}),
      () => cb({}),
    );
  },
  bumpLabChips(ids) {
    if (!ids.length) return Promise.resolve();
    return quietSetDoc(
      doc(db, 'labChips', 'counts'),
      { counts: Object.fromEntries(ids.map((id) => [id, increment(1)])), updatedAt: Date.now() },
      { merge: true },
    ).catch(() => {});
  },
  // Tasks you opened, moved or commented on today (labLog.js): picked for you
  // in today's log, on any of your devices.
  async getLabTouches(day, name) {
    try {
      const snap = await getDoc(doc(db, 'labTouches', `${day}_${personId(name)}`));
      return snap.data()?.taskIds || [];
    } catch {
      return [];
    }
  },
  addLabTouch(day, name, taskId) {
    return quietSetDoc(
      doc(db, 'labTouches', `${day}_${personId(name)}`),
      { day, person: name, taskIds: arrayUnion(taskId), at: Date.now() },
      { merge: true },
    ).catch(() => {});
  },

  // A day you walked around Pet City (the owner's Usage page counts the days).
  addCityVisit(day, name) {
    return quietSetDoc(doc(db, 'cityVisits', `${day}_${personId(name)}`), { day, person: name, at: Date.now() }).catch(() => {});
  },

  subscribeShifts(cb, onError) {
    return onSnapshot(shiftsCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  startShifts(people, start, extra, actor) {
    const batch = writeBatch(db);
    for (const person of people)
      batch.set(doc(shiftsCol), {
        person,
        start,
        end: null,
        note: '',
        subteam: '',
        taskIds: [],
        ...extra,
        ...actorFields(actor),
        at: Date.now(),
      });
    return batch.commit();
  },
  updateShift(id, patch, actor) {
    return updateDoc(doc(shiftsCol, id), { ...patch, updatedBy: actor.name });
  },
  // Judge interview practice and the outreach log (4.0): the team reads
  // judging/* (the question bank and settings/length), judgeRuns/* and
  // outreach/*; every change goes through the ftcTools function
  // (functions/ftc.js, the actions in functions/shared/ftc.js).
  subscribeJudging(cb, onError) {
    return onSnapshot(
      collection(db, 'judging'),
      (snap) => {
        const all = snap.docs.map(readDoc);
        cb({ settings: all.find((d) => d.id === 'settings') || null, questions: all.filter((d) => d.id !== 'settings') });
      },
      onError,
    );
  },
  subscribeJudgeRuns(cb, onError) {
    return onSnapshot(query(collection(db, 'judgeRuns'), orderBy('at', 'desc'), limit(300)), (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  subscribeOutreach(cb, onError) {
    return onSnapshot(collection(db, 'outreach'), (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  async ftcTools(action, data) {
    return (await callable('ftcTools')({ ...data, action })).data;
  },
  async uploadOutreachPhoto({ full, thumb, width, height }, actor) {
    return { ...(await uploadPhoto(`outreach/${itemId()}`, { full, thumb })), width, height, by: actor.name, at: Date.now() };
  },
  deleteOutreachPhoto(photo) {
    return deletePhotoFiles(photo);
  },

  // The lab location check (functions/autoshift.js labLocation): the spot
  // and radius (team management), the test, and your check for a running
  // shift. Results live in shiftLocs/{shiftId} (you and team management).
  async labLocation(req) {
    return (await callable('labLocation')(req)).data;
  },
  // Your check for one shift (null when not checked yet).
  subscribeShiftLoc(shiftId, cb) {
    return onSnapshot(
      doc(db, 'shiftLocs', shiftId),
      (d) => cb(d.exists() ? { id: d.id, ...d.data() } : null),
      () => cb(null),
    );
  },
  // Team management: the latest checks, for the badges.
  subscribeShiftLocs(cb, onError) {
    return onSnapshot(query(collection(db, 'shiftLocs'), orderBy('at', 'desc'), limit(500)), (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  deleteShift(id) {
    return deleteDoc(doc(shiftsCol, id));
  },
  // Changes to finished shifts, each written down in shiftEdits (who, when,
  // the times before and after) in the same batch. `shift` is the shift as
  // saved (its person under the name it was saved with). A teammate's own
  // records have ids the rules check: <shift>_<editCount> and <shift>_del.
  subscribeShiftEdits(cb, onError) {
    return onSnapshot(query(shiftEditsCol, orderBy('at', 'desc'), limit(200)), (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  // Shorter (teammates) or anything (team management): patch has start/end and any details.
  editShift(shift, patch, kind, actor, requestId) {
    const n = (shift.editCount || 0) + 1;
    const at = Date.now();
    const batch = writeBatch(db);
    batch.update(doc(shiftsCol, shift.id), { ...patch, editCount: n, editedAt: at, editedBy: actor.name, updatedBy: actor.name });
    const edit = editRecord(shift, kind, { start: patch.start ?? shift.start, end: patch.end ?? shift.end }, actor, at, requestId);
    batch.set(kind === 'shorten' ? doc(shiftEditsCol, `${shift.id}_${n}`) : doc(shiftEditsCol), edit);
    return batch.commit();
  },
  removeShift(shift, actor) {
    const batch = writeBatch(db);
    batch.delete(doc(shiftsCol, shift.id));
    batch.set(doc(shiftEditsCol, `${shift.id}_del`), editRecord(shift, 'delete', null, actor, Date.now()));
    return batch.commit();
  },
  // Team management adding a missed shift for someone.
  addShift(data, actor) {
    const ref = doc(shiftsCol);
    const at = Date.now();
    const batch = writeBatch(db);
    batch.set(ref, { note: '', subteam: '', taskIds: [], ...data, ...actorFields(actor), at });
    batch.set(doc(shiftEditsCol), editRecord({ id: ref.id, person: data.person }, 'add', { start: data.start, end: data.end }, actor, at));
    return batch.commit();
  },
  // Asking for a missed shift or a longer one; team management decides.
  subscribeShiftRequests(cb, onError) {
    return onSnapshot(shiftRequestsCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  requestShift(req, actor) {
    return setDoc(doc(shiftRequestsCol), { ...req, status: 'pending', ...actorFields(actor), at: Date.now() });
  },
  cancelShiftRequest(id) {
    return deleteDoc(doc(shiftRequestsCol, id));
  },
  // Approving adds the shift (or makes it longer) and writes it down, in one batch.
  // shift: the shift a longer-shift request is for, as saved now (null if it's gone).
  async decideShiftRequest(req, approve, shift, actor) {
    const at = Date.now();
    const batch = writeBatch(db);
    batch.update(doc(shiftRequestsCol, req.id), { status: approve ? 'approved' : 'declined', decidedBy: actor.name, decidedAt: at });
    if (approve) {
      const span = { start: req.start, end: req.end };
      if (req.kind === 'extend' && shift) {
        batch.update(doc(shiftsCol, shift.id), { ...span, editCount: (shift.editCount || 0) + 1, editedAt: at, editedBy: actor.name, updatedBy: actor.name });
        batch.set(doc(shiftEditsCol), editRecord(shift, 'approve', span, actor, at, req.id));
      } else {
        const ref = doc(shiftsCol);
        const details = { note: req.note || '', subteam: req.subteam || '', taskIds: req.taskIds || [] };
        batch.set(ref, { person: req.person, ...span, ...details, ...actorFields(actor), at });
        batch.set(doc(shiftEditsCol), editRecord({ id: ref.id, person: req.person }, 'approve', span, actor, at, req.id));
      }
    }
    return batch.commit();
  },
  // Lab check-ins: team management asks who's coming (lunch / after school);
  // everyone answers for themselves.
  subscribeCheckins(cb, onError) {
    return onSnapshot(checkinsCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  addCheckin(data, actor) {
    return setDoc(doc(checkinsCol), { ...data, answers: {}, ...actorFields(actor), at: Date.now() });
  },
  answerCheckin(id, name, answer) {
    return updateDoc(doc(checkinsCol, id), new FieldPath('answers', name), { ...answer, at: Date.now() });
  },
  deleteCheckin(id) {
    return deleteDoc(doc(checkinsCol, id));
  },
  // Team management: one time of an asked check-in not available (reason, ''
  // for none) or back on (null). Answers stay (shared/checkin.js offOf).
  setCheckinOff(id, slot, reason) {
    return updateDoc(doc(checkinsCol, id), new FieldPath('off', slot), reason == null ? deleteField() : reason);
  },
  // Undo for "Not today": the check-in asked again (Shifts.jsx clears its answers).
  restoreCheckin(c) {
    const { id, ...data } = c;
    return setDoc(doc(checkinsCol, id), data);
  },
  // The schedule: planned shifts people can sign up for.
  subscribeShiftPlans(cb, onError) {
    return onSnapshot(shiftPlansCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  addShiftPlans(plans, actor) {
    const batch = writeBatch(db);
    for (const p of plans) batch.set(doc(shiftPlansCol), { ...p, people: {}, createdBy: actor.name, at: Date.now() });
    return batch.commit();
  },
  updateShiftPlan(id, patch, actor) {
    return updateDoc(doc(shiftPlansCol, id), { ...patch, updatedBy: actor.name });
  },
  // oldKeys: answers saved under this person's old names, replaced by this one.
  // The rules only let people touch their first and current names, so if
  // clearing an older one is refused, just save the answer.
  async rsvpShiftPlan(id, name, answer, oldKeys = []) {
    const ref = doc(shiftPlansCol, id);
    const value = answer || deleteField();
    if (oldKeys.length) {
      try {
        return await updateDoc(ref, new FieldPath('people', name), value, ...oldKeys.flatMap((k) => [new FieldPath('people', k), deleteField()]));
      } catch (e) {
        if (e?.code !== 'permission-denied') throw e;
      }
    }
    return updateDoc(ref, new FieldPath('people', name), value);
  },
  deleteShiftPlans(ids) {
    const batch = writeBatch(db);
    for (const id of ids) batch.delete(doc(shiftPlansCol, id));
    return batch.commit();
  },

  // Team emoji, used as :name: in messages and reactions.
  subscribeEmoji(cb, onError) {
    return onSnapshot(emojiCol, (snap) => cb(snap.docs.map(readDoc)), onError);
  },
  async addEmoji(name, file, actor) {
    const ext = { 'image/gif': 'gif', 'image/png': 'png', 'image/webp': 'webp' }[file.type] || 'jpg';
    const path = `emoji/${name}-${itemId()}.${ext}`;
    const r = fileRef(storage, path);
    await uploadBytes(r, file, { contentType: file.type || 'image/png' });
    await setDoc(doc(emojiCol, name), { name, url: await getDownloadURL(r), path, by: actor.name, at: Date.now() });
  },
  async deleteEmoji(e) {
    await deleteDoc(doc(emojiCol, e.id));
    await deleteObject(fileRef(storage, e.path)).catch(() => {});
  },

  // Robot tab: 3D model versions (files in Storage), pins, and sandbox layouts.
  subscribeRobot(cb, onError) {
    const state = { versions: [], pins: [], layouts: [] };
    const sub = (col, field) =>
      onSnapshot(
        col,
        (snap) => {
          state[field] = snap.docs.map(readDoc);
          cb({ ...state });
        },
        onError,
      );
    const stops = [sub(robotVersionsCol, 'versions'), sub(robotPinsCol, 'pins'), sub(robotLayoutsCol, 'layouts')];
    return () => stops.forEach((s) => s());
  },

  async uploadRobotVersion(file, meta, actor, onProgress, signal) {
    const ref = doc(robotVersionsCol);
    const ext = /\.gltf$/i.test(file.name) ? 'gltf' : 'glb';
    const path = `robot/${ref.id}.${ext}`;
    const r = fileRef(storage, path);
    const task = uploadBytesResumable(r, file, { contentType: ext === 'gltf' ? 'model/gltf+json' : 'model/gltf-binary' });
    signal?.addEventListener('abort', () => task.cancel());
    await new Promise((resolve, reject) =>
      task.on('state_changed', (s) => onProgress?.(s.bytesTransferred / s.totalBytes), reject, resolve),
    );
    const url = await getDownloadURL(r);
    if (signal?.aborted) {
      await deleteObject(r).catch(() => {});
      throw new Error('stopped');
    }
    // Stopped while this waits for the server: taken back.
    signal?.addEventListener('abort', () => {
      deleteDoc(ref).catch(() => {});
      deleteObject(r).catch(() => {});
    });
    await setDoc(ref, { ...meta, path, url, size: file.size, by: actor.name, byUid: actor.uid, at: Date.now() });
  },

  async deleteRobotVersion(version, pins, layouts) {
    const batch = writeBatch(db);
    batch.delete(doc(robotVersionsCol, version.id));
    for (const p of pins) batch.delete(doc(robotPinsCol, p.id));
    for (const l of layouts) batch.delete(doc(robotLayoutsCol, l.id));
    await batch.commit();
    if (version.path) await deleteObject(fileRef(storage, version.path)).catch(() => {});
  },

  // id (4.0): the one it gets, for a drawing that's sent after it.
  createRobotPin(data, actor, id = '') {
    return setDoc(id ? doc(robotPinsCol, id) : doc(robotPinsCol), {
      resolved: false,
      taskId: '',
      partId: '',
      ...data,
      by: actor.name,
      byUid: actor.uid,
      at: Date.now(),
    });
  },
  updateRobotPin(id, patch) {
    return updateDoc(doc(robotPinsCol, id), patch);
  },
  deleteRobotPin(id) {
    return deleteDoc(doc(robotPinsCol, id));
  },
  // Undo (4.0): one that was just deleted, back as it was.
  putBackRobotPin({ id, ...pin }) {
    return setDoc(doc(robotPinsCol, id), pin);
  },
  putBackRobotLayout({ id, ...layout }) {
    return setDoc(doc(robotLayoutsCol, id), layout);
  },

  saveRobotLayout(data, actor) {
    return setDoc(doc(robotLayoutsCol), { ...data, by: actor.name, byUid: actor.uid, at: Date.now() });
  },
  deleteRobotLayout(id) {
    return deleteDoc(doc(robotLayoutsCol, id));
  },
};
