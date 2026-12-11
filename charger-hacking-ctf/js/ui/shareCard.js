// Results card: a 1200×630 image (the usual social-media preview size) to download or share.
import { h, fmtDuration } from '../core/dom.js';
import { t, tm, getLang } from '../core/i18n.js';
import { getMode, debriefRows } from '../game/difficulty.js';
import { showModal } from './modal.js';
import { toast } from './toast.js';
import { copyText } from './contextmenu.js';

const W = 1200;
const H = 630;
const SANS = '"Inter", system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const MONO = 'ui-monospace, "SF Mono", "JetBrains Mono", "Cascadia Mono", Consolas, monospace';

// The page the game is played on (no query or hash), used as the link in shared posts.
const gameUrl = () => `${location.origin}${location.pathname}`;

function results(s) {
  const mode = getMode(s);
  return {
    mode,
    modeName: t(`mode.${mode}`),
    time: fmtDuration((s.finishedAt || Date.now()) - s.startedAt),
    hints: s.hintsUsed,
    shocks: s.shocks,
    weaknesses: debriefRows(s).map((i) => tm(`end.v${i}.weak`, mode)),
  };
}

export function shareText(s) {
  const r = results(s);
  return t('share.text', { mode: r.modeName, time: r.time, hints: r.hints });
}

function roundRect(g, x, y, w, hgt, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + hgt, r);
  g.arcTo(x + w, y + hgt, x, y + hgt, r);
  g.arcTo(x, y + hgt, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export async function drawResultCard(s) {
  await document.fonts?.ready;
  const r = results(s);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');

  // Background: night blue with a red glow where the grid went down, and a faint grid.
  g.fillStyle = '#070b14';
  g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W * 0.82, H * 0.1, 20, W * 0.82, H * 0.1, 620);
  glow.addColorStop(0, 'rgba(255, 70, 70, .28)');
  glow.addColorStop(1, 'rgba(255, 70, 70, 0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(120, 150, 210, .06)';
  g.lineWidth = 1;
  for (let x = 0; x <= W; x += 40) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); g.stroke(); }
  for (let y = 0; y <= H; y += 40) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke(); }

  // Header
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#ffd23f';
  g.font = `700 22px ${SANS}`;
  g.fillText('⚡ OPERATION BLACKOUT', 64, 78);
  g.fillStyle = '#8b9bb6';
  g.font = `500 18px ${SANS}`;
  g.fillText(t('share.subtitle'), 64, 106);

  g.fillStyle = '#ff5f5f';
  g.shadowColor = 'rgba(255, 80, 80, .55)';
  g.shadowBlur = 30;
  g.font = `800 96px ${SANS}`;
  g.fillText(t('end.title').toUpperCase(), 60, 214);
  g.shadowBlur = 0;

  g.fillStyle = '#e6edf7';
  g.font = `500 28px ${SANS}`;
  g.fillText(t('share.headline'), 64, 266);

  // Stat tiles
  const stats = [
    [t('end.mode'), r.modeName, true],
    [t('end.time'), r.time],
    [t('end.hints'), String(r.hints)],
    [t('end.shocks'), String(r.shocks)],
  ];
  const gap = 18;
  const tileW = (W - 128 - gap * 3) / 4;
  stats.forEach(([label, value, isText], i) => {
    const x = 64 + i * (tileW + gap);
    const y = 304;
    roundRect(g, x, y, tileW, 118, 16);
    g.fillStyle = '#131d33';
    g.fill();
    g.strokeStyle = '#24324e';
    g.lineWidth = 2;
    g.stroke();
    g.textAlign = 'center';
    g.fillStyle = '#ffd23f';
    g.font = isText ? `700 34px ${SANS}` : `700 46px ${MONO}`;
    let size = isText ? 34 : 46;
    while (g.measureText(value).width > tileW - 24 && size > 18) { size -= 2; g.font = isText ? `700 ${size}px ${SANS}` : `700 ${size}px ${MONO}`; }
    g.fillText(value, x + tileW / 2, y + 66);
    g.fillStyle = '#8b9bb6';
    g.font = `600 15px ${SANS}`;
    g.fillText(label.toUpperCase(), x + tileW / 2, y + 98);
    g.textAlign = 'left';
  });

  // The attack chain as chips (at most two rows).
  g.fillStyle = '#8b9bb6';
  g.font = `600 15px ${SANS}`;
  g.fillText(t('end.chain').toUpperCase(), 64, 470);
  g.font = `600 17px ${SANS}`;
  let cx = 64;
  let cy = 486;
  let row = 0;
  for (const w of r.weaknesses) {
    const tw = g.measureText(w).width + 28;
    if (cx + tw > W - 64) { row += 1; cx = 64; cy += 44; }
    if (row > 1) break;
    roundRect(g, cx, cy, tw, 34, 17);
    g.fillStyle = 'rgba(255, 95, 95, .12)';
    g.fill();
    g.strokeStyle = 'rgba(255, 95, 95, .45)';
    g.lineWidth = 1.5;
    g.stroke();
    g.fillStyle = '#ffb4b4';
    g.fillText(w, cx + 14, cy + 23);
    cx += tw + 10;
  }

  // Footer
  g.fillStyle = '#5d6f8f';
  g.font = `500 15px ${SANS}`;
  g.fillText(t('share.fiction'), 64, H - 26);
  g.textAlign = 'right';
  g.fillText(new Date(s.finishedAt || Date.now()).toLocaleDateString(getLang() === 'nl' ? 'nl-NL' : 'en-GB'), W - 64, H - 26);
  g.textAlign = 'left';

  return c;
}

const toBlob = (canvas) => new Promise((res) => canvas.toBlob(res, 'image/png'));

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Share dialog: preview, download, the device's own share sheet (if it can share files),
// and text links for a few networks (they only take text and a link, so the image is attached by hand).
export async function openShareDialog(s) {
  const canvas = await drawResultCard(s);
  const blob = await toBlob(canvas);
  const name = `operation-blackout-${new Date(s.finishedAt || Date.now()).toISOString().slice(0, 10)}.png`;
  const file = new File([blob], name, { type: 'image/png' });
  const text = shareText(s);
  const url = gameUrl();
  const enc = encodeURIComponent;
  const canShareFile = !!navigator.canShare?.({ files: [file] });

  const preview = h('img.share-preview', { src: canvas.toDataURL('image/png'), alt: t('share.alt') });
  const link = (label, href) => h('a.btn.share-net', { href, target: '_blank', rel: 'noopener noreferrer' }, label);

  showModal({
    title: t('share.title'),
    className: 'share-modal',
    body: h('div',
      preview,
      h('div.share-actions',
        h('button.btn.btn-primary', { onclick: () => download(blob, name) }, t('share.download')),
        canShareFile && h('button.btn', {
          onclick: async () => {
            try { await navigator.share({ files: [file], title: 'Operation Blackout', text: `${text} ${url}` }); }
            catch (e) { if (e?.name !== 'AbortError') toast(t('share.failed'), 'warn'); }
          },
        }, t('share.native'))),
      h('p.muted.small', t('share.networksHint')),
      h('div.share-networks',
        link('LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`),
        link('X', `https://x.com/intent/post?text=${enc(text)}&url=${enc(url)}`),
        link('Facebook', `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`),
        link('WhatsApp', `https://wa.me/?text=${enc(`${text} ${url}`)}`),
        h('button.btn.share-net', { onclick: () => { copyText(`${text} ${url}`); toast(t('share.copied'), 'success'); } }, t('share.copy')))),
    buttons: [{ label: t('end.close') }],
  });
}
