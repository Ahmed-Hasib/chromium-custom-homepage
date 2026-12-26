// "My websites": the tiles, suggestions and the add/edit dialog.
import { settings, save } from './store.js';
import { hostOf, nameOf, guessGroup, parseAddress, suggestions, findOpenTab, hasFavicon } from './data.js';
import { ACCENTS, shrinkImage } from './look.js';
import { $, el, icon, iconButton, siteImage, attempt, snackbar, swatches } from './ui.js';

const dialog = $('siteDialog');
const form = $('siteForm');
let editing = false;
let draft; // the site being added or edited
let dragId;
let refresh;
let openSite;

export const isDragging = () => Boolean(dragId);
export const hasSite = (url) => settings.sites.some((s) => hostOf(s.url) === hostOf(url));

export function setupSites(options) {
  ({ refresh, openSite } = options);
}

async function saveSites(sites) {
  await save({ sites });
  await refresh();
}

export async function addSite(url) {
  const { origin } = new URL(url);
  const site = { id: crypto.randomUUID(), name: nameOf(url), url: `${origin}/`, icon: 'site', color: '', group: guessGroup(url) };
  await saveSites([...settings.sites, site]);
  snackbar(`${site.name} added to My websites`, 'Undo', () => saveSites(settings.sites.filter((s) => s.id !== site.id)));
}

async function removeSite(site) {
  const index = settings.sites.findIndex((s) => s.id === site.id);
  await saveSites(settings.sites.filter((s) => s.id !== site.id));
  snackbar(`${site.name} removed`, 'Undo', () => saveSites(settings.sites.toSpliced(index, 0, site)));
}

// The group a site is shown in. '' is the "Other" section.
const groupOf = (site) => (settings.groups.some((g) => g.id === site.group) ? site.group : '');
const sitesIn = (id) => settings.sites.filter((s) => groupOf(s) === id);

// Swaps a site with its neighbor in the same group.
function moved(id, step) {
  const siblings = sitesIn(groupOf(settings.sites.find((s) => s.id === id)));
  const site = siblings.find((s) => s.id === id);
  const other = siblings[siblings.indexOf(site) + step];
  if (!other) return settings.sites;
  return settings.sites.map((s) => (s === site ? other : s === other ? site : s));
}

// ---------- groups ----------

// First start with groups: create three and sort well-known websites into them.
export async function prepareGroups() {
  if (settings.groups) return;
  await save({
    groups: [{ id: 'social', name: 'Social media' }, { id: 'work', name: 'Work' }, { id: 'documents', name: 'Documents' }],
    sites: settings.sites.map((s) => ({ ...s, group: guessGroup(s.url) })),
  });
}

async function saveGroups(groups, sites = settings.sites) {
  await save({ groups, sites });
  await refresh();
}

// While a name is being typed, the groups must not be redrawn.
export const isRenaming = () => Boolean(document.activeElement?.matches('.groupName'));

function nameInput(group) {
  const input = el('input', { type: 'text', className: 'groupName', defaultValue: group.name, maxLength: 40, 'aria-label': 'Group name', autocomplete: 'off', data: { key: `n${group.id}` } });
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') input.blur(); });
  input.addEventListener('change', () => attempt(async () => {
    const name = input.value.trim();
    if (!name) { input.value = settings.groups.find((g) => g.id === group.id).name; return; }
    await save({ groups: settings.groups.map((g) => (g.id === group.id ? { ...g, name } : g)) });
  }));
  return input;
}

async function deleteGroup(group) {
  const { groups, sites } = settings;
  const { name } = groups.find((g) => g.id === group.id);
  await saveGroups(groups.filter((g) => g.id !== group.id), sites.map((s) => (s.group === group.id ? { ...s, group: '' } : s)));
  snackbar(`${name} deleted. Its websites are in Other.`, 'Undo', () => saveGroups(groups, sites));
}

function groupHead(group, index) {
  const head = el('div', { className: 'groupHead' });
  if (editing && group.id) {
    const move = (name, label, step) => {
      const button = iconButton(name, `Move ${group.name} ${label}`, () => {
        const groups = [...settings.groups];
        [groups[index], groups[index + step]] = [groups[index + step], groups[index]];
        return saveGroups(groups);
      });
      button.disabled = !settings.groups[index + step];
      return button;
    };
    head.append(nameInput(group), move('arrow_back', 'earlier', -1), move('arrow_forward', 'later', 1),
      iconButton('delete', `Delete group ${group.name}`, () => deleteGroup(group)));
  } else head.append(el('h2', { textContent: group.name }));
  head.append(iconButton('add', `Add a site to ${group.name}`, () => showDialog(undefined, group.id)));
  return head;
}

export async function drawGroups(tabs, isPopup) {
  const draw = async (group, index) => {
    const sites = sitesIn(group.id);
    if (isPopup && !editing && !sites.length && settings.sites.length) return null;
    const tiles = el('div', { className: 'tiles' }, ...await Promise.all(sites.map((s) => drawTile(s, tabs))));
    if (!settings.groups.length) tiles.append(addTile());
    return el('section', { className: 'group', 'aria-label': group.name, data: { group: group.id } },
      settings.groups.length && groupHead(group, index), tiles,
      settings.groups.length && el('p', { className: 'groupEmpty', textContent: 'Drag websites here, or use + to add one.' }));
  };
  const other = { id: '', name: 'Other' };
  const groups = [...settings.groups];
  if (!groups.length || editing || sitesIn('').length) groups.push(other);
  return (await Promise.all(groups.map(draw))).filter(Boolean);
}

// Places the groups in rows, in order, and widens the tiles until every row is full.
export function arrangeGroups() {
  const box = $('groups');
  const groups = [...box.children];
  const width = box.clientWidth;
  if (!settings.groups?.length || !groups.length || !width) return; // also runs before settings load
  const style = getComputedStyle(groups[0].querySelector('.tiles'));
  const min = parseFloat(style.getPropertyValue('--tile-min'));
  const gap = parseFloat(style.columnGap) || 0;
  const groupGap = parseFloat(getComputedStyle(box).columnGap) || 0;
  const most = Math.max(1, Math.floor((width + gap) / (min + gap)));
  // The name box and buttons shown while editing need more room than one tile.
  const least = Math.min(most, editing ? Math.ceil(330 / (min + gap)) : 1);

  const sizes = groups.map((group) => {
    const count = group.querySelectorAll('.tile').length;
    const lines = Math.ceil(count / most) || 1;
    const columns = Math.ceil(count / lines) || Math.min(2, most);
    return { columns, span: Math.max(least, columns) };
  });
  const tileWidth = (from, to) => {
    const spans = sizes.slice(from, to).reduce((sum, s) => sum + s.span, 0);
    const count = to - from;
    return (width - (count - 1) * groupGap - (spans - count) * gap) / spans;
  };

  // best[i]: the fewest, most even rows for the first i groups.
  const best = [{ rows: 0, cost: 0 }];
  for (let to = 1; to <= groups.length; to += 1) {
    for (let from = to - 1; from >= 0; from -= 1) {
      const tile = tileWidth(from, to);
      if (tile < min && to - from > 1) break;
      const rows = best[from].rows + 1;
      const cost = best[from].cost + tile ** 2;
      if (!best[to] || rows < best[to].rows || (rows === best[to].rows && cost < best[to].cost)) best[to] = { rows, cost, from };
    }
  }
  for (let to = groups.length; to > 0; to = best[to].from) {
    const { from } = best[to];
    const tile = tileWidth(from, to);
    for (let i = from; i < to; i += 1) {
      const { span, columns } = sizes[i];
      groups[i].style.width = `${Math.floor((span * tile + (span - 1) * gap) * 100) / 100}px`;
      groups[i].querySelector('.tiles').style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
    }
  }
}

let lastWidth;
new ResizeObserver(([{ contentRect }]) => {
  if (contentRect.width === lastWidth) return;
  lastWidth = contentRect.width;
  arrangeGroups();
}).observe($('groups'));

$('addGroup').addEventListener('click', () => attempt(async () => {
  const group = { id: crypto.randomUUID(), name: 'New group' };
  editing = true;
  await saveGroups([...settings.groups, group]);
  const input = $('groups').querySelector(`[data-group="${group.id}"] .groupName`);
  input?.focus();
  input?.select();
}));

// ---------- tiles ----------

export async function siteIcon(site) {
  const box = el('span', { className: 'siteIcon', style: site.color ? `--tile:${site.color}` : undefined });
  if (site.color) box.classList.add('colored');
  if (site.icon === 'image' && site.image) {
    box.append(el('img', { src: site.image, alt: '', className: 'cover', draggable: false }));
  } else if (site.icon !== 'letter' && await hasFavicon(site.url)) {
    box.append(siteImage(site.url, 64));
  } else {
    box.classList.add('letter');
    box.append([...site.name.trim()][0]?.toUpperCase() || '?');
  }
  return box;
}

async function drawTile(site, tabs) {
  const tab = findOpenTab(site, tabs);
  const link = el('a', { className: 'tile', href: site.url, title: editing ? `Edit ${site.name}` : `${site.name}\n${site.url}`, draggable: true, data: { key: site.id } },
    await siteIcon(site),
    el('span', { className: 'tileName', textContent: site.name }),
    el('span', { className: 'openMark', textContent: tab ? 'Open' : '' }));
  if (editing) link.append(el('span', { className: 'editMark' }, icon('edit')));

  link.addEventListener('click', (event) => {
    if (editing) { event.preventDefault(); showDialog(site); return; }
    if (event.ctrlKey || event.metaKey || event.shiftKey) return; // let Chrome open it its usual way
    event.preventDefault();
    attempt(() => openSite(site, tab));
  });
  link.addEventListener('dragstart', (event) => {
    dragId = site.id;
    event.dataTransfer.effectAllowed = 'move';
    link.classList.add('dragging');
  });
  link.addEventListener('dragover', (event) => {
    if (!dragId) return;
    event.preventDefault();
    const dragged = $('groups').querySelector('.dragging');
    if (!dragged || dragged === link) return;
    const sameGroup = dragged.parentNode === link.parentNode;
    const after = sameGroup && dragged.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING;
    link[after ? 'after' : 'before'](dragged);
  });
  link.addEventListener('dragend', (event) => attempt(async () => {
    dragId = undefined;
    delete $('groups').dataset.drawn; // the tiles were moved by hand, so always redraw
    if (event.dataTransfer.dropEffect === 'none') { await refresh(); return; } // canceled
    const byId = new Map(settings.sites.map((s) => [s.id, s]));
    const sites = [...$('groups').querySelectorAll('a.tile')].map((a) => (
      { ...byId.get(a.dataset.key), group: a.closest('.group').dataset.group }));
    if (sites.length === settings.sites.length) await saveSites(sites);
    else await refresh();
  }));
  return link;
}

function addTile() {
  const add = el('button', { type: 'button', className: 'tile add', data: { key: 'add' } },
    el('span', { className: 'siteIcon' }, icon('add')), el('span', { className: 'tileName', textContent: 'Add site' }), el('span', { className: 'openMark' }));
  add.addEventListener('click', () => showDialog());
  return add;
}

export function drawEditButton() {
  const button = $('editSites');
  if (!settings.sites.length && !settings.groups.length) editing = false;
  button.hidden = !settings.sites.length && !settings.groups.length;
  button.setAttribute('aria-pressed', String(editing));
  button.replaceChildren(icon(editing ? 'check' : 'edit'), el('span', { textContent: editing ? 'Done' : 'Edit' }));
}

$('editSites').addEventListener('click', () => attempt(async () => { editing = !editing; await refresh(); }));

// Dropping on a group's empty space puts the tile at its end.
$('groups').addEventListener('dragover', (event) => {
  if (!dragId) return;
  event.preventDefault();
  const tiles = event.target.closest('.group')?.querySelector('.tiles');
  const dragged = $('groups').querySelector('.dragging');
  if (tiles && dragged && dragged.parentNode !== tiles) tiles.append(dragged);
});
$('groups').addEventListener('drop', (event) => event.preventDefault());

export async function drawSuggestions() {
  const found = settings.suggest ? await suggestions() : [];
  return found.map((site) => {
    const name = nameOf(site.url);
    const add = el('button', { type: 'button', className: 'chipAdd', title: `Add ${site.host}`, data: { key: `s${site.host}` } },
      siteImage(site.url), el('span', { textContent: name }), icon('add'));
    add.addEventListener('click', () => attempt(() => addSite(site.url)));
    const label = `Don't suggest ${site.host}`;
    const dismiss = el('button', { type: 'button', className: 'chipDismiss', title: label, 'aria-label': label }, icon('close'));
    dismiss.addEventListener('click', () => attempt(async () => {
      await save({ dismissed: [...settings.dismissed, site.host] });
      await refresh();
    }));
    return el('span', { className: 'chip' }, add, dismiss);
  });
}

// ---------- dialog ----------

function drawColors() {
  swatches($('siteColors'), ACCENTS, draft.color, (color) => { draft.color = color; drawColors(); }, 'No color');
}

function drawMove() {
  const saved = settings.sites.find((s) => s.id === draft.id);
  const siblings = saved ? sitesIn(groupOf(saved)) : [];
  const index = siblings.indexOf(saved);
  $('siteMove').hidden = siblings.length < 2;
  form.querySelector('[data-move="-1"]').disabled = index <= 0;
  form.querySelector('[data-move="1"]').disabled = index >= siblings.length - 1;
}

function showDialog(site, group = '') {
  draft = site ? { ...site } : { name: '', url: '', icon: 'site', color: '', group };
  form.reset();
  $('siteDialogTitle').textContent = site ? 'Edit website' : 'Add website';
  $('siteError').textContent = '';
  form.elements.url.value = draft.url;
  form.elements.name.value = draft.name;
  form.elements.group.replaceChildren(...[...settings.groups, { id: '', name: 'Other' }].map((g) => el('option', { value: g.id, textContent: g.name })));
  form.elements.group.value = groupOf(draft);
  $('siteGroup').hidden = !settings.groups.length;
  form.elements.icon.value = draft.icon;
  form.elements.iconFile.hidden = draft.icon !== 'image';
  $('siteRemove').hidden = !site;
  drawColors();
  drawMove();
  dialog.showModal();
}

form.elements.url.addEventListener('input', () => {
  $('siteError').textContent = '';
  const url = parseAddress(form.elements.url.value);
  form.elements.name.placeholder = url ? nameOf(url) : '';
});

form.addEventListener('change', ({ target }) => {
  if (target.name === 'icon') form.elements.iconFile.hidden = target.value !== 'image';
  if (target.name === 'iconFile' && target.files[0]) {
    attemptInDialog(async () => { draft.image = (await shrinkImage(target.files[0], 160, 'image/png')).url; });
  }
});

async function attemptInDialog(action) {
  try { await action(); } catch (error) { $('siteError').textContent = error.message; }
}

for (const button of form.querySelectorAll('[data-move]')) {
  button.addEventListener('click', () => attemptInDialog(async () => {
    await saveSites(moved(draft.id, Number(button.dataset.move)));
    drawMove();
  }));
}

$('siteCancel').addEventListener('click', () => dialog.close());
$('siteRemove').addEventListener('click', () => {
  dialog.close();
  attempt(() => removeSite(settings.sites.find((s) => s.id === draft.id)));
});
dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });

form.addEventListener('submit', (event) => {
  event.preventDefault();
  attemptInDialog(async () => {
    const url = parseAddress(form.elements.url.value);
    if (!url) {
      form.elements.url.focus();
      throw new Error('Enter a web address, such as example.com.');
    }
    const choice = form.elements.icon.value;
    if (choice === 'image' && !draft.image) throw new Error('Choose an image for the icon, or pick Website or Letter.');
    const site = { ...draft, url, name: form.elements.name.value.trim() || nameOf(url), icon: choice, group: form.elements.group.value };
    if (choice !== 'image') delete site.image;
    if (site.id) await saveSites(settings.sites.map((s) => (s.id === site.id ? site : s)));
    else await saveSites([...settings.sites, { ...site, id: crypto.randomUUID() }]);
    dialog.close();
  });
});
