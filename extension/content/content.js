(function () {
  'use strict';

  const WF = globalThis.WikiFolioSettings;
  if (!WF) return;

  const THEME_VARS_STYLE_ID = 'wf-theme-vars';
  const CUSTOM_STYLE_ID = 'wf-custom-css';
  const TOC_SIDEBAR_ID = 'wf-toc-sidebar';
  const TOC_MOBILE_BTN_ID = 'wf-toc-mobile-btn';
  const TOC_BACKDROP_ID = 'wf-toc-backdrop';
  const SIDEBAR_EXPAND_ID = 'wf-sidebar-expand-btn';
  const ARTICLE_META_ID = 'wf-article-meta';
  const LIGHTBOX_ID = 'wf-lightbox';
  const HEADER_ACTIONS_ID = 'wf-header-actions';
  const CITE_POPOVER_ID = 'wf-cite-popover';
  const FLOAT_TRIGGER_ID = 'wf-floating-trigger';
  const QUICK_PANEL_ID = 'wf-quick-panel';

  let currentSettings = WF.sanitizeSettings(WF.DEFAULT_SETTINGS);
  let livePreviewCss = null; // non-null while Custom CSS editor streams unsaved preview
  let tocItems = [];
  let tocObserver = null;
  let scrollRafPending = false;
  let domInitialized = false;

  const darkMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

  function readCachedSettingsSync() {
    try {
      const raw = window.localStorage.getItem(WF.CACHE_KEY);
      if (raw) {
        return WF.sanitizeSettings(JSON.parse(raw));
      }
    } catch (_) {
      // Ignore storage restrictions
    }
    return WF.sanitizeSettings(WF.DEFAULT_SETTINGS);
  }

  function writeCachedSettingsSync(settings) {
    try {
      window.localStorage.setItem(WF.CACHE_KEY, JSON.stringify(settings));
    } catch (_) {
      // Ignore storage restrictions
    }
  }

  function ensureStyleTag(id, role) {
    let styleEl = document.getElementById(id);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = id;
      styleEl.setAttribute('data-wikifolio', role);
      (document.head || document.documentElement).appendChild(styleEl);
    }
    return styleEl;
  }

  function applyThemeVars(vars, enabled) {
    const existing = document.getElementById(THEME_VARS_STYLE_ID);
    if (!enabled) {
      if (existing) existing.textContent = '';
      return;
    }
    const styleEl = ensureStyleTag(THEME_VARS_STYLE_ID, 'theme-vars');
    const decls = Object.entries(vars)
      .map(([k, v]) => `  ${k}: ${v};`)
      .join('\n');
    styleEl.textContent = `:where(html.wf-active) {\n${decls}\n}`;
  }

  function applyCustomCss(cssText, enabled) {
    const existing = document.getElementById(CUSTOM_STYLE_ID);
    if (!enabled || !cssText || !cssText.trim()) {
      if (existing) existing.textContent = '';
      return;
    }
    const styleEl = ensureStyleTag(CUSTOM_STYLE_ID, 'custom');
    // Ensure custom CSS always stays after theme vars in cascade order
    const parent = styleEl.parentNode;
    if (parent && parent.lastElementChild !== styleEl) {
      parent.appendChild(styleEl);
    }
    styleEl.textContent = cssText;
  }

  function applySettingsToRoot(settings) {
    const root = document.documentElement;
    if (!root) return;

    currentSettings = WF.sanitizeSettings(settings);
    const { resolvedThemeId, isDark, vars } = WF.buildCssVariables(
      currentSettings,
      darkMediaQuery.matches
    );

    if (currentSettings.enabled) {
      root.classList.add('wf-active');
      root.dataset.wfTheme = resolvedThemeId;
      root.dataset.wfWidth = currentSettings.width;
      root.dataset.wfFont = currentSettings.fontFamily;
      root.classList.toggle('wf-dark', isDark);
      root.classList.toggle('wf-show-toc', currentSettings.showToc);
      root.classList.toggle('wf-quiet-chrome', currentSettings.quietChrome);
      root.classList.toggle('wf-floating-trigger', currentSettings.floatingTrigger);

      applyThemeVars(vars, true);

      const cssToApply = livePreviewCss !== null ? livePreviewCss : currentSettings.customCss;
      applyCustomCss(cssToApply, true);
    } else {
      root.classList.remove(
        'wf-active',
        'wf-dark',
        'wf-show-toc',
        'wf-quiet-chrome',
        'wf-floating-trigger',
        'wf-toc-drawer-active'
      );
      delete root.dataset.wfTheme;
      delete root.dataset.wfWidth;
      delete root.dataset.wfFont;
      applyThemeVars({}, false);
      applyCustomCss('', false);
      closeQuickPanel();
    }

    syncQuickPanelState();
  }

  // ---- Immediate synchronous document_start application (Zero FOUC) ----
  applySettingsToRoot(readCachedSettingsSync());

  // ---- Hydrate authoritative settings from browser.storage.local ----
  WF.loadSettings()
    .then((stored) => {
      writeCachedSettingsSync(stored);
      applySettingsToRoot(stored);
    })
    .catch(() => {
      // Keep cached/default settings
    });

  // React to OS color scheme changes when theme === 'system'
  if (typeof darkMediaQuery.addEventListener === 'function') {
    darkMediaQuery.addEventListener('change', () => {
      if (currentSettings.theme === 'system') {
        applySettingsToRoot(currentSettings);
      }
    });
  }

  // React to storage updates from popup or options page
  if (typeof browser !== 'undefined' && browser.storage && browser.storage.onChanged) {
    browser.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local' || !changes[WF.STORAGE_KEY]) return;
      livePreviewCss = null;
      const next = WF.sanitizeSettings(changes[WF.STORAGE_KEY].newValue);
      writeCachedSettingsSync(next);
      applySettingsToRoot(next);
    });
  }

  // React to live messages (e.g. instant live-preview from Custom CSS editor)
  if (typeof browser !== 'undefined' && browser.runtime && browser.runtime.onMessage) {
    browser.runtime.onMessage.addListener((message) => {
      if (!message || typeof message !== 'object') return;
      if (message.type === 'WIKIFOLIO_PREVIEW_CSS') {
        livePreviewCss = typeof message.css === 'string' ? message.css : '';
        if (currentSettings.enabled) {
          applyCustomCss(livePreviewCss, true);
        }
        return Promise.resolve({ ok: true });
      }
      if (message.type === 'WIKIFOLIO_APPLY_SETTINGS' && message.settings) {
        livePreviewCss = null;
        const next = WF.sanitizeSettings(message.settings);
        writeCachedSettingsSync(next);
        applySettingsToRoot(next);
        return Promise.resolve({ ok: true });
      }
      if (message.type === 'WIKIFOLIO_PING') {
        return Promise.resolve({ ok: true, enabled: currentSettings.enabled });
      }
    });
  }

  // =========================================================================
  // DOM Enhancements (Table scroll wrappers, Sticky ToC + Scroll-Spy, Aa UI)
  // =========================================================================

  function wrapWikitables() {
    const tables = document.querySelectorAll('#mw-content-text table.wikitable');
    for (const table of tables) {
      if (table.closest('.wf-table-scroll') || table.closest('.infobox')) continue;
      const wrapper = document.createElement('div');
      wrapper.className = 'wf-table-scroll';
      table.parentNode.insertBefore(wrapper, table);
      wrapper.appendChild(table);
    }
  }

  function extractHeadingText(headingEl) {
    const headline = headingEl.querySelector('.mw-headline');
    if (headline) return headline.textContent.trim();
    const clone = headingEl.cloneNode(true);
    clone.querySelectorAll('.mw-editsection, .mw-headline-number').forEach((el) => el.remove());
    return clone.textContent.trim();
  }

  function extractHeadingId(headingEl, index) {
    if (headingEl.id) return headingEl.id;
    const headline = headingEl.querySelector('.mw-headline[id]');
    if (headline && headline.id) return headline.id;
    const fallbackId = 'wf-section-' + index;
    headingEl.id = fallbackId;
    return fallbackId;
  }

  function buildStickyToc() {
    const contentRoot = document.querySelector('#mw-content-text .mw-parser-output') || document.getElementById('mw-content-text');
    if (!contentRoot) return;

    const rawHeadings = Array.from(contentRoot.querySelectorAll('h2, h3, h4')).filter((el) => {
      if (el.closest('.toc, #toc, .infobox, .navbox, .ambox, .mbox-small, #wf-toc-sidebar')) return false;
      const text = extractHeadingText(el);
      return text.length > 0;
    });

    if (rawHeadings.length === 0) {
      document.documentElement.classList.remove('wf-has-toc');
      return;
    }

    document.documentElement.classList.add('wf-has-toc');

    // Remove existing if rebuilt
    const oldSidebar = document.getElementById(TOC_SIDEBAR_ID);
    if (oldSidebar) oldSidebar.remove();
    const oldBtn = document.getElementById(TOC_MOBILE_BTN_ID);
    if (oldBtn) oldBtn.remove();
    const oldBackdrop = document.getElementById(TOC_BACKDROP_ID);
    if (oldBackdrop) oldBackdrop.remove();
    const oldExpand = document.getElementById(SIDEBAR_EXPAND_ID);
    if (oldExpand) oldExpand.remove();

    const sidebar = document.createElement('nav');
    sidebar.id = TOC_SIDEBAR_ID;
    sidebar.setAttribute('aria-label', 'Table of contents');

    // Wikiwand-style top brand bar + desktop collapse button
    const brandBar = document.createElement('div');
    brandBar.className = 'wf-toc-brandbar';

    const brand = document.createElement('span');
    brand.className = 'wf-toc-brand';
    const dot = document.createElement('span');
    dot.className = 'wf-toc-brand-dot';
    brand.appendChild(dot);
    brand.appendChild(document.createTextNode('WikiFolio'));

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'wf-toc-collapse-btn';
    collapseBtn.title = 'Collapse sidebar';
    collapseBtn.setAttribute('aria-label', 'Collapse table of contents sidebar');
    collapseBtn.textContent = '‹';
    collapseBtn.addEventListener('click', () => {
      document.documentElement.classList.add('wf-sidebar-collapsed');
    });

    brandBar.appendChild(brand);
    brandBar.appendChild(collapseBtn);
    sidebar.appendChild(brandBar);

    const progressWrap = document.createElement('div');
    progressWrap.className = 'wf-toc-progress';
    const progressBar = document.createElement('div');
    progressBar.className = 'wf-toc-progress-bar';
    progressWrap.appendChild(progressBar);
    sidebar.appendChild(progressWrap);

    const header = document.createElement('div');
    header.className = 'wf-toc-header';

    const title = document.createElement('span');
    title.className = 'wf-toc-title';
    title.textContent = 'Table of Contents';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'wf-toc-close';
    closeBtn.setAttribute('aria-label', 'Close table of contents');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => setTocDrawerOpen(false));

    header.appendChild(title);
    header.appendChild(closeBtn);
    sidebar.appendChild(header);

    const list = document.createElement('ul');
    list.className = 'wf-toc-list';

    tocItems = [];

    // Optional "Top" entry for article intro
    const firstHeading = document.getElementById('firstHeading');
    if (firstHeading) {
      const topLi = document.createElement('li');
      topLi.className = 'wf-toc-item wf-toc-level-2';
      const topLink = document.createElement('a');
      topLink.className = 'wf-toc-link wf-toc-active';
      topLink.href = '#firstHeading';
      topLink.textContent = '(Top)';
      topLink.addEventListener('click', (e) => {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setActiveTocItem(0);
        setTocDrawerOpen(false);
      });
      topLi.appendChild(topLink);
      list.appendChild(topLi);
      tocItems.push({ el: firstHeading, link: topLink, id: 'firstHeading' });
    }

    let h2Count = 0;
    let h3Count = 0;

    rawHeadings.forEach((heading, idx) => {
      const level = Number(heading.tagName.slice(1)) || 2;
      const id = extractHeadingId(heading, idx + 1);
      const label = extractHeadingText(heading);

      let numText = '';
      if (level === 2) {
        h2Count += 1;
        h3Count = 0;
        numText = String(h2Count);
      } else if (level === 3) {
        h3Count += 1;
        numText = `${h2Count}.${h3Count}`;
      }

      const li = document.createElement('li');
      li.className = 'wf-toc-item wf-toc-level-' + level;

      const link = document.createElement('a');
      link.className = 'wf-toc-link';
      link.href = '#' + encodeURIComponent(id);
      link.dataset.wfTarget = id;

      if (numText) {
        const numSpan = document.createElement('span');
        numSpan.className = 'wf-toc-num';
        numSpan.textContent = numText;
        link.appendChild(numSpan);
      }
      const labelSpan = document.createElement('span');
      labelSpan.textContent = label;
      link.appendChild(labelSpan);

      link.addEventListener('click', (e) => {
        e.preventDefault();
        const targetEl = document.getElementById(id) || heading;
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (history.replaceState) {
          history.replaceState(null, '', '#' + id);
        }
        const itemIdx = tocItems.findIndex((item) => item.id === id);
        if (itemIdx >= 0) setActiveTocItem(itemIdx);
        setTocDrawerOpen(false);
      });

      li.appendChild(link);
      list.appendChild(li);
      tocItems.push({ el: heading, link, id });
    });

    sidebar.appendChild(list);

    // Wikiwand-style bottom utility bar inside docked sidebar
    const footer = document.createElement('div');
    footer.className = 'wf-toc-footer';

    const styleBtn = document.createElement('button');
    styleBtn.type = 'button';
    styleBtn.className = 'wf-toc-foot-btn';
    styleBtn.textContent = 'Aa Style';
    styleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const panel = document.getElementById(QUICK_PANEL_ID);
      if (panel) {
        panel.classList.toggle('wf-open');
        syncQuickPanelState();
      }
    });

    const amoledBtn = document.createElement('button');
    amoledBtn.type = 'button';
    amoledBtn.className = 'wf-toc-foot-btn';
    amoledBtn.id = 'wf-sidebar-amoled-btn';
    amoledBtn.textContent = currentSettings.theme === 'oled' ? 'Light' : 'AMOLED';
    amoledBtn.addEventListener('click', () => {
      const nextTheme = currentSettings.theme === 'oled' ? 'light' : 'oled';
      updateSettingFromPage({ theme: nextTheme });
    });

    footer.appendChild(styleBtn);
    footer.appendChild(amoledBtn);
    sidebar.appendChild(footer);

    // Desktop expand button when sidebar is collapsed
    const expandBtn = document.createElement('button');
    expandBtn.id = SIDEBAR_EXPAND_ID;
    expandBtn.type = 'button';
    expandBtn.title = 'Expand sidebar';
    expandBtn.setAttribute('aria-label', 'Expand table of contents sidebar');
    expandBtn.textContent = '›';
    expandBtn.addEventListener('click', () => {
      document.documentElement.classList.remove('wf-sidebar-collapsed');
    });

    // Mobile drawer trigger + backdrop
    const mobileBtn = document.createElement('button');
    mobileBtn.id = TOC_MOBILE_BTN_ID;
    mobileBtn.type = 'button';
    mobileBtn.setAttribute('aria-label', 'Open table of contents');
    mobileBtn.textContent = '☰ Contents';
    mobileBtn.addEventListener('click', () => setTocDrawerOpen(true));

    const backdrop = document.createElement('div');
    backdrop.id = TOC_BACKDROP_ID;
    backdrop.addEventListener('click', () => setTocDrawerOpen(false));

    document.body.appendChild(backdrop);
    document.body.appendChild(sidebar);
    document.body.appendChild(expandBtn);
    document.body.appendChild(mobileBtn);

    setupScrollSpy(progressBar);
  }

  function setTocDrawerOpen(open) {
    const sidebar = document.getElementById(TOC_SIDEBAR_ID);
    if (!sidebar) return;
    sidebar.classList.toggle('wf-toc-drawer-open', open);
    document.documentElement.classList.toggle('wf-toc-drawer-active', open);
  }

  function setActiveTocItem(activeIndex) {
    tocItems.forEach((item, idx) => {
      const isActive = idx === activeIndex;
      item.link.classList.toggle('wf-toc-active', isActive);
      if (isActive) {
        item.link.setAttribute('aria-current', 'location');
        item.link.scrollIntoView({ block: 'nearest' });
      } else {
        item.link.removeAttribute('aria-current');
      }
    });
  }

  function updateScrollSpy(progressBar) {
    if (tocItems.length === 0) return;

    const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    if (progressBar) {
      const pct = Math.min(100, Math.max(0, (scrollTop / maxScroll) * 100));
      progressBar.style.width = pct.toFixed(1) + '%';
    }

    const offset = 120;
    let activeIdx = 0;
    for (let i = 0; i < tocItems.length; i++) {
      const rect = tocItems[i].el.getBoundingClientRect();
      if (rect.top <= offset) {
        activeIdx = i;
      } else {
        break;
      }
    }
    setActiveTocItem(activeIdx);
  }

  function setupScrollSpy(progressBar) {
    if (tocObserver) {
      tocObserver.disconnect();
      tocObserver = null;
    }

    const scheduleUpdate = () => {
      if (scrollRafPending) return;
      scrollRafPending = true;
      window.requestAnimationFrame(() => {
        scrollRafPending = false;
        updateScrollSpy(progressBar);
      });
    };

    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });

    if (typeof IntersectionObserver === 'function') {
      tocObserver = new IntersectionObserver(scheduleUpdate, {
        rootMargin: '-80px 0px -65% 0px',
        threshold: [0, 1]
      });
      tocItems.forEach((item) => tocObserver.observe(item.el));
    }

    updateScrollSpy(progressBar);
  }

  // =========================================================================
  // Floating Aa Trigger & Compact Inline Quick Panel
  // =========================================================================

  function updateSettingFromPage(partial) {
    WF.saveSettings(partial)
      .then((next) => {
        writeCachedSettingsSync(next);
        applySettingsToRoot(next);
      })
      .catch(() => {
        const next = WF.sanitizeSettings(Object.assign({}, currentSettings, partial));
        writeCachedSettingsSync(next);
        applySettingsToRoot(next);
      });
  }

  function closeQuickPanel() {
    const panel = document.getElementById(QUICK_PANEL_ID);
    if (panel) panel.classList.remove('wf-open');
  }

  function buildFloatingTrigger() {
    if (document.getElementById(FLOAT_TRIGGER_ID)) return;

    const trigger = document.createElement('button');
    trigger.id = FLOAT_TRIGGER_ID;
    trigger.type = 'button';
    trigger.title = 'WikiFolio Typography & Theme';
    trigger.setAttribute('aria-label', 'WikiFolio Typography and Theme Controls');
    trigger.textContent = 'Aa';

    const panel = document.createElement('div');
    panel.id = QUICK_PANEL_ID;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'WikiFolio Quick Controls');

    const head = document.createElement('div');
    head.className = 'wf-qp-head';
    const brand = document.createElement('span');
    brand.className = 'wf-qp-brand';
    brand.textContent = 'WikiFolio';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'wf-qp-chip';
    closeBtn.textContent = '✕';
    closeBtn.style.padding = '2px 7px';
    closeBtn.addEventListener('click', closeQuickPanel);
    head.appendChild(brand);
    head.appendChild(closeBtn);
    panel.appendChild(head);

    // Themes
    const themeSec = document.createElement('div');
    themeSec.className = 'wf-qp-section';
    const themeLabel = document.createElement('span');
    themeLabel.className = 'wf-qp-label';
    themeLabel.textContent = 'Theme';
    const themeGrid = document.createElement('div');
    themeGrid.className = 'wf-qp-themes';

    const themeChoices = [
      ['system', 'System'],
      ['light', 'Light'],
      ['sepia', 'Sepia'],
      ['sage', 'Sage'],
      ['slate', 'Slate'],
      ['oled', 'AMOLED']
    ];
    for (const [id, label] of themeChoices) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wf-qp-chip';
      btn.dataset.wfAction = 'theme';
      btn.dataset.wfValue = id;
      btn.textContent = label;
      btn.addEventListener('click', () => updateSettingFromPage({ theme: id }));
      themeGrid.appendChild(btn);
    }
    themeSec.appendChild(themeLabel);
    themeSec.appendChild(themeGrid);
    panel.appendChild(themeSec);

    // Font Size stepper
    const sizeSec = document.createElement('div');
    sizeSec.className = 'wf-qp-section';
    const sizeRow = document.createElement('div');
    sizeRow.className = 'wf-qp-row';
    const sizeLabel = document.createElement('span');
    sizeLabel.className = 'wf-qp-label';
    sizeLabel.style.marginBottom = '0';
    sizeLabel.textContent = 'Text Size';

    const sizeControls = document.createElement('div');
    sizeControls.className = 'wf-qp-row';
    const decBtn = document.createElement('button');
    decBtn.type = 'button';
    decBtn.className = 'wf-qp-chip';
    decBtn.textContent = 'A−';
    decBtn.addEventListener('click', () =>
      updateSettingFromPage({ fontSize: Math.max(14, currentSettings.fontSize - 1) })
    );
    const sizeVal = document.createElement('span');
    sizeVal.id = 'wf-qp-size-val';
    sizeVal.style.minWidth = '38px';
    sizeVal.style.textAlign = 'center';
    sizeVal.style.fontWeight = '600';
    const incBtn = document.createElement('button');
    incBtn.type = 'button';
    incBtn.className = 'wf-qp-chip';
    incBtn.textContent = 'A+';
    incBtn.addEventListener('click', () =>
      updateSettingFromPage({ fontSize: Math.min(24, currentSettings.fontSize + 1) })
    );
    sizeControls.appendChild(decBtn);
    sizeControls.appendChild(sizeVal);
    sizeControls.appendChild(incBtn);
    sizeRow.appendChild(sizeLabel);
    sizeRow.appendChild(sizeControls);
    sizeSec.appendChild(sizeRow);
    panel.appendChild(sizeSec);

    // Width
    const widthSec = document.createElement('div');
    widthSec.className = 'wf-qp-section';
    const widthLabel = document.createElement('span');
    widthLabel.className = 'wf-qp-label';
    widthLabel.textContent = 'Reading Width';
    const widthSeg = document.createElement('div');
    widthSeg.className = 'wf-qp-seg';
    for (const [id, label] of [
      ['narrow', 'Narrow'],
      ['medium', 'Medium'],
      ['wide', 'Wide']
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wf-qp-chip';
      btn.dataset.wfAction = 'width';
      btn.dataset.wfValue = id;
      btn.textContent = label;
      btn.addEventListener('click', () => updateSettingFromPage({ width: id }));
      widthSeg.appendChild(btn);
    }
    widthSec.appendChild(widthLabel);
    widthSec.appendChild(widthSeg);
    panel.appendChild(widthSec);

    // Actions
    const actions = document.createElement('div');
    actions.className = 'wf-qp-actions';

    const cssBtn = document.createElement('button');
    cssBtn.type = 'button';
    cssBtn.className = 'wf-qp-btn';
    cssBtn.textContent = 'Custom CSS';
    cssBtn.addEventListener('click', () => {
      if (typeof browser !== 'undefined' && browser.runtime && browser.runtime.sendMessage) {
        browser.runtime.sendMessage({ type: 'WIKIFOLIO_OPEN_OPTIONS' }).catch(() => {});
      }
      closeQuickPanel();
    });

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'wf-qp-btn';
    toggleBtn.textContent = 'Disable';
    toggleBtn.addEventListener('click', () => updateSettingFromPage({ enabled: false }));

    actions.appendChild(cssBtn);
    actions.appendChild(toggleBtn);
    panel.appendChild(actions);

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      panel.classList.toggle('wf-open');
      syncQuickPanelState();
    });

    document.addEventListener('click', (e) => {
      if (!panel.classList.contains('wf-open')) return;
      if (panel.contains(e.target) || trigger.contains(e.target)) return;
      closeQuickPanel();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeQuickPanel();
        setTocDrawerOpen(false);
      }
    });

    document.body.appendChild(trigger);
    document.body.appendChild(panel);
    syncQuickPanelState();
  }

  function syncQuickPanelState() {
    const amoledBtn = document.getElementById('wf-sidebar-amoled-btn');
    if (amoledBtn) {
      amoledBtn.textContent = currentSettings.theme === 'oled' ? 'Light' : 'AMOLED';
    }
    const hdrAmoled = document.getElementById('wf-hdr-amoled-btn');
    if (hdrAmoled) {
      hdrAmoled.classList.toggle('wf-hdr-active', currentSettings.theme === 'oled');
      hdrAmoled.textContent = currentSettings.theme === 'oled' ? '● AMOLED' : '☾ AMOLED';
    }
    const panel = document.getElementById(QUICK_PANEL_ID);
    if (!panel) return;
    panel.querySelectorAll('[data-wf-action="theme"]').forEach((btn) => {
      btn.classList.toggle('wf-selected', btn.dataset.wfValue === currentSettings.theme);
    });
    panel.querySelectorAll('[data-wf-action="width"]').forEach((btn) => {
      btn.classList.toggle('wf-selected', btn.dataset.wfValue === currentSettings.width);
    });
    const sizeVal = document.getElementById('wf-qp-size-val');
    if (sizeVal) sizeVal.textContent = currentSettings.fontSize + 'px';
  }

  function buildHeaderActions() {
    if (document.getElementById(HEADER_ACTIONS_ID)) return;
    const header = document.querySelector('.vector-header') || document.getElementById('mw-head');
    if (!header) return;

    const actions = document.createElement('div');
    actions.id = HEADER_ACTIONS_ID;

    const amoledBtn = document.createElement('button');
    amoledBtn.type = 'button';
    amoledBtn.id = 'wf-hdr-amoled-btn';
    amoledBtn.className = 'wf-hdr-btn';
    amoledBtn.title = 'Toggle AMOLED Black theme';
    amoledBtn.textContent = currentSettings.theme === 'oled' ? '● AMOLED' : '☾ AMOLED';
    amoledBtn.addEventListener('click', () => {
      const next = currentSettings.theme === 'oled' ? 'light' : 'oled';
      updateSettingFromPage({ theme: next });
    });

    const styleBtn = document.createElement('button');
    styleBtn.type = 'button';
    styleBtn.className = 'wf-hdr-btn';
    styleBtn.title = 'Reading & Typography Controls';
    styleBtn.textContent = 'Aa';
    styleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const panel = document.getElementById(QUICK_PANEL_ID);
      if (panel) {
        panel.classList.toggle('wf-open');
        syncQuickPanelState();
      }
    });

    const cssBtn = document.createElement('button');
    cssBtn.type = 'button';
    cssBtn.className = 'wf-hdr-btn';
    cssBtn.title = 'Open Custom CSS Studio';
    cssBtn.textContent = 'CSS';
    cssBtn.addEventListener('click', () => {
      if (typeof browser !== 'undefined' && browser.runtime && browser.runtime.sendMessage) {
        browser.runtime.sendMessage({ type: 'WIKIFOLIO_OPEN_OPTIONS' }).catch(() => {});
      }
    });

    actions.appendChild(amoledBtn);
    actions.appendChild(styleBtn);
    actions.appendChild(cssBtn);
    header.appendChild(actions);

    // Wikiwand-style '/' shortcut to focus Wikipedia search
    document.addEventListener('keydown', (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return;
      const searchInput = document.getElementById('searchInput');
      if (searchInput) {
        e.preventDefault();
        searchInput.focus();
      }
    });
  }

  function buildCitationPopovers() {
    if (document.getElementById(CITE_POPOVER_ID)) return;
    const contentRoot = document.getElementById('mw-content-text');
    if (!contentRoot) return;

    const pop = document.createElement('div');
    pop.id = CITE_POPOVER_ID;
    const tag = document.createElement('span');
    tag.className = 'wf-cite-tag';
    const body = document.createElement('div');
    pop.appendChild(tag);
    pop.appendChild(body);
    document.body.appendChild(pop);

    contentRoot.addEventListener('mouseover', (e) => {
      if (!document.documentElement.classList.contains('wf-active')) return;
      const refLink = e.target.closest('sup.reference a[href^="#"]');
      if (!refLink) return;
      const targetId = decodeURIComponent(refLink.getAttribute('href').slice(1));
      const note = document.getElementById(targetId);
      if (!note) return;

      tag.textContent = 'Reference ' + refLink.textContent.trim();
      body.textContent = note.textContent.trim().slice(0, 320);

      const rect = refLink.getBoundingClientRect();
      pop.classList.add('wf-open');
      const popRect = pop.getBoundingClientRect();
      const left = Math.min(window.innerWidth - popRect.width - 16, Math.max(16, rect.left - popRect.width / 2 + rect.width / 2));
      const top = Math.max(16, rect.top - popRect.height - 10);
      pop.style.left = left + 'px';
      pop.style.top = top + 'px';
    });

    contentRoot.addEventListener('mouseout', (e) => {
      if (e.target.closest('sup.reference a[href^="#"]')) {
        pop.classList.remove('wf-open');
      }
    });
  }

  function buildArticleMeta() {
    if (document.getElementById(ARTICLE_META_ID)) return;
    const heading = document.getElementById('firstHeading');
    const content = document.querySelector('#mw-content-text .mw-parser-output');
    if (!heading || !content) return;

    const text = (content.innerText || content.textContent || '').trim();
    const words = text ? text.split(/\s+/).length : 0;
    const mins = Math.max(1, Math.round(words / 220));

    const meta = document.createElement('div');
    meta.id = ARTICLE_META_ID;

    const pill = document.createElement('span');
    pill.className = 'wf-meta-pill';
    pill.textContent = `${mins} min read`;

    const sep = document.createElement('span');
    sep.textContent = `· ${words.toLocaleString()} words`;

    meta.appendChild(pill);
    meta.appendChild(sep);
    heading.insertAdjacentElement('afterend', meta);
  }

  function buildLightbox() {
    if (document.getElementById(LIGHTBOX_ID)) return;

    const lb = document.createElement('div');
    lb.id = LIGHTBOX_ID;
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-label', 'Media preview');

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'wf-lb-close';
    closeBtn.setAttribute('aria-label', 'Close media preview');
    closeBtn.textContent = '×';

    const img = document.createElement('img');
    img.alt = '';

    const cap = document.createElement('div');
    cap.className = 'wf-lb-caption';

    lb.appendChild(closeBtn);
    lb.appendChild(img);
    lb.appendChild(cap);
    document.body.appendChild(lb);

    const close = () => lb.classList.remove('wf-open');
    closeBtn.addEventListener('click', close);
    lb.addEventListener('click', (e) => {
      if (e.target === lb) close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') close();
    });

    const contentRoot = document.getElementById('mw-content-text');
    if (!contentRoot) return;
    contentRoot.addEventListener('click', (e) => {
      if (!document.documentElement.classList.contains('wf-active')) return;
      const targetImg = e.target.closest('figure img, .infobox img');
      if (!targetImg || !targetImg.src) return;
      if (targetImg.classList.contains('mwe-math-fallback-image-inline') || targetImg.classList.contains('mwe-math-fallback-image-display')) return;
      e.preventDefault();
      img.src = targetImg.currentSrc || targetImg.src;
      img.alt = targetImg.alt || '';
      const fig = targetImg.closest('figure');
      const figcaption = fig ? fig.querySelector('figcaption') : null;
      cap.textContent = (figcaption ? figcaption.textContent.trim() : '') || targetImg.alt || '';
      lb.classList.add('wf-open');
    });
  }

  function initDomEnhancements() {
    if (domInitialized) return;
    domInitialized = true;
    wrapWikitables();
    buildHeaderActions();
    buildArticleMeta();
    buildStickyToc();
    buildFloatingTrigger();
    buildLightbox();
    buildCitationPopovers();
    applySettingsToRoot(currentSettings);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDomEnhancements, { once: true });
  } else {
    initDomEnhancements();
  }
})();
