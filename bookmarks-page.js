let all = [];

  function apply(items) {
    const list = document.getElementById('list');
    const countLabel = document.getElementById('countLabel');
    list.innerHTML = '';
    if (!all.length) {
      countLabel.textContent = '';
      list.innerHTML = '<div class="empty">' + window.I18N.t('bookmarks.empty') + '</div>';
      return;
    }
    if (!items.length) {
      countLabel.textContent = '';
      list.innerHTML = '<div class="empty">' + window.I18N.t('bookmarks.notFound') + '</div>';
      return;
    }
    countLabel.textContent = items.length === all.length
      ? window.I18N.t('bookmarks.count', { n: items.length })
      : window.I18N.t('bookmarks.countOf', { n: items.length, total: all.length });

    for (const bm of items) {
      const row = document.createElement('div');
      row.className = 'item';
      row.innerHTML = `
        <div class="link">
          <span class="dot"></span>
          <span class="title"></span>
          <span class="url"></span>
        </div>
        <button class="remove" title="${window.I18N.t('bookmarks.remove')}" data-icon="close"></button>
      `;
      row.querySelector('.title').textContent = bm.title || bm.url;
      row.querySelector('.url').textContent = bm.url;
      window.ICONS.hydrate(row);
      // Переход внутри той же вкладки: internal-страница живёт в этом же webview,
      // поэтому location.href навигирует текущую вкладку на сайт (как в history.html).
      row.querySelector('.link').addEventListener('click', () => { location.href = bm.url; });
      row.querySelector('.remove').addEventListener('click', async (e) => {
        e.stopPropagation();
        try { await window.kbrowser.removeBookmark(bm.id); } catch {}
        // Список перерисуется по broadcast'у bookmarks:changed; на всякий случай
        // обновляем локально сразу, чтобы не было визуальной задержки.
        all = all.filter(b => b.id !== bm.id);
        renderFiltered();
      });
      list.appendChild(row);
    }
  }

  function renderFiltered() {
    const q = document.getElementById('search').value.trim().toLowerCase();
    if (!q) return apply(all);
    apply(all.filter(b => (b.title || '').toLowerCase().includes(q) || (b.url || '').toLowerCase().includes(q)));
  }

  document.getElementById('search').addEventListener('input', renderFiltered);

  document.getElementById('clearBtn').addEventListener('click', async () => {
    try { await window.kbrowser.clearBookmarks(); } catch {}
    all = [];
    renderFiltered();
  });

  if (window.kbrowser.onBookmarksChanged) {
    window.kbrowser.onBookmarksChanged((list) => {
      all = Array.isArray(list) ? list : [];
      renderFiltered();
    });
  }

  (async () => {
    try {
      const settings = await window.kbrowser.getSettings();
      window.I18N.setLang(settings.language || 'ru');
      window.I18N.apply();
      window.applyTheme(settings.theme || 'mono');
      window.applyFontWeight(settings.fontWeight || 'bold');
      if (window.applyVisuals) window.applyVisuals(settings);
      if (window.kbrowser.onSettingsChanged) {
        window.kbrowser.onSettingsChanged((s) => {
          window.I18N.setLang(s.language || 'ru');
          window.I18N.apply();
          window.applyTheme(s.theme || 'mono');
          window.applyFontWeight(s.fontWeight || 'bold');
          if (window.applyVisuals) window.applyVisuals(s);
          renderFiltered();
        });
      }
    } catch {}
    try { all = await window.kbrowser.getBookmarks(); } catch { all = []; }
    renderFiltered();
  })();
