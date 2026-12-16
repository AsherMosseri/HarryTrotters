// Season Wrapped's Save as image: your summary card drawn on a story-sized
// canvas (1080 × 1920, the size Instagram stories use) and handed to the
// phone's share sheet where it can take a file, or downloaded otherwise.
// Drawn here from the numbers already on screen; no outside service.
import { TEAM_NAME, TEAM_NICKNAME } from '../../config.js';
import { rangeText, topStats } from '../../../functions/shared/wrapped.js';

export const IMAGE_W = 1080;
export const IMAGE_H = 1920;
const DISPLAY = '"Barlow Condensed", "Arial Narrow", system-ui, sans-serif';
const BODY = '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif';
const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function fit(ctx, text, max, size, font, weight = 700) {
  let s = size;
  ctx.font = `${weight} ${s}px ${font}`;
  while (ctx.measureText(text).width > max && s > 20) {
    s -= 4;
    ctx.font = `${weight} ${s}px ${font}`;
  }
  return s;
}

// Draws the card on a canvas: { me (stats), win, name }.
export async function drawWrappedImage({ me, win, name }) {
  try {
    await Promise.all([document.fonts.load(`700 80px ${DISPLAY}`), document.fonts.load(`600 40px ${DISPLAY}`)]);
  } catch {
    /* the fallback font is fine */
  }
  const c = document.createElement('canvas');
  c.width = IMAGE_W;
  c.height = IMAGE_H;
  const ctx = c.getContext('2d');
  // A bold, festive background: three colors and big soft shapes.
  const g = ctx.createLinearGradient(0, 0, IMAGE_W, IMAGE_H);
  g.addColorStop(0, '#3b0d8f');
  g.addColorStop(0.5, '#c2185b');
  g.addColorStop(1, '#ff7a18');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, IMAGE_W, IMAGE_H);
  const blob = (x, y, r, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  blob(980, 220, 260, 'rgb(255 214 102 / 30%)');
  blob(60, 860, 200, 'rgb(76 201 240 / 25%)');
  blob(900, 1520, 300, 'rgb(6 214 160 / 22%)');
  blob(160, 1780, 160, 'rgb(255 255 255 / 12%)');
  // Confetti bits.
  const bits = ['#ffd166', '#06d6a0', '#4cc9f0', '#ffffff', '#f72585'];
  for (let i = 0; i < 46; i++) {
    const x = (i * 197) % IMAGE_W;
    const y = (i * 331) % IMAGE_H;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(i);
    ctx.fillStyle = bits[i % bits.length];
    ctx.globalAlpha = 0.55;
    ctx.fillRect(-10, -4, 20, 8);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // Header.
  ctx.fillStyle = 'rgb(255 255 255 / 85%)';
  ctx.font = `600 44px ${DISPLAY}`;
  ctx.fillText(`${TEAM_NICKNAME.toUpperCase()} · ${TEAM_NAME}`, IMAGE_W / 2, 140);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 132px ${DISPLAY}`;
  ctx.fillText('SEASON', IMAGE_W / 2, 290);
  ctx.fillStyle = '#ffd166';
  ctx.fillText(`WRAPPED ${win?.sid || ''}`.trim(), IMAGE_W / 2, 410);
  // Who, and their title.
  const title = me?.title || { emoji: '✨', name: 'The Spark', line: '' };
  ctx.font = `200px ${EMOJI}`;
  ctx.fillText(title.emoji, IMAGE_W / 2, 650);
  ctx.fillStyle = '#ffffff';
  fit(ctx, name || '', 900, 84, DISPLAY);
  ctx.fillText(name || '', IMAGE_W / 2, 770);
  ctx.fillStyle = '#ffd166';
  fit(ctx, title.name.toUpperCase(), 940, 110, DISPLAY);
  ctx.fillText(title.name.toUpperCase(), IMAGE_W / 2, 890);
  if (title.line) {
    ctx.fillStyle = 'rgb(255 255 255 / 90%)';
    fit(ctx, title.line, 940, 42, BODY, 600);
    ctx.fillText(title.line, IMAGE_W / 2, 960);
  }
  // Top stats: two by two.
  const stats = topStats(me);
  const tw = 450;
  const th = 300;
  stats.forEach(([icon, value, label], i) => {
    const x = i % 2 ? IMAGE_W / 2 + 15 : IMAGE_W / 2 - 15 - tw;
    const y = 1030 + Math.floor(i / 2) * (th + 30);
    ctx.fillStyle = 'rgb(255 255 255 / 16%)';
    rounded(ctx, x, y, tw, th, 36);
    ctx.fill();
    ctx.strokeStyle = 'rgb(255 255 255 / 35%)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `64px ${EMOJI}`;
    ctx.fillText(icon, x + tw / 2, y + 90);
    ctx.fillStyle = '#ffffff';
    fit(ctx, value, tw - 40, 120, DISPLAY);
    ctx.fillText(value, x + tw / 2, y + 205);
    ctx.fillStyle = 'rgb(255 255 255 / 88%)';
    fit(ctx, label, tw - 40, 38, BODY, 600);
    ctx.fillText(label, x + tw / 2, y + 260);
  });
  if (!stats.length) {
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 52px ${BODY}`;
    ctx.fillText('Next season is yours.', IMAGE_W / 2, 1200);
  }
  // Dates.
  if (win?.from && win?.to) {
    ctx.fillStyle = 'rgb(255 255 255 / 85%)';
    ctx.font = `600 40px ${BODY}`;
    ctx.fillText(rangeText(win.from, win.to), IMAGE_W / 2, 1745);
  }
  ctx.font = `64px ${EMOJI}`;
  ctx.fillText('🐴', IMAGE_W / 2, 1850);
  return c;
}

export const canvasBlob = (c) => new Promise((done) => c.toBlob((b) => done(b), 'image/png'));

// Share the picture (phones that can take a file), or download it.
// Returns 'shared', 'saved' or 'cancelled'.
export async function saveImage(blob, fileName) {
  const file = typeof File === 'function' ? new File([blob], fileName, { type: 'image/png' }) : null;
  if (file && navigator.canShare?.({ files: [file] }) && navigator.share) {
    try {
      await navigator.share({ files: [file], title: 'Season Wrapped' });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
      // Fall back to a download.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'saved';
}
