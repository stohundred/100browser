// Единый набор line-иконок (24×24, stroke=currentColor) для всех страниц.
// Подключается через <script src="icons.js"></script> ПЕРЕД остальными скриптами.
// Использование:
//   1) Статично в HTML:  <button data-icon="reload"></button>  — гидрируется на DOMContentLoaded.
//   2) Динамически в JS:  el.innerHTML = window.ICONS.get('lock')
(function () {
  const S = (body, extra = '') =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true" ` +
    `stroke-linecap="round" stroke-linejoin="round" ${extra}>${body}</svg>`;

  const I = {
    back:    S('<path d="m11 5-7 7 7 7M4 12h15"/>'),
    forward: S('<path d="m13 5 7 7-7 7M20 12H5"/>'),
    reload:  S('<path d="M20 11.5a8 8 0 1 0-2.1 5.4M20 5v6.5h-6.5"/>'),
    home:    S('<path d="m3 10 9-7 9 7M5.5 9.5V20h4.4v-6h4.2v6h4.4V9.5"/>'),
    star:    S('<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>'),
    starFill:S('<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" fill="currentColor"/>'),
    bookmarks: S('<path d="M6 4h12v16l-6-4-6 4z"/><path d="M9 8h6"/>'),
    history: S('<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M5 4v4h4"/><path d="M12 8v4.3l3 1.8"/>'),
    download:S('<path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3"/>'),
    settings:S('<path d="m10 3-.6 2.2-1.8 1-2.1-.6-1.9 3.3 1.6 1.6v2.1l-1.6 1.6 1.9 3.3 2.1-.6 1.8 1L10 21h4l.6-2.2 1.8-1 2.1.6 1.9-3.3-1.6-1.6v-2.1l1.6-1.6-1.9-3.3-2.1.6-1.8-1L14 3z"/><circle cx="12" cy="12" r="3"/>'),
    shield:  S('<path d="M12 3 20 6v6c0 4-3.1 7.4-8 9-4.9-1.6-8-5-8-9V6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>'),
    lock:    S('<rect x="5.5" y="10" width="13" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2"/>'),
    unlock:  S('<rect x="5.5" y="10" width="13" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.8-1.2M12 14v2"/>'),
    plus:    S('<path d="M12 5v14M5 12h14"/>'),
    close:   S('<path d="M6 6l12 12M18 6L6 18"/>'),
    winMin:  S('<path d="M5 12h14"/>'),
    winMax:  S('<rect x="5.5" y="5.5" width="13" height="13" rx="1.5"/>'),
    winClose:S('<path d="M6 6l12 12M18 6L6 18"/>'),
    profile: S('<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5a7 7 0 0 1 14 0"/>'),
    check:   S('<path d="M5 12.5l4.2 4.2L19 7"/>'),
    trash:   S('<path d="M5 7h14"/><path d="M9 7V5.2A1.2 1.2 0 0 1 10.2 4h3.6A1.2 1.2 0 0 1 15 5.2V7"/><path d="M7 7l1 12.2A1.2 1.2 0 0 0 9.2 20.4h5.6A1.2 1.2 0 0 0 16 19.2L17 7"/>'),
    edit:    S('<path d="M4 20h4L18.5 9.5a2 2 0 0 0-2.8-2.8L5 17.2z"/><path d="M13.5 6.5l4 4"/>'),
    more: S('<circle cx="12" cy="5" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.6" fill="currentColor" stroke="none"/>'),
    search:  S('<circle cx="11" cy="11" r="6"/><path d="M20 20l-4-4"/>'),
    folder:  S('<path d="M4 7a1 1 0 0 1 1-1h4l2 2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/>'),
    file:    S('<path d="M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v4h4"/>'),
    chevron: S('<path d="M6 9l6 6 6-6"/>'),
    camera:  S('<path d="M4 8a1 1 0 0 1 1-1h2l1.2-1.6a1 1 0 0 1 .8-.4h4a1 1 0 0 1 .8.4L16 7h2a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><circle cx="12" cy="12.5" r="3"/>'),
    pause: S('<path d="M8 5v14m8-14v14" stroke-width="3"/>'),
    play: S('<path d="M8 5l12 7-12 7z"/>'),
    stop: S('<rect x="6" y="6" width="12" height="12" rx="1.5"/>'),
    pin: S('<path d="m15 3 6 6-3.5 1-4 4-.8 3.2L6 10.5l3.2-.8 4-4zM9.7 14.3 4 20"/>'),
    unpin: S('<path d="m4 4 16 16M15 3l6 6-3.5 1-2.2 2.2M10.2 16.5 4 21M9.2 9.7l-3.2.8 6.7 6.7.8-3.2"/>'),
    volume: S('<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12"/>'),
    mute: S('<path d="M4 9v6h4l5 4V5L8 9zM16 9l5 6m0-6-5 6"/>'),
    restore: S('<path d="M4 10a8 8 0 1 1 2.5 8M4 4v6h6M12 8v4l3 2"/>'),
    list: S('<path d="M5 6h14M5 12h14M5 18h14"/><circle cx="2.5" cy="6" r=".3"/><circle cx="2.5" cy="12" r=".3"/><circle cx="2.5" cy="18" r=".3"/>'),
    moon: S('<path d="M20.3 15.2A8.6 8.6 0 0 1 8.8 3.7 9 9 0 1 0 20.3 15.2z"/>'),
    sun: S('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>'),
    palette: S('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12H12V3.5M12 12l6 6"/>'),
    layout: S('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>'),
    info: S('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>'),
    globe:   S('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.5 2.3 3.8 5.3 3.8 8.5S14.5 18.2 12 20.5C9.5 18.2 8.2 15.2 8.2 12S9.5 5.8 12 3.5z"/>')
  };

  function get(name) { return I[name] || ''; }

  function hydrate(root) {
    (root || document).querySelectorAll('[data-icon]').forEach(el => {
      const name = el.getAttribute('data-icon');
      if (I[name]) el.innerHTML = I[name];
    });
  }

  window.ICONS = { get, hydrate, all: I };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => hydrate());
  } else {
    hydrate();
  }
})();
