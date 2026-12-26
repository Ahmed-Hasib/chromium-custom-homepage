// The Customize panel.
import { settings, save, resetSettings, savePhoto, loadPhoto, VIEWS, DEFAULTS } from './store.js';
import { hostOf, parseAddress } from './data.js';
import { ACCENTS, WALLPAPERS, accent, applyLook, applyWallpaper, shrinkImage } from './look.js';
import { $, el, icon, iconButton, attempt, swatches } from './ui.js';

const form = $('settings');
const panel = $('panel');
const NUMBERS = ['blur', 'dim', 'limit', 'days', 'textSize'];
const FIELDS = ['theme', 'blur', 'dim', 'match', 'tileSize', 'suggest', 'newTab', 'layout', 'limit', 'days', 'groupSites', 'clock', 'textSize'];
let refresh;

async function change(changes, photoChanged) {
  await save(changes);
  applyLook();
  await applyWallpaper(photoChanged);
  await drawPanel();
  await refresh();
}

export async function drawPanel() {
  if (panel.inert) return;
  for (const name of FIELDS) {
    const field = form.elements[name];
    if (field.type === 'checkbox') field.checked = settings[name];
    else field.value = settings[name];
  }
  if (document.activeElement !== form.elements.hidden) form.elements.hidden.value = settings.hidden.join('\n');

  swatches($('accents'), ACCENTS, accent(), (color) => attempt(() => change({ accent: color, match: false })));

  $('viewOrder').replaceChildren(...settings.viewOrder.map((key, i) => {
    const box = el('input', { type: 'checkbox', className: 'switch', checked: !settings.viewsOff.includes(key) });
    box.addEventListener('change', () => attempt(() => change({
      viewsOff: box.checked ? settings.viewsOff.filter((k) => k !== key) : [...settings.viewsOff, key],
    })));
    const move = (name, label, step) => {
      const button = iconButton(name, `Move ${VIEWS[key]} ${label}`, () => {
        const viewOrder = [...settings.viewOrder];
        [viewOrder[i], viewOrder[i + step]] = [viewOrder[i + step], viewOrder[i]];
        return change({ viewOrder });
      });
      button.disabled = !settings.viewOrder[i + step];
      return button;
    };
    return el('div', { className: 'row' }, el('span', { textContent: VIEWS[key] }),
      move('arrow_upward', 'earlier', -1), move('arrow_downward', 'later', 1), labelled(box, `Show ${VIEWS[key]}`));
  }));

  const photo = await loadPhoto();
  const options = Object.entries(WALLPAPERS).map(([id, w]) => wallpaperButton(id, w.name, w.css));
  if (photo) options.push(wallpaperButton('photo', 'Your photo', `center / cover url("${photo}")`));
  const upload = el('button', { type: 'button', className: 'wallpaper upload' }, icon('upload'), el('span', { textContent: photo ? 'Replace photo' : 'Upload photo' }));
  upload.addEventListener('click', () => $('photoFile').click());
  $('wallpapers').replaceChildren(...options, upload);
}

function labelled(input, label) {
  input.setAttribute('aria-label', label);
  return input;
}

function wallpaperButton(id, name, css) {
  const button = el('button', { type: 'button', className: `wallpaper ${id}`, title: name, 'aria-label': name, 'aria-pressed': String(settings.wallpaper === id) }, icon('check'));
  if (css) button.style.background = css;
  button.addEventListener('click', () => attempt(() => change({ wallpaper: id })));
  return button;
}

export async function togglePanel(open = panel.inert) {
  panel.inert = !open;
  document.body.classList.toggle('panelOpen', open);
  $('customize').setAttribute('aria-expanded', String(open));
  if (open) {
    await drawPanel();
    $('closePanel').focus();
  } else $('customize').focus();
}

export function setupPanel(options) {
  ({ refresh } = options);
  $('closePanel').addEventListener('click', () => togglePanel(false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.inert && !$('siteDialog').open) togglePanel(false);
  });

  form.addEventListener('submit', (event) => event.preventDefault());
  // Sliders preview while moving and save when released.
  form.addEventListener('input', ({ target }) => {
    if (target.type !== 'range') return;
    settings[target.name] = Number(target.value);
    applyLook();
  });
  form.addEventListener('change', ({ target }) => {
    const { name } = target;
    if (!(name in DEFAULTS)) return;
    let value = target.type === 'checkbox' ? target.checked : target.value;
    if (NUMBERS.includes(name)) value = Number(value);
    if (name === 'limit') value = Math.min(100, Math.max(1, Math.round(value) || DEFAULTS.limit));
    if (name === 'hidden') value = [...new Set(value.split('\n').map((line) => hostOf(parseAddress(line))).filter(Boolean))];
    attempt(() => change({ [name]: value }));
  });

  $('photoFile').addEventListener('change', ({ target }) => attempt(async () => {
    const [file] = target.files;
    target.value = '';
    if (!file) return;
    const photo = await shrinkImage(file, 2560, 'image/jpeg');
    await savePhoto(photo.url);
    await change({ wallpaper: 'photo', photoAccent: photo.accent }, true);
  }));

  $('reset').addEventListener('click', () => attempt(async () => {
    await resetSettings();
    await change({});
  }));
}
