const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { webUrl } = require('./navigation');
const tabState = require('./tab-state');
const browserSearch=require('./search');
const browserTools=require('./browsing-tools');
const themeMode=require('./website-dark');

const FILE = path.join(app.getPath('userData'), 'store.json');

// Данные, изолированные для каждого профиля (своя сессия/куки идут через отдельную
// partition в main.js, а история/закладки/загрузки/настройки — вот здесь).
function defaultProfileData() {
  return {
    settings: {
      adblockEnabled: true,
      adblockAllowlist: [],
      adblockAutoUpdate: false,
      websiteDarkMode: false,
      websiteDarkExceptions: [],
      websiteThemeMode:'default',
      websiteThemeOverrides:[],
      startupMode: 'home',   // 'home' | 'restore' | 'custom'
      customUrl: '',
      theme: 'mono',
      appearanceStyle: 'glass',
      classicPalette: 'auto', // auto | light | dark | theme; never replaces the saved palette
      classicNewtab: true,   // temporary default-like new tab only while Classic is active
      customTheme: {bg0:'#0b0d14',bg1:'#151925',text:'#f2f4ff',muted:'#9da4b9',accent:'#83a6ff',accent2:'#bda3ff'},
      snowfall: false,
      garland: false,
      fontWeight: 'bold',      // 'bold' | 'normal'
      searchEngine: 'google',  // 'google' | 'duckduckgo' | 'bing' | 'custom'
      customSearchUrl: '',
      addressSuggestions:true,     // шаблон с %s, используется когда searchEngine === 'custom'
      uiScale: 1,              // масштаб всего браузера, 0.7–1.5
      language: 'ru',          // язык интерфейса: 'ru' | 'en' | 'es'

      // Кастомизация стартовой страницы
      quickLinks: [
        { name: 'YouTube', url: 'https://youtube.com' },
        { name: 'GitHub', url: 'https://github.com' },
        { name: 'Wikipedia', url: 'https://wikipedia.org' },
        { name: 'ChatGPT', url: 'https://chatgpt.com' },
        { name: 'Reddit', url: 'https://reddit.com' }
      ],
      userName: '',            // имя для приветствия на новой вкладке ('' = без имени)
      showClock: true,         // часы на новой вкладке
      clock24h: true,          // формат часов 24ч / 12ч
      showGreeting: true,      // приветствие по времени суток
      showQuickLinks: true,    // блок быстрых ссылок
      newtabLayout: 'centered', // centered | compact | left
      quickLinkStyle: 'pills',  // pills | tiles

      // Общая кастомизация интерфейса
      reduceMotion: false,
      animatedBg: true,        // живой фон вкл/выкл (пауза анимаций)
      bgStyle: 'aurora',       // стиль фона: aurora|mesh|grid|particles|waves|solid
      cornerRadius: 12         // радиус скруглений, px (4–20)
    },
    history: [],   // { url, title, ts }
    siteZooms:[],
    downloads: [], // { id, filename, path, url, receivedBytes, totalBytes, state, ts }
    bookmarks: [], // { id, url, title, ts }
    recentlyClosed: [],
    lastSession: { tabs: [], meta: [], activeIndex: 0 }
  };
}

// Палитра аватарок профилей (индекс = порядок создания).
const PROFILE_COLORS = ['#a78bfa', '#38bdf8', '#4ade80', '#fb923c', '#f472b6', '#f4f625', '#ef4444', '#22d3ee'];

function mergeProfileData(raw) {
  const d = defaultProfileData();
  if (!raw || typeof raw !== 'object') return d;
  return {
    settings: themeMode.migrate({ ...d.settings, ...(raw.settings || {}), ...browserSearch.normalize(raw.settings) },raw.settings||{}),
    history: Array.isArray(raw.history) ? raw.history : [],
    siteZooms:browserTools.normalizeZooms(raw.siteZooms),
    downloads: Array.isArray(raw.downloads) ? raw.downloads.map(d=>d&&['progressing','paused'].includes(d.state)?{...d,state:'interrupted'}:d).filter(Boolean) : [],
    bookmarks: Array.isArray(raw.bookmarks) ? raw.bookmarks : [],
    recentlyClosed: tabState.recentList(raw.recentlyClosed),
    lastSession: tabState.normalizedSession(raw.lastSession?.tabs, raw.lastSession?.meta, raw.lastSession?.activeIndex)
  };
}

function freshRoot() {
  const id = 'default';
  return {
    activeProfileId: id,
    profiles: [{ id, name: 'Личный', color: PROFILE_COLORS[0], avatar: '' }],
    profileData: { [id]: defaultProfileData() }
  };
}

function load() {
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(FILE, 'utf-8'));
  } catch (err) {
    if (err.code !== 'ENOENT') {
      try { fs.copyFileSync(FILE, FILE + '.corrupt-' + Date.now()); } catch {}
      console.error('Could not parse store; original retained as backup:', err.message);
    }
    return freshRoot();
  }

  // Миграция старого «плоского» формата (одни настройки/история на весь браузер)
  // в мультипрофильный: заворачиваем всё в профиль 'default'.
  if (!parsed.profiles || !parsed.profileData) {
    const root = freshRoot();
    root.profileData.default = mergeProfileData(parsed);
    return root;
  }

  const profiles = Array.isArray(parsed.profiles) && parsed.profiles.length
    ? parsed.profiles.map((p, i) => ({
        id: /^[a-zA-Z0-9_-]{1,80}$/.test(String(p.id || '')) && !['__proto__','constructor','prototype'].includes(String(p.id)) ? String(p.id) : 'p' + i,
        name: p.name || 'Профиль',
        color: p.color || PROFILE_COLORS[i % PROFILE_COLORS.length],
        avatar: typeof p.avatar === 'string' ? p.avatar : ''
      }))
    : freshRoot().profiles;

  const profileData = Object.create(null);
  for (const p of profiles) {
    profileData[p.id] = mergeProfileData(parsed.profileData[p.id]);
  }

  let activeProfileId = parsed.activeProfileId;
  if (!profiles.some(p => p.id === activeProfileId)) activeProfileId = profiles[0].id;

  return { activeProfileId, profiles, profileData };
}

const root = load();
let saveTimer = null;

function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true, mode: 0o700 });
    fs.writeFileSync(FILE+'.tmp', JSON.stringify(root), {encoding:'utf-8',mode:0o600});
    fs.renameSync(FILE+'.tmp', FILE);
  } catch (err) {
    console.error('store save failed:', err);
  }
}

function saveDebounced() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
}

const MAX_HISTORY = 5000;

// `data` — представление данных АКТИВНОГО профиля. main.js обращается к
// store.data.settings / .history / .bookmarks как раньше; при переключении
// профиля меняется только то, на какой под-объект указывает геттер.
const store = {
  get data() { return root.profileData[root.activeProfileId]; },
  dataFor(profileId) { return Object.prototype.hasOwnProperty.call(root.profileData,profileId) ? root.profileData[profileId] : null; },
  get profiles() { return root.profiles; },
  get activeProfileId() { return root.activeProfileId; },
  save: saveNow,
  saveDebounced,

  addHistory(url, title, profileId = root.activeProfileId) {
    if (!webUrl(url)) return;
    const d = this.dataFor(profileId);
    if (!d) return;
    const previous = d.history[d.history.length-1];
    if (previous && previous.url === url && Date.now() - previous.ts < 4000) { previous.title = title || previous.title; previous.ts = Date.now(); saveDebounced(); return; }
    d.history.push({ url, title: title || url, ts: Date.now() });
    if (d.history.length > MAX_HISTORY) d.history.splice(0, d.history.length - MAX_HISTORY);
    saveDebounced();
  },

  // --- Управление профилями ---
  listProfiles() {
    return { activeProfileId: root.activeProfileId, profiles: root.profiles };
  },

  createProfile(name) {
    const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const color = PROFILE_COLORS[root.profiles.length % PROFILE_COLORS.length];
    root.profiles.push({ id, name: (typeof name === 'string' ? name.slice(0,40) : 'Профиль').trim() || 'Профиль', color, avatar: '' });
    root.profileData[id] = defaultProfileData();
    saveNow();
    return id;
  },

  renameProfile(id, name) {
    const p = root.profiles.find(x => x.id === id);
    if (p) { p.name = (typeof name === 'string' ? name.slice(0,40) : '').trim() || p.name; saveNow(); }
    return this.listProfiles();
  },

  // avatar — dataURL (или '' для сброса к инициалу). Ограничение размера — на стороне main.
  setProfileAvatar(id, avatar) {
    const p = root.profiles.find(x => x.id === id);
    if (p) { p.avatar = typeof avatar === 'string' ? avatar : ''; saveNow(); }
    return this.listProfiles();
  },

  deleteProfile(id) {
    if (root.profiles.length <= 1) return false; // нельзя удалить последний профиль
    const idx = root.profiles.findIndex(x => x.id === id);
    if (idx === -1) return false;
    root.profiles.splice(idx, 1);
    delete root.profileData[id];
    if (root.activeProfileId === id) root.activeProfileId = root.profiles[0].id;
    saveNow();
    return true;
  },

  setActiveProfile(id) {
    if (!root.profiles.some(p => p.id === id)) return false;
    root.activeProfileId = id;
    saveNow();
    return true;
  }
};

module.exports = store;
