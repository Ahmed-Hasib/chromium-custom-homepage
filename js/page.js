// Starts the page. The same page is the new tab page and, with ?popup, the toolbar popup.
import { settings, loadSettings, save, onSettingsChanged, VIEWS } from './store.js';
import { hostOf, typedAddress, openTabs, closedTabs, visited, forgetFavicons } from './data.js';
import { applyLook, applyWallpaper, isDark } from './look.js';
import { $, el, icon, iconButton, siteImage, fillIcons, attempt } from './ui.js';
import { setupSites, prepareGroups, drawGroups, arrangeGroups, isRenaming, drawSuggestions, drawEditButton, siteIcon, addSite, hasSite, isDragging } from './sites.js';
import { setupPanel, drawPanel, togglePanel } from './customize.js';

const isPopup = new URLSearchParams(location.search).has('popup');
const load = { open: openTabs, closed: closedTabs, history: visited };
let run = 0;
let timer;

// ---------- opening things ----------

async function openUrl(url) {
  if (isPopup || settings.newTab) await chrome.tabs.create({ url });
  else await chrome.tabs.update({ url });
  if (isPopup) window.close();
}

async function switchTo(tab) {
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
  if (isPopup) { window.close(); return; }
  // Like Chrome's own "Switch to tab", don't leave an unused new tab behind.
  const self = await chrome.tabs.getCurrent();
  if (self && history.length <= 1) await chrome.tabs.remove(self.id);
}

function openItem(item) {
  if (item.kind === 'open') return switchTo(item);
  if (item.kind === 'closed') return chrome.sessions.restore(item.sessionId);
  return openUrl(item.url);
}

const openSite = (site, tab) => (tab ? switchTo(tab) : openUrl(site.url));

// ---------- recent activity ----------

function ago(ms) {
  if (!ms) return '';
  const minutes = Math.floor((Date.now() - ms) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} hr ago`;
  const days = Math.floor(minutes / 1440);
  return days === 1 ? 'Yesterday' : `${days} days ago`;
}

function drawItem(item) {
  const host = hostOf(item.url);
  const title = item.title || host || item.url;
  const main = el('button', { type: 'button', className: 'itemMain', title: `${title}\n${item.url}`, data: { key: item.key } },
    siteImage(item.url),
    el('span', { className: 'itemText' },
      el('span', { className: 'itemTitle', textContent: title }),
      el('span', { className: 'itemHost', textContent: host })),
    el('span', { className: 'itemTime', textContent: ago(item.time) }));
  main.addEventListener('click', () => attempt(() => openItem(item)));

  const actions = el('span', { className: 'itemActions' });
  if (/^https?:/.test(item.url) && !item.isWindow && !hasSite(item.url)) {
    actions.append(iconButton('bookmark_add', 'Add to My websites', () => addSite(item.url)));
  }
  if (item.kind === 'open') actions.append(iconButton('close', 'Close tab', () => chrome.tabs.remove(item.id)));
  if (item.kind === 'closed') actions.append(iconButton('restore_page', item.isWindow ? 'Restore window' : 'Restore tab', () => openItem(item)));
  if (item.kind === 'history') {
    actions.append(iconButton('delete', 'Delete this page from history', async () => {
      await chrome.history.deleteUrl({ url: item.url });
      await refresh();
    }));
  }
  return el('li', {}, main, actions);
}

const EMPTY = {
  open: 'No other tabs are open.',
  closed: 'Tabs you close will show up here.',
  history: 'Websites you visit will show up here.',
};

function drawViews(views, lists) {
  return views.map((key) => {
    const button = el('button', { type: 'button', 'aria-pressed': String(key === settings.view), data: { key: `v${key}` } },
      el('span', { textContent: VIEWS[key] }), key !== 'history' && el('small', { textContent: lists[key].length }));
    button.addEventListener('click', () => attempt(async () => { await save({ view: key }); await refresh(); }));
    return button;
  });
}

// ---------- search ----------

async function drawResults(query) {
  const sites = settings.sites.filter((s) => `${s.name} ${s.url}`.toLowerCase().includes(query));
  const lists = await Promise.all(Object.keys(VIEWS).map((key) => load[key](query)));
  const text = $('search').value.trim();
  const address = typedAddress(text);
  const row = (key, iconName, label, action) => {
    const button = el('button', { type: 'button', className: 'itemMain web', data: { key } }, icon(iconName),
      el('span', { className: 'itemText' }, el('span', { className: 'itemTitle', textContent: label })));
    button.addEventListener('click', () => attempt(action));
    return button;
  };
  // Enter uses the first row.
  const nodes = [row('web', 'search', `Search the web for “${text}”`, searchWeb)];
  if (address) nodes.unshift(row('address', 'travel_explore', `Go to ${text}`, () => openUrl(address)));
  if (sites.length) {
    nodes.push(el('h2', { textContent: 'My websites' }), el('ul', {}, ...await Promise.all(sites.map(async (site) => {
      const main = el('button', { type: 'button', className: 'itemMain', data: { key: `r${site.id}` } }, await siteIcon(site),
        el('span', { className: 'itemText' }, el('span', { className: 'itemTitle', textContent: site.name }), el('span', { className: 'itemHost', textContent: hostOf(site.url) })));
      main.addEventListener('click', () => attempt(() => openUrl(site.url)));
      return el('li', {}, main);
    }))));
  }
  Object.keys(VIEWS).forEach((key, i) => {
    if (lists[i].length) nodes.push(el('h2', { textContent: VIEWS[key] }), el('ul', {}, ...lists[i].slice(0, settings.limit).map(drawItem)));
  });
  return nodes;
}

async function searchWeb() {
  const text = $('search').value.trim();
  await chrome.search.query({ text, disposition: isPopup || settings.newTab ? 'NEW_TAB' : 'CURRENT_TAB' });
  if (isPopup) window.close();
}

// ---------- drawing ----------

// Replaces the contents only when they differ, and keeps keyboard focus in place.
function put(box, nodes) {
  const next = el('div', {}, ...nodes);
  if (box.dataset.drawn === next.innerHTML) {
    // Same look, but the new nodes carry up-to-date click actions.
    if (box.matches(':hover')) return;
  }
  const { key } = (box.contains(document.activeElement) && document.activeElement.dataset) || {};
  box.dataset.drawn = next.innerHTML;
  box.replaceChildren(...next.childNodes);
  if (key) [...box.querySelectorAll('[data-key]')].find((n) => n.dataset.key === key)?.focus({ preventScroll: true });
}

async function refresh() {
  const id = ++run;
  const query = $('search').value.trim().toLowerCase();
  if (query) {
    const results = await drawResults(query);
    if (id !== run) return;
    put($('results'), results);
  } else {
    const views = settings.viewOrder.filter((key) => !settings.viewsOff.includes(key));
    if (views.length && !views.includes(settings.view)) settings.view = views[0];
    const [open, closed, history] = await Promise.all([openTabs(), closedTabs(), visited()]);
    const lists = { open, closed, history };
    const [tiles, chips] = await Promise.all([drawGroups(open, isPopup), drawSuggestions()]);
    if (id !== run || isDragging()) return;

    if (!isRenaming()) put($('groups'), tiles);
    put($('chips'), chips);
    drawEditButton();
    $('sitesIntro').hidden = settings.sites.length > 0;
    $('suggestions').hidden = !chips.length;
    put($('views'), drawViews(views, lists));
    const items = lists[settings.view].slice(0, settings.limit);
    put($('list'), [items.length ? el('ul', {}, ...items.map(drawItem)) : el('p', { className: 'empty', textContent: EMPTY[settings.view] })]);
    $('recents').hidden = !views.length;
  }
  $('results').hidden = !query;
  document.body.classList.toggle('searching', Boolean(query));
  document.body.dataset.tiles = settings.tileSize;
  arrangeGroups();
  $('list').className = settings.layout;
  $('clock').hidden = !settings.clock || isPopup;
  drawThemeButton();
}

function refreshSoon() {
  clearTimeout(timer);
  timer = setTimeout(() => attempt(refresh), 150);
}

function drawThemeButton() {
  const label = isDark() ? 'Switch to light mode' : 'Switch to dark mode';
  $('themeToggle').title = label;
  $('themeToggle').setAttribute('aria-label', label);
  $('themeToggle').replaceChildren(icon(isDark() ? 'light_mode' : 'dark_mode'));
}

function tick() {
  const now = new Date();
  const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const date = now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  $('clock').replaceChildren(el('strong', { textContent: time }), ` ${date}`);
  setTimeout(tick, 60000 - (Date.now() % 60000));
}

// ---------- start ----------

const openFullPage = (hash = '') => attempt(async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL(`page.html${hash}`) });
  window.close();
});

$('search').addEventListener('input', refreshSoon);
$('searchBox').addEventListener('submit', (event) => {
  event.preventDefault();
  const text = $('search').value.trim();
  if (!text) return;
  const address = typedAddress(text);
  attempt(() => (address ? openUrl(address) : searchWeb()));
});
// Up and Down move between the search box and the results.
document.addEventListener('keydown', (event) => {
  if (!['ArrowDown', 'ArrowUp'].includes(event.key) || $('results').hidden) return;
  const stops = [$('search'), ...$('results').querySelectorAll('.itemMain')];
  const index = stops.indexOf(document.activeElement);
  if (index < 0) return;
  event.preventDefault();
  stops[index + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
});
document.addEventListener('keydown', (event) => {
  if (event.key === '/' && !event.target.closest('input, textarea, select, dialog')) {
    event.preventDefault();
    $('search').focus();
  }
});
$('themeToggle').addEventListener('click', () => attempt(async () => {
  await save({ theme: isDark() ? 'light' : 'dark' });
  applyLook();
  await drawPanel();
  drawThemeButton();
}));
$('fullPage').addEventListener('click', () => openFullPage());
$('customize').addEventListener('click', () => (isPopup ? openFullPage('#customize') : attempt(() => togglePanel())));
document.addEventListener('themechange', drawThemeButton);

attempt(async () => {
  document.body.classList.toggle('popup', isPopup);
  $('fullPage').hidden = !isPopup;
  fillIcons();
  setupSites({ refresh, openSite });
  setupPanel({ refresh });
  await loadSettings();
  await prepareGroups();
  applyLook();
  if (!isPopup) await applyWallpaper();
  tick();
  try { await refresh(); } finally { document.body.classList.add('ready'); }
  if (isPopup) $('search').focus();
  if (location.hash === '#customize') await togglePanel(true);

  onSettingsChanged((photoChanged) => attempt(async () => {
    applyLook();
    if (!isPopup) await applyWallpaper(photoChanged);
    await drawPanel();
    refreshSoon();
  }));
  chrome.tabs.onUpdated.addListener((id, info) => { if (info.favIconUrl) forgetFavicons(); });
  for (const event of [
    chrome.tabs.onCreated, chrome.tabs.onUpdated, chrome.tabs.onRemoved, chrome.tabs.onActivated,
    chrome.sessions.onChanged, chrome.history.onVisited, chrome.history.onVisitRemoved,
  ]) event.addListener(refreshSoon);
});
