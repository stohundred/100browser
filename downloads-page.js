function fmtBytes(n) {
    if (!n && n !== 0) return '—';
    if (n < 1024) return n + ' Б';
    if (n < 1024*1024) return (n/1024).toFixed(1) + ' КБ';
    return (n/1024/1024).toFixed(1) + ' МБ';
  }
  function stateLabel(s) {
    return window.I18N.t('downloads.state.' + s) || s;
  }

  let items = [];

  function render() {
    const list = document.getElementById('list');
    list.innerHTML = '';
    if (!items.length) {
      list.innerHTML = '<div class="empty">' + window.I18N.t('downloads.empty') + '</div>';
      return;
    }
    for (const it of items) {
      const pct = it.totalBytes ? Math.round((it.receivedBytes / it.totalBytes) * 100) : (it.state === 'completed' ? 100 : 0);
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = `
        <div class="name"></div>
        <div class="meta">${fmtBytes(it.receivedBytes)} / ${fmtBytes(it.totalBytes)} · <span class="state-tag ${it.state}">${stateLabel(it.state)}</span></div>
        <div class="bar"><div class="bar-fill" style="width:${pct}%"></div></div>
        <div class="actions">
          <button class="btn small" data-act="open">${window.I18N.t('downloads.openFile')}</button>
          <button class="btn small" data-act="folder">${window.I18N.t('downloads.showFolder')}</button>
        </div>
      `;
      card.querySelector('.name').textContent=it.filename;
      card.querySelector('[data-act="open"]').disabled=it.state!=='completed';
      card.querySelector('[data-act="open"]').addEventListener('click', () => window.kbrowser.openDownloadFile(it.id));
      card.querySelector('[data-act="folder"]').addEventListener('click', () => window.kbrowser.openDownloadFolder(it.id));
      list.appendChild(card);
    }
  }

  document.getElementById('clearBtn').addEventListener('click', async () => {
    await window.kbrowser.clearDownloads();
    items = [];
    render();
  });

  window.kbrowser.onDownloadUpdate((rec) => {
    const idx = items.findIndex(x => x.id === rec.id);
    if (idx === -1) items.unshift(rec);
    else items[idx] = rec;
    render();
  });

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
          render();
        });
      }
    } catch {}
    items = await window.kbrowser.getDownloads();
    render();
  })();
