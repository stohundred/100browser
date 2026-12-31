// Общий реестр тем для всех страниц (index/newtab/settings/history/downloads/preview).
// Подключается через <script src="themes.js"></script> ПЕРЕД остальными скриптами страницы.
// Работает и в обычном браузере (preview.html), и внутри Electron — не зависит от window.kbrowser.

(function () {
  const THEMES = [
    {
      id: 'mono',
      name: 'Mono',
      vars: {
        '--bg-0': '#050505',
        '--bg-1': '#0d0d0d',
        '--text': '#f2f2f2',
        '--text-muted': '#8f8f93',
        '--accent': '#ffffff',
        '--accent-2': '#ffffff'
      }
    },
    {
      id: 'violet-mint',
      name: 'Violet Mint',
      vars: {
        '--bg-0': '#0a0a12',
        '--bg-1': '#121220',
        '--text': '#f1f0f8',
        '--text-muted': '#94909e',
        '--accent': '#a78bfa',
        '--accent-2': '#6ee7b7'
      }
    },
    {
      id: 'amoled',
      name: 'AMOLED',
      vars: {
        '--bg-0': '#000000',
        '--bg-1': '#000000',
        '--text': '#ffffff',
        '--text-muted': '#757575',
        '--accent': '#e5e5e5',
        '--accent-2': '#e5e5e5'
      }
    },
    {
      id: 'crimson',
      name: 'Crimson',
      vars: {
        '--bg-0': '#0a0505',
        '--bg-1': '#140808',
        '--text': '#f5eded',
        '--text-muted': '#9a8080',
        '--accent': '#ef4444',
        '--accent-2': '#f87171'
      }
    },
    {
      id: 'cyberpunk',
      name: 'Cyberpunk',
      vars: {
        '--bg-0': '#0a0612',
        '--bg-1': '#130a1f',
        '--text': '#f4f0fb',
        '--text-muted': '#8f84a3',
        '--accent': '#f4f625',
        '--accent-2': '#ff2bd6'
      }
    },
    {
      id: 'forest',
      name: 'Forest',
      vars: {
        '--bg-0': '#060a07',
        '--bg-1': '#0d140f',
        '--text': '#eef5ef',
        '--text-muted': '#849085',
        '--accent': '#4ade80',
        '--accent-2': '#86efac'
      }
    },
    {
      id: 'sunset',
      name: 'Sunset',
      vars: {
        '--bg-0': '#0c0705',
        '--bg-1': '#160c08',
        '--text': '#f7eee7',
        '--text-muted': '#a08f83',
        '--accent': '#fb923c',
        '--accent-2': '#f472b6'
      }
    },
    {
      id: 'ocean',
      name: 'Ocean',
      vars: {
        '--bg-0': '#050a0c',
        '--bg-1': '#0a1418',
        '--text': '#eaf4f7',
        '--text-muted': '#7f9299',
        '--accent': '#38bdf8',
        '--accent-2': '#22d3ee'
      }
    },
    {
      id: 'royal-gold',
      name: 'Royal Gold',
      vars: {
        '--bg-0': '#08070c',
        '--bg-1': '#100e18',
        '--text': '#f5f1e6',
        '--text-muted': '#948d78',
        '--accent': '#d4af37',
        '--accent-2': '#f5d576'
      }
    },
    {
      id: 'dracula',
      name: 'Dracula',
      vars: {
        '--bg-0': '#282a36',
        '--bg-1': '#21222c',
        '--text': '#f8f8f2',
        '--text-muted': '#6272a4',
        '--accent': '#bd93f9',
        '--accent-2': '#ff79c6'
      }
    },
    {
      id: 'nord',
      name: 'Nord',
      vars: {
        '--bg-0': '#2e3440',
        '--bg-1': '#272b35',
        '--text': '#eceff4',
        '--text-muted': '#7b88a1',
        '--accent': '#88c0d0',
        '--accent-2': '#81a1c1'
      }
    },
    {
      id: 'tokyo-night',
      name: 'Tokyo Night',
      vars: {
        '--bg-0': '#1a1b26',
        '--bg-1': '#16161e',
        '--text': '#c0caf5',
        '--text-muted': '#565f89',
        '--accent': '#7aa2f7',
        '--accent-2': '#bb9af7'
      }
    },
    {
      id: 'matrix',
      name: 'Matrix',
      vars: {
        '--bg-0': '#000000',
        '--bg-1': '#030b03',
        '--text': '#b9ffb0',
        '--text-muted': '#2f7a2f',
        '--accent': '#00ff41',
        '--accent-2': '#22ff88'
      }
    },
    {
      id: 'synthwave',
      name: 'Synthwave',
      vars: {
        '--bg-0': '#1a1033',
        '--bg-1': '#120a26',
        '--text': '#f6e6ff',
        '--text-muted': '#7d6ba3',
        '--accent': '#ff2a6d',
        '--accent-2': '#05d9e8'
      }
    },
    {
      id: 'vaporwave',
      name: 'Vaporwave',
      vars: {
        '--bg-0': '#2b1055',
        '--bg-1': '#1f0a45',
        '--text': '#ffe6ff',
        '--text-muted': '#9b7dc0',
        '--accent': '#ff71ce',
        '--accent-2': '#01cdfe'
      }
    },
    {
      id: 'monokai',
      name: 'Monokai',
      vars: {
        '--bg-0': '#272822',
        '--bg-1': '#1e1f1a',
        '--text': '#f8f8f2',
        '--text-muted': '#75715e',
        '--accent': '#a6e22e',
        '--accent-2': '#fd971f'
      }
    },
    {
      id: 'rose-pine',
      name: 'Rosé Pine',
      vars: {
        '--bg-0': '#191724',
        '--bg-1': '#13111f',
        '--text': '#e0def4',
        '--text-muted': '#6e6a86',
        '--accent': '#ebbcba',
        '--accent-2': '#c4a7e7'
      }
    },
    {
      id: 'mocha',
      name: 'Mocha',
      vars: {
        '--bg-0': '#1a1410',
        '--bg-1': '#120d0a',
        '--text': '#f3e9dd',
        '--text-muted': '#9c8574',
        '--accent': '#c8a27a',
        '--accent-2': '#e0b98f'
      }
    },
    {
      id: 'solarized',
      name: 'Solarized',
      vars: {
        '--bg-0': '#002b36',
        '--bg-1': '#00212b',
        '--text': '#eee8d5',
        '--text-muted': '#5c7a80',
        '--accent': '#268bd2',
        '--accent-2': '#2aa198'
      }
    },
    {
      id: 'blossom',
      name: 'Blossom',
      vars: {
        '--bg-0': '#fdeef2',
        '--bg-1': '#ffffff',
        '--text': '#3a2230',
        '--text-muted': '#9a7a88',
        '--accent': '#e5679a',
        '--accent-2': '#f4a6c6'
      }
    },
    {
      id: 'light',
      name: 'Light',
      vars: {
        '--bg-0': '#f2f2f5',
        '--bg-1': '#ffffff',
        '--text': '#161618',
        '--text-muted': '#6b6b70',
        '--accent': '#161618',
        '--accent-2': '#3b3b40'
      }
    }
  ];

  function getTheme(id) {
    return THEMES.find(t => t.id === id) || THEMES[0];
  }

  function applyTheme(id) {
    const theme = getTheme(id);
    const root = document.documentElement;
    for (const [key, value] of Object.entries(theme.vars)) {
      root.style.setProperty(key, value);
    }
    root.dataset.theme = theme.id;
    return theme;
  }

  function applyFontWeight(weight) {
    const w = weight === 'normal' ? '400' : '700';
    document.documentElement.style.setProperty('--ui-weight', w);
  }

  // Визуальные настройки, общие для всех страниц: радиус скруглений и живой фон.
  function applyVisuals(s) {
    s = s || {};
    const root = document.documentElement;
    if (s.cornerRadius != null) {
      const r = Math.min(20, Math.max(4, Number(s.cornerRadius) || 12));
      root.style.setProperty('--radius', r + 'px');
    }
    const VALID_BG = ['aurora', 'mesh', 'grid', 'particles', 'waves', 'solid'];
    const bg = VALID_BG.includes(s.bgStyle) ? s.bgStyle : 'aurora';
    root.dataset.bg = bg;
    root.classList.toggle('no-aurora', s.animatedBg === false);
  }

  window.THEMES = THEMES;
  window.applyTheme = applyTheme;
  window.applyFontWeight = applyFontWeight;
  window.applyVisuals = applyVisuals;
})();
