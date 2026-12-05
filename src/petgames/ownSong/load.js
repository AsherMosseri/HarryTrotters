// Play your own song (3.8): opening a song file from this device. The
// file is read and decoded right here (never uploaded), fingerprinted
// (SHA-256 of its bytes), and its analysis made in a worker (or found
// from last time). The music stays in memory only while you play it;
// what's kept (store.js) is the analysis.
import { ANALYSIS_V, analyzeSamples, downmix } from './analyze.js';
import { getSong, putSong } from './store.js';

export const MAX_SECONDS = 8 * 60;
export const MIN_SECONDS = 20;
const PLAY_RATE = 32000; // decoded at this rate: clear enough, and lighter on a phone

export const CANT_OPEN = 'This file can’t be opened here. Songs from Apple Music and other streaming apps are locked to their app, so pick a song file you own, like an MP3, M4A or WAV.';
export const TOO_SHORT = 'This song is too short to play. Pick one that’s at least 20 seconds long.';
const kind = (message) => Object.assign(new Error(message), { kind: true });

// The last song opened (kept so you can play it again without choosing it).
let current = null;
export const currentSong = () => current;
export const forgetCurrent = () => {
  current = null;
};

async function hashOf(bytes) {
  try {
    const d = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    // (no crypto.subtle: a plain fingerprint)
    const v = new Uint8Array(bytes);
    let h = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < v.length; i++) {
      h = Math.imul(h ^ v[i], 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ v[i], 0x5bd1e995) >>> 0;
    }
    return `x${h.toString(16)}${h2.toString(16)}${v.length.toString(16)}`;
  }
}

function decode(bytes) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OAC) return Promise.reject(kind(CANT_OPEN));
  let ctx;
  try {
    ctx = new OAC(2, 1, PLAY_RATE);
  } catch {
    ctx = new OAC(2, 1, 44100);
  }
  return new Promise((resolve, reject) => {
    const p = ctx.decodeAudioData(bytes, resolve, reject);
    if (p?.then) p.then(resolve, reject);
  }).then((buf) => ({ buf, ctx }));
}

// The first MAX_SECONDS of a long song.
function trimmed(buf, ctx) {
  if (buf.duration <= MAX_SECONDS + 0.5) return buf;
  const len = Math.floor(MAX_SECONDS * buf.sampleRate);
  const out = ctx.createBuffer(buf.numberOfChannels, len, buf.sampleRate);
  for (let c = 0; c < buf.numberOfChannels; c++) out.getChannelData(c).set(buf.getChannelData(c).subarray(0, len));
  return out;
}

// The analysis, in a worker if this browser can (else here, a bit later).
function analyzeOff(samples, sr, onProgress) {
  const here = () =>
    new Promise((resolve, reject) =>
      setTimeout(() => {
        try {
          resolve(analyzeSamples(samples, sr, onProgress));
        } catch (e) {
          reject(e);
        }
      }, 30),
    );
  let w = null;
  try {
    w = new Worker(new URL('./analyze.worker.js', import.meta.url), { type: 'module' });
  } catch {
    return here();
  }
  return new Promise((resolve, reject) => {
    let done = false;
    w.onmessage = (e) => {
      if (e.data.progress != null) return onProgress(e.data.progress);
      done = true;
      w.terminate();
      if (e.data.error) reject(new Error(e.data.error));
      else resolve(e.data.feats);
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      w.terminate();
      if (!done) here().then(resolve, reject);
    };
    w.postMessage({ samples, sr });
  });
}

// onStage(stage, share): 'reading', 'decoding', 'analyzing' (0-1).
// Returns { hash, name, buffer, feats, rec, long }.
export async function openFile(file, onStage = () => {}) {
  onStage('reading', 0);
  const name = (file.name || 'Your song').replace(/\.[a-z0-9]{1,5}$/i, '').slice(0, 60) || 'Your song';
  let bytes;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    throw kind(CANT_OPEN);
  }
  const hash = await hashOf(bytes);
  onStage('decoding', 0);
  let decoded;
  try {
    decoded = await decode(bytes);
  } catch {
    throw kind(CANT_OPEN);
  }
  const long = decoded.buf.duration > MAX_SECONDS + 0.5;
  const buffer = trimmed(decoded.buf, decoded.ctx);
  if (buffer.duration < MIN_SECONDS) throw kind(TOO_SHORT);
  let rec = await getSong(hash);
  let feats = rec?.feats?.v === ANALYSIS_V ? rec.feats : null;
  if (!feats) {
    onStage('analyzing', 0);
    const channels = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
    const { samples, sr } = downmix(channels, buffer.sampleRate, MAX_SECONDS);
    feats = await analyzeOff(samples, sr, (p) => onStage('analyzing', p));
    rec = { hash, name, seconds: buffer.duration, bpm: feats.grid.bpm, beat0: feats.grid.beat0, offset: 0, bests: rec?.bests || {}, at: Date.now() };
  } else rec = { ...rec, name, at: Date.now() };
  delete rec.feats;
  await putSong({ ...rec, feats });
  current = { hash, name, buffer, feats, rec, long };
  return current;
}
// Keeps a song's changes (beat fixes, bests) with the open song too.
export function keep(rec) {
  if (current?.hash === rec.hash) current = { ...current, rec };
}
