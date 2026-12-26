// Reads tabs, closed tabs and history from Chrome.
import { settings } from './store.js';

const DAY = 86400000;
const NAMES = {
  'mail.google.com': 'Gmail', 'docs.google.com': 'Google Docs', 'drive.google.com': 'Google Drive',
  'calendar.google.com': 'Google Calendar', 'photos.google.com': 'Google Photos', 'keep.google.com': 'Google Keep',
  'gemini.google.com': 'Gemini', 'web.whatsapp.com': 'WhatsApp', 'x.com': 'X',
  'youtube.com': 'YouTube', 'github.com': 'GitHub', 'linkedin.com': 'LinkedIn', 'chatgpt.com': 'ChatGPT',
  'bbc.co.uk': 'BBC', 'bbc.com': 'BBC', 'ebay.co.uk': 'eBay', 'ebay.com': 'eBay', 'tiktok.com': 'TikTok',
};

export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

export function nameOf(url) {
  const host = hostOf(url);
  if (NAMES[host]) return NAMES[host];
  if (/^[\d.]+$/.test(host) || host.startsWith('[')) return host;
  const parts = host.split('.');
  const twoPartEnding = parts.length > 2 && parts.at(-1).length === 2 && /^(co|com|org|net|ac|gov|edu)$/.test(parts.at(-2));
  const name = parts.slice(0, twoPartEnding ? -2 : -1).at(-1) || host;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

const KNOWN = {
  social: ['facebook.com', 'web.whatsapp.com', 'linkedin.com', 'instagram.com', 'x.com', 'tiktok.com', 'reddit.com', 'messenger.com', 'web.telegram.org', 'pinterest.com', 'threads.net'],
  work: ['github.com', 'gitlab.com', 'mail.google.com', 'calendar.google.com', 'outlook.com', 'slack.com', 'trello.com'],
  documents: ['docs.google.com', 'drive.google.com', 'keep.google.com', 'notion.so', 'dropbox.com', 'office.com'],
};
// The id of the starter group a well-known website belongs in, or ''.
export function guessGroup(url) {
  const host = hostOf(url);
  return Object.keys(KNOWN).find((id) => KNOWN[id].includes(host)) || '';
}

// Turns typed text into a web address, or returns '' if it is not one.
export function parseAddress(text) {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return '';
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    const valid = /^https?:$/.test(url.protocol) && (url.hostname.includes('.') || url.hostname === 'localhost');
    return valid ? url.href : '';
  } catch { return ''; }
}

// Like parseAddress, but for the search box: "bbc.co.uk" is an address, "node.js" and "3.5" are searches.
export function typedAddress(text) {
  const trimmed = text.trim();
  const url = parseAddress(trimmed);
  if (!url || /^https?:\/\//i.test(trimmed)) return url;
  const host = trimmed.split(/[/?#:]/)[0];
  const isAddress = host === 'localhost' || /^\d+(\.\d+){3}$/.test(host)
    || (/^[^@]+\.[a-z]{2,}$/i.test(host) && !/\.(js|ts|jsx|tsx|json|css|html?|php|txt|pdf|exe|docx?|xlsx?|png|jpe?g)$/i.test(host));
  return isAddress ? url : '';
}

function isHidden(url) {
  const host = hostOf(url);
  return settings.hidden.some((h) => host === h || host.endsWith(`.${h}`));
}

const isNewTab = (url) => url.startsWith(chrome.runtime.getURL('')) || url.startsWith('chrome://newtab');
const matches = (item, query) => !query || `${item.title} ${item.url}`.toLowerCase().includes(query);

export async function openTabs(query = '') {
  const tabs = await chrome.tabs.query({});
  return tabs
    .map((t) => ({ kind: 'open', key: `t${t.id}`, id: t.id, windowId: t.windowId, title: t.title, url: t.url || t.pendingUrl || '', time: t.lastAccessed }))
    .filter((t) => t.url && !isNewTab(t.url) && !isHidden(t.url) && matches(t, query))
    .sort((a, b) => (b.time || 0) - (a.time || 0));
}

export async function closedTabs(query = '') {
  const items = [];
  for (const { tab, window: win, lastModified } of await chrome.sessions.getRecentlyClosed()) {
    const tabs = (tab ? [tab] : win.tabs || []).filter((t) => t.url && !isNewTab(t.url) && !isHidden(t.url));
    if (!tabs.length) continue;
    const { sessionId } = tab || win;
    const names = tabs.map((t) => t.title || hostOf(t.url)).join(', ');
    items.push({
      kind: 'closed', key: `c${sessionId}`, sessionId, url: tabs[0].url, time: lastModified * 1000,
      title: tab ? tabs[0].title : `Window with ${tabs.length} ${tabs.length === 1 ? 'tab' : 'tabs'}: ${names}`,
      isWindow: !tab,
    });
  }
  return items.filter((i) => matches(i, query));
}

export async function visited(query = '') {
  const pages = await chrome.history.search({ text: query, startTime: Date.now() - settings.days * DAY, maxResults: 5000 });
  const seen = new Set();
  return pages
    .sort((a, b) => b.lastVisitTime - a.lastVisitTime)
    .filter(({ url }) => {
      if (isNewTab(url) || isHidden(url)) return false;
      if (query || !settings.groupSites) return true; // a search shows every matching page
      const host = hostOf(url) || url;
      return !seen.has(host) && seen.add(host);
    })
    .map((p) => ({ kind: 'history', key: `h${p.id}`, title: p.title, url: p.url, time: p.lastVisitTime }));
}

let frequent;
// Websites visited most in the last 90 days that are not tiles already.
export async function suggestions() {
  frequent ??= chrome.history.search({ text: '', startTime: Date.now() - 90 * DAY, maxResults: 10000 }).then((pages) => {
    const totals = new Map();
    for (const { url, visitCount } of pages) {
      if (!/^https?:/.test(url)) continue;
      const host = hostOf(url);
      const site = totals.get(host) || { host, url: `${new URL(url).origin}/`, visits: 0 };
      site.visits += visitCount;
      totals.set(host, site);
    }
    return [...totals.values()].filter((s) => s.visits >= 3).sort((a, b) => b.visits - a.visits);
  });
  const taken = new Set([...settings.dismissed, ...settings.sites.map((s) => hostOf(s.url))]);
  return (await frequent).filter((s) => !taken.has(s.host) && !isHidden(s.url)).slice(0, 6);
}

// The open tab that belongs to a tile: same website and, if the tile has a path, inside that path.
export function findOpenTab(site, tabs) {
  const { pathname, search } = new URL(site.url);
  const path = pathname.replace(/\/$/, '');
  return tabs.find((t) => {
    if (hostOf(t.url) !== hostOf(site.url)) return false;
    const other = new URL(t.url);
    const inPath = !path || other.pathname === path || other.pathname.startsWith(`${path}/`);
    return inPath && (!search || other.search === search);
  });
}

export function favicon(url, size = 32) {
  const src = new URL(chrome.runtime.getURL('/_favicon/'));
  src.searchParams.set('pageUrl', url);
  src.searchParams.set('size', size);
  return src.href;
}

const iconChecks = new Map();
const readIcon = async (url) => new Uint8Array(await (await fetch(favicon(url, 64))).arrayBuffer()).join();
let blankIcon;
// Chrome returns a plain globe for sites it has no icon for; tiles show a letter instead.
export function hasFavicon(url) {
  if (!iconChecks.has(url)) {
    blankIcon ??= readIcon('https://no-icon.invalid/');
    iconChecks.set(url, Promise.all([readIcon(url), blankIcon]).then(([a, b]) => a !== b, () => false));
  }
  return iconChecks.get(url);
}
export const forgetFavicons = () => iconChecks.clear();
