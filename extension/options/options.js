(function () {
  'use strict';

  const WF = globalThis.WikiFolioSettings;
  if (!WF) return;

  const SNIPPETS = [
    {
      label: 'Warm Editorial Gold Accent',
      css: `html.wf-active {\n  --wf-accent: #b45309;\n  --wf-accent-hover: #92400e;\n  --wf-accent-soft: rgba(180, 83, 9, 0.12);\n}\n`
    },
    {
      label: 'Justified Editorial Paragraphs',
      css: `html.wf-active .mw-parser-output p {\n  text-align: justify;\n  hyphens: auto;\n}\n`
    },
    {
      label: 'Hide Infoboxes for Pure Text Focus',
      css: `html.wf-active .infobox {\n  display: none !important;\n}\n`
    },
    {
      label: 'Wider Table of Contents Sidebar',
      css: `html.wf-active {\n  --wf-toc-width: 288px;\n}\n`
    }
  ];

  const editor = document.getElementById('css-editor');
  const charCount = document.getElementById('char-count');
  const syncBadge = document.getElementById('sync-badge');
  const liveToggle = document.getElementById('toggle-live-preview');
  const btnSave = document.getElementById('btn-save');
  const btnResetCss = document.getElementById('btn-reset-css');
  const btnResetAll = document.getElementById('btn-reset-all');
  const btnImport = document.getElementById('btn-import');
  const fileImport = document.getElementById('file-import');
  const btnExport = document.getElementById('btn-export');
  const varList = document.getElementById('var-list');
  const snippetList = document.getElementById('snippet-list');

  let previewTimer = null;

  function setStatus(text) {
    syncBadge.textContent = text;
  }

  function updateCharCount() {
    charCount.textContent = editor.value.length + ' chars';
  }

  async function broadcast(message) {
    if (typeof browser === 'undefined' || !browser.tabs || !browser.tabs.query) return;
    try {
      const tabs = await browser.tabs.query({});
      for (const tab of tabs) {
        if (!tab.id) continue;
        browser.tabs.sendMessage(tab.id, message).catch(() => {});
      }
    } catch (_) {
      // Ignore
    }
  }

  function triggerLivePreview() {
    updateCharCount();
    if (!liveToggle.checked) return;
    setStatus('Live previewing…');
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      broadcast({ type: 'WIKIFOLIO_PREVIEW_CSS', css: editor.value });
      setStatus('Live preview synced');
    }, 120);
  }

  function insertAtCursor(text) {
    const start = editor.selectionStart || 0;
    const end = editor.selectionEnd || 0;
    const before = editor.value.slice(0, start);
    const after = editor.value.slice(end);
    editor.value = before + text + after;
    const nextPos = start + text.length;
    editor.selectionStart = nextPos;
    editor.selectionEnd = nextPos;
    editor.focus();
    triggerLivePreview();
  }

  // Render CSS variable chips
  for (const item of WF.CSS_VARIABLES_DOC) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'var-chip';
    const code = document.createElement('code');
    code.textContent = item.name;
    const desc = document.createElement('span');
    desc.textContent = item.desc;
    btn.appendChild(code);
    btn.appendChild(desc);
    btn.addEventListener('click', () => insertAtCursor(`var(${item.name})`));
    varList.appendChild(btn);
  }

  // Render starter snippets
  for (const snippet of SNIPPETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'snippet-btn';
    btn.textContent = '+ ' + snippet.label;
    btn.addEventListener('click', () => {
      const sep = editor.value.trim().length > 0 ? '\n\n' : '';
      editor.value = editor.value.trimEnd() + sep + snippet.css;
      editor.focus();
      triggerLivePreview();
    });
    snippetList.appendChild(btn);
  }

  // Tab indentation in textarea
  editor.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      insertAtCursor('  ');
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      btnSave.click();
    }
  });

  editor.addEventListener('input', triggerLivePreview);

  btnSave.addEventListener('click', async () => {
    const next = await WF.saveSettings({ customCss: editor.value });
    await broadcast({ type: 'WIKIFOLIO_APPLY_SETTINGS', settings: next });
    setStatus('Saved to browser.storage.local ✓');
  });

  btnResetCss.addEventListener('click', async () => {
    editor.value = '';
    updateCharCount();
    const next = await WF.saveSettings({ customCss: '' });
    await broadcast({ type: 'WIKIFOLIO_APPLY_SETTINGS', settings: next });
    setStatus('Custom CSS cleared');
  });

  btnResetAll.addEventListener('click', async () => {
    editor.value = '';
    updateCharCount();
    const next = await WF.saveSettings(WF.DEFAULT_SETTINGS);
    await broadcast({ type: 'WIKIFOLIO_APPLY_SETTINGS', settings: next });
    setStatus('All settings reset to defaults');
  });

  btnImport.addEventListener('click', () => fileImport.click());

  fileImport.addEventListener('change', async () => {
    const file = fileImport.files && fileImport.files[0];
    if (!file) return;
    const text = await file.text();
    editor.value = text;
    updateCharCount();
    const next = await WF.saveSettings({ customCss: text });
    await broadcast({ type: 'WIKIFOLIO_APPLY_SETTINGS', settings: next });
    setStatus('Imported ' + file.name + ' ✓');
    fileImport.value = '';
  });

  btnExport.addEventListener('click', () => {
    const blob = new Blob([editor.value], { type: 'text/css;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wikifolio-custom.css';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('Exported wikifolio-custom.css');
  });

  WF.loadSettings().then((settings) => {
    editor.value = settings.customCss || '';
    updateCharCount();
  });
})();
