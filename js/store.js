// Settings: defaults, loading and saving. Everything stays in this browser.

export const VIEWS = { open: 'Open tabs', closed: 'Recently closed', history: 'Recently visited' };

export const DEFAULTS = {
  sites: [],
  groups: null, // filled in on the first start, see prepareGroups
  theme: 'auto',
  wallpaper: 'hills',
  blur: 0,
  dim: 0,
  accent: '#0b7a75',
  match: true,
  photoAccent: '#0b7a75',
  tileSize: 'medium',
  suggest: true,
  newTab: false,
  viewOrder: ['open', 'closed', 'history'],
  viewsOff: [],
  view: 'history',
  layout: 'list',
  limit: 10,
  days: 7,
  groupSites: true,
  clock: true,
  textSize: 15,
  hidden: [],
  dismissed: [],
};

export const settings = structuredClone(DEFAULTS);

export async function loadSettings() {
  Object.assign(settings, await chrome.storage.local.get(Object.keys(DEFAULTS)));
}

export async function save(changes) {
  Object.assign(settings, changes);
  await chrome.storage.local.set(changes);
}

export function resetSettings() {
  const { sites, groups, view, photoAccent, ...rest } = structuredClone(DEFAULTS);
  return save(rest);
}

// Calls back when another page of this extension changes a setting.
export function onSettingsChanged(callback) {
  chrome.storage.local.onChanged.addListener((changes) => {
    let changed = 'photo' in changes;
    for (const [key, { newValue }] of Object.entries(changes)) {
      if (!(key in DEFAULTS)) continue;
      const value = newValue ?? structuredClone(DEFAULTS[key]);
      if (JSON.stringify(settings[key]) === JSON.stringify(value)) continue;
      settings[key] = value;
      changed = true;
    }
    if (changed) callback('photo' in changes);
  });
}

// The wallpaper photo is kept apart from the settings because it is large.
export const loadPhoto = async () => (await chrome.storage.local.get('photo')).photo;
export const savePhoto = (photo) => chrome.storage.local.set({ photo });
