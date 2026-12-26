// Small drawing helpers shared by the page and the panels.
import { ICONS } from './icons.js';
import { favicon } from './data.js';

export const $ = (id) => document.getElementById(id);

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (key in node && typeof value !== 'object') node[key] = value;
    else if (key === 'data') Object.assign(node.dataset, value);
    else node.setAttribute(key, value);
  }
  node.append(...children.filter(Boolean));
  return node;
}

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 -960 960 960');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

export function iconButton(name, label, action) {
  const button = el('button', { type: 'button', className: 'iconButton', title: label, 'aria-label': label }, icon(name));
  button.addEventListener('click', () => attempt(action));
  return button;
}

export function fillIcons() {
  for (const node of document.querySelectorAll('[data-icon]')) node.prepend(icon(node.dataset.icon));
}

// Some website icons are all white or all black. They get a "light" or "dark" class
// so the styles can put a contrasting background behind them.
const tones = new Map();

function toneOf(img) {
  const canvas = el('canvas', { width: 32, height: 32 });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(img, 0, 0, 32, 32);
  const { data } = context.getImageData(0, 0, 32, 32);
  let solid = 0; let light = 0; let dark = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    solid += 1;
    if (Math.min(data[i], data[i + 1], data[i + 2]) > 190) light += 1;
    if (Math.max(data[i], data[i + 1], data[i + 2]) < 70) dark += 1;
  }
  if (!solid || solid > 1000) return ''; // the icon brings its own background
  if (light / solid > 0.85) return 'light';
  return dark / solid > 0.85 ? 'dark' : '';
}

export function siteImage(url, size = 32) {
  const img = el('img', { alt: '', className: tones.get(url) || '' });
  img.addEventListener('load', () => {
    const tone = toneOf(img);
    tones.set(url, tone);
    img.className = tone;
  });
  img.src = favicon(url, size);
  return img;
}

let snackTimer;
export function snackbar(message, actionLabel, action) {
  const bar = $('snackbar');
  const button = bar.querySelector('button');
  bar.querySelector('span').textContent = message;
  button.hidden = !action;
  button.textContent = actionLabel || '';
  button.onclick = () => { bar.hidden = true; attempt(action); };
  bar.hidden = false;
  clearTimeout(snackTimer);
  snackTimer = setTimeout(() => { bar.hidden = true; }, 7000);
}

export async function attempt(action) {
  try { await action(); } catch (error) {
    console.error(error);
    snackbar(error.message || 'Something went wrong.');
  }
}

// A row of color choices followed by a custom color picker.
export function swatches(box, colors, current, choose, noneLabel) {
  const listed = Object.values(colors).includes(current);
  const nodes = Object.entries(colors).map(([name, color]) => {
    const button = el('button', { type: 'button', className: 'swatch', title: name, 'aria-label': name, 'aria-pressed': String(color === current), style: `--color:${color}` }, icon('check'));
    button.addEventListener('click', () => choose(color));
    return button;
  });
  if (noneLabel) {
    const none = el('button', { type: 'button', className: 'swatch none', title: noneLabel, 'aria-label': noneLabel, 'aria-pressed': String(!current) }, icon('check'));
    none.addEventListener('click', () => choose(''));
    nodes.unshift(none);
  }
  const custom = el('input', { type: 'color', value: current || '#0b7a75', 'aria-label': 'Custom color' });
  custom.addEventListener('change', () => choose(custom.value));
  nodes.push(el('label', { className: `swatch custom${current && !listed ? ' on' : ''}`, title: 'Custom color', style: `--color:${current || '#0b7a75'}` }, icon('add'), custom));
  box.replaceChildren(...nodes);
}
