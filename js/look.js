// Theme, accent color and wallpaper.
import { settings, loadPhoto } from './store.js';

export const ACCENTS = { Teal: '#0b7a75', Blue: '#2f6fde', Violet: '#7a55c7', Rose: '#c2416b', Amber: '#b7791f', Green: '#4a7c2c' };

// "hills" is drawn from the accent color and changes with light and dark mode.
export const WALLPAPERS = {
  hills: { name: 'Hills', accent: '#0b7a75' },
  dawn: { name: 'Dawn', accent: '#b8506f', css: 'radial-gradient(120% 90% at 15% 100%, #ffd8a8, transparent 60%), linear-gradient(170deg, #6b5b95, #d9738a 55%, #f7b58c)' },
  lagoon: { name: 'Lagoon', accent: '#167c8c', css: 'radial-gradient(90% 80% at 85% 10%, #f4dfae, transparent 60%), linear-gradient(200deg, #7cc7b8, #1f8a92 55%, #0d4a63)' },
  night: { name: 'Night', accent: '#5a6fd0', css: 'radial-gradient(80% 70% at 75% 100%, #47589e, transparent 70%), linear-gradient(180deg, #0c1230, #252f63)' },
  plain: { name: 'Plain color', css: 'var(--page)' },
};

const HILLS = `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop class="sky1" offset="0"/><stop class="sky2" offset=".75"/></linearGradient></defs>
  <rect width="1600" height="900" fill="url(#sky)"/>
  <circle class="sun" cx="1240" cy="250" r="92"/>
  <path class="h1" d="M0 560C180 470 300 430 450 490S720 600 900 500s330-150 700 20v380H0Z"/>
  <path class="h2" d="M0 650c220-90 400-60 600 0s380 40 560-40 300-70 440-20v310H0Z"/>
  <path class="h3" d="M0 700c160 20 330 90 560 70s360-130 600-110 320 90 440 80v160H0Z"/>
  <path class="h4" d="M0 830c260-70 470-50 720-10s520 40 880-50v130H0Z"/>
</svg>`;

const systemDark = matchMedia('(prefers-color-scheme: dark)');
const root = document.documentElement;
let drawn;

export const isDark = () => (settings.theme === 'auto' ? systemDark.matches : settings.theme === 'dark');

export function accent() {
  if (!settings.match) return settings.accent;
  if (settings.wallpaper === 'photo') return settings.photoAccent;
  return WALLPAPERS[settings.wallpaper]?.accent || settings.accent;
}

export function applyLook() {
  root.dataset.theme = isDark() ? 'dark' : 'light';
  root.style.setProperty('--seed', accent());
  root.style.setProperty('--text-size', `${settings.textSize}px`);
  root.style.setProperty('--blur', `${settings.blur}px`);
  root.style.setProperty('--dim', settings.dim / 100);
}

export async function applyWallpaper(photoChanged = false) {
  const id = settings.wallpaper;
  if (drawn === id && !photoChanged) return;
  drawn = id;
  const box = document.getElementById('wallpaper');
  if (id === 'photo') {
    const photo = await loadPhoto();
    if (drawn !== 'photo') return; // changed again while loading
    box.replaceChildren();
    box.style.background = photo ? `center / cover url("${photo}")` : 'var(--page)';
  } else if (id === 'hills') {
    box.style.background = '';
    box.innerHTML = HILLS;
  } else {
    box.replaceChildren();
    box.style.background = (WALLPAPERS[id] || WALLPAPERS.plain).css;
  }
}

systemDark.addEventListener('change', () => { applyLook(); document.dispatchEvent(new Event('themechange')); });

// ---------- images ----------

// Shrinks an image file so it stays small enough to store.
export async function shrinkImage(file, maxSide, type) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error("That file couldn't be opened as an image. Try a JPG, PNG or WebP."); }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return { url: canvas.toDataURL(type, 0.86), accent: mainColor(canvas) };
}

// Finds the most common strong color, ignoring grays, near-black and near-white.
function mainColor(source) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 48;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(source, 0, 0, 48, 48);
  const { data } = context.getImageData(0, 0, 48, 48);
  const buckets = Array.from({ length: 24 }, () => [0, 0, 0, 0]);
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = data.subarray(i, i + 3);
    const max = Math.max(r, g, b);
    const spread = max - Math.min(r, g, b);
    if (max < 40 || spread < 24) continue;
    let hue = max === r ? (g - b) / spread : max === g ? 2 + (b - r) / spread : 4 + (r - g) / spread;
    hue = (hue + 6) % 6;
    const bucket = buckets[Math.floor(hue * 4) % 24];
    bucket[0] += r * spread; bucket[1] += g * spread; bucket[2] += b * spread; bucket[3] += spread;
  }
  const [r, g, b, weight] = buckets.reduce((best, x) => (x[3] > best[3] ? x : best));
  if (!weight) return '#5f6b73';
  return `#${[r, g, b].map((v) => Math.round(v / weight).toString(16).padStart(2, '0')).join('')}`;
}
