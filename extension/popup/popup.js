(function () {
  'use strict';

  const WF = globalThis.WikiFolioSettings;
  if (!WF) return;

  const THEME_LABELS = {
    system: 'System Sync',
    light: 'Crisp Light',
    sepia: 'Warm Sepia',
    sage: 'Soft Sage',
    slate: 'Slate Dark',
    nature: 'Nature',
    oled: 'AMOLED Black'
  };

  let state = WF.sanitizeSettings(WF.DEFAULT_SETTINGS);
  let previewTimer = null;

  const els = {
    enabled: document.getElementById('toggle-enabled'),
    body: document.getElementById('controls-body'),
    themeGrid: document.getElementById('theme-grid'),
    themeLabel: document.getElementById('theme-active-label'),
    fontGrid: document.getElementById('font-grid'),
    fontSize: document.getElementById('range-font-size'),
    fontSizeOut: document.getElementById('out-font-size'),
    lineHeight: document.getElementById('range-line-height'),
    lineHeightOut: document.getElementById('out-line-height'),
    widthSeg: document.getElementById('width-seg'),
    toc: document.getElementById('toggle-toc'),
    quiet: document.getElementById('toggle-quiet'),
    floating: document.getElementById('toggle-floating'),
    cssInput: document.getElementById('quick-css-input'),
    cssStatus: document.getElementById('css-status'),
    saveCssBtn: document.getElementById('btn-save-css'),
    openStudioBtn: document.getElementById('btn-open-studio')
  };

  function render() {
    els.enabled.checked = state.enabled;
    els.body.classList.toggle('wf-disabled', !state.enabled);

    els.themeLabel.textContent = THEME_LABELS[state.theme] || 'System Sync';
    els.themeGrid.querySelectorAll('[data-theme]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.theme === state.theme);
    });

    els.fontGrid.querySelectorAll('[data-font]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.font === state.fontFamily);
    });

    els.fontSize.value = String(state.fontSize);
    els.fontSizeOut.textContent = state.fontSize + 'px';

    els.lineHeight.value = String(state.lineHeight);
    els.lineHeightOut.textContent = Number(state.lineHeight).toFixed(2);

    els.widthSeg.querySelectorAll('[data-width]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.width === state.width);
    });

    els.toc.checked = state.showToc;
    els.quiet.checked = state.quietChrome;
    els.floating.checked = state.floatingTrigger;

    if (document.activeElement !== els.cssInput) {
      els.cssInput.value = state.customCss;
    }
  }

  async function broadcastToWikipediaTabs(message) {
    if (typeof browser === 'undefined' || !browser.tabs || !browser.tabs.query) return;
    try {
      const tabs = await browser.tabs.query({});
      for (const tab of tabs) {
        if (!tab.id) continue;
        browser.tabs.sendMessage(tab.id, message).catch(() => {});
      }
    } catch (_) {
      // Ignore if tabs permission isn't needed
    }
  }

  async function update(partial) {
    state = await WF.saveSettings(partial);
    render();
    await broadcastToWikipediaTabs({ type: 'WIKIFOLIO_APPLY_SETTINGS', settings: state });
  }

  els.enabled.addEventListener('change', () => update({ enabled: els.enabled.checked }));

  els.themeGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-theme]');
    if (!btn) return;
    update({ theme: btn.dataset.theme });
  });

  els.fontGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-font]');
    if (!btn) return;
    update({ fontFamily: btn.dataset.font });
  });

  els.fontSize.addEventListener('input', () => {
    const val = Number(els.fontSize.value);
    els.fontSizeOut.textContent = val + 'px';
    update({ fontSize: val });
  });

  els.lineHeight.addEventListener('input', () => {
    const val = Number(els.lineHeight.value);
    els.lineHeightOut.textContent = val.toFixed(2);
    update({ lineHeight: val });
  });

  els.widthSeg.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-width]');
    if (!btn) return;
    update({ width: btn.dataset.width });
  });

  els.toc.addEventListener('change', () => update({ showToc: els.toc.checked }));
  els.quiet.addEventListener('change', () => update({ quietChrome: els.quiet.checked }));
  els.floating.addEventListener('change', () => update({ floatingTrigger: els.floating.checked }));

  els.cssInput.addEventListener('input', () => {
    const css = els.cssInput.value;
    els.cssStatus.textContent = 'Previewing unsaved CSS…';
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      broadcastToWikipediaTabs({ type: 'WIKIFOLIO_PREVIEW_CSS', css });
    }, 100);
  });

  els.saveCssBtn.addEventListener('click', async () => {
    await update({ customCss: els.cssInput.value });
    els.cssStatus.textContent = 'Saved ✓';
    setTimeout(() => {
      els.cssStatus.textContent = 'Live preview active';
    }, 1600);
  });

  els.openStudioBtn.addEventListener('click', () => {
    if (typeof browser !== 'undefined' && browser.runtime && browser.runtime.openOptionsPage) {
      browser.runtime.openOptionsPage();
      window.close();
    }
  });

  WF.loadSettings().then((loaded) => {
    state = loaded;
    render();
  });
})();
