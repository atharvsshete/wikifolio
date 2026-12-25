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

  const LIGHTBOX_ID = 'wf-lightbox';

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
      for (const name of ['links','cover','articles','corners']) root.setAttribute('data-wf-' + name, currentSettings[name]);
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
        'wf-native',
        'wf-active',
        'wf-dark',
        'wf-show-toc',
        'wf-quiet-chrome',
        'wf-floating-trigger',
        'wf-toc-drawer-active'
      );
      delete root.dataset.wfTheme;
      for (const name of ['links','cover','articles','corners']) root.removeAttribute('data-wf-' + name);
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
  // DOM Enhancements (Table scroll wrappers, Sticky ToC + Scroll-Spy, Reading Tools)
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

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'wf-toc-collapse-btn';
    collapseBtn.title = 'Collapse sidebar';
    collapseBtn.setAttribute('aria-label', 'Collapse table of contents sidebar');
    collapseBtn.textContent = '☰';
    collapseBtn.addEventListener('click', () => {
      document.documentElement.classList.add('wf-sidebar-collapsed');
    });

    const header = document.createElement('div');
    header.className = 'wf-toc-header';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'wf-toc-close';
    closeBtn.setAttribute('aria-label', 'Close table of contents');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => setTocDrawerOpen(false));

    header.appendChild(collapseBtn);
    header.appendChild(closeBtn);
    sidebar.appendChild(header);

    const list = document.createElement('ul');
    list.className = 'wf-toc-list';

    tocItems = [];

    // Article title doubles as the jump to the top.
    const firstHeading = document.getElementById('firstHeading');
    if (firstHeading) {
      const topLink = document.createElement('a');
      topLink.className = 'wf-toc-link wf-toc-active';
      topLink.href = '#firstHeading';
      topLink.textContent = firstHeading.textContent.trim();
      topLink.addEventListener('click', (e) => {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setActiveTocItem(0);
        setTocDrawerOpen(false);
      });
      header.insertBefore(topLink, closeBtn);
      tocItems.push({ el: firstHeading, link: topLink, id: 'firstHeading' });
    }

    let parent = null;
    rawHeadings.forEach((heading, idx) => {
      const level = Number(heading.tagName.slice(1)) || 2;
      const id = extractHeadingId(heading, idx + 1);
      const label = extractHeadingText(heading);

      const li = document.createElement('li');
      li.className = 'wf-toc-item wf-toc-level-' + level;

      const link = document.createElement('a');
      link.className = 'wf-toc-link';
      link.href = '#' + encodeURIComponent(id);
      link.dataset.wfTarget = id;

      if (level === 2) parent = {li, children:[]};
      else if (parent) {
        const group = parent;
        if (!group.children.length) {
          group.toggle = button(group.li, 'Toggle subsections', () => {
            const open = group.toggle.getAttribute('aria-expanded') !== 'true';
            group.toggle.setAttribute('aria-expanded', String(open));
            group.children.forEach(child => child.hidden = !open);
          }, '›');
          group.toggle.setAttribute('aria-expanded', 'false');
        }
        group.children.push(li);
        li.hidden = true;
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

    setupScrollSpy();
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

  function updateScrollSpy() {
    if (tocItems.length === 0) return;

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
    while (activeIdx > 0 && tocItems[activeIdx].link.parentElement.hidden) activeIdx--;
    setActiveTocItem(activeIdx);
  }

  function setupScrollSpy() {
    if (tocObserver) {
      tocObserver.disconnect();
      tocObserver = null;
    }

    const scheduleUpdate = () => {
      if (scrollRafPending) return;
      scrollRafPending = true;
      window.requestAnimationFrame(() => {
        scrollRafPending = false;
        updateScrollSpy();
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

    updateScrollSpy();
  }

  // =========================================================================
  // Reading tools and preferences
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

  function element(tag, parent, text) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  }

  function button(parent, label, action, text) {
    const btn = element('button', parent, text);
    btn.type = 'button';
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.addEventListener('click', action);
    return btn;
  }

  function buildFloatingTrigger() {
    const rail = element('nav', document.body);
    rail.id = 'wf-rail';
    rail.setAttribute('aria-label', 'Reading tools');
    const panel = element('div', document.body);
    panel.id = QUICK_PANEL_ID;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Reading preferences');
    const trigger = button(rail, 'Typography and theme', () => {
      panel.classList.toggle('wf-open');
      syncQuickPanelState();
    }, 'T');
    trigger.id = FLOAT_TRIGGER_ID;

    function icon(label, path, action) {
      const btn = button(rail, label, action);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      const shape = document.createElementNS(svg.namespaceURI, 'path');
      shape.setAttribute('d', path);
      svg.append(shape);
      btn.append(svg);
      return btn;
    }

    const search = element('div', document.body);
    search.id = 'wf-find';
    search.hidden = true;
    const input = element('input', search);
    input.type = 'search';
    input.placeholder = 'Find in this article';
    input.setAttribute('aria-label', input.placeholder);
    const results = element('div', search);
    input.addEventListener('input', () => {
      results.replaceChildren();
      const term = input.value.trim().toLocaleLowerCase();
      if (!term) return;
      for (const node of document.querySelectorAll('#mw-content-text :is(h2,h3,h4,p)')) {
        const text = node.textContent.trim();
        const i = text.toLocaleLowerCase().indexOf(term);
        if (i < 0) continue;
        button(results, 'Go to match', () => {
          node.scrollIntoView({block: 'center'});
          search.hidden = true;
          node.animate([{backgroundColor: 'var(--wf-surface-alt)'}, {backgroundColor:'transparent'}], 1600);
        }, text.slice(Math.max(0, i - 30), i + term.length + 70));
        if (results.children.length >= 20) break;
      }
      if (!results.children.length) results.textContent = 'No matches';
    });
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') results.querySelector('button')?.click();
    });
    const find = icon('Find in article (/)', 'M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0 M17 17l5 5', () => {
      search.hidden = !search.hidden;
      if (!search.hidden) input.focus();
    });
    const key = 'position:' + location.origin + location.pathname;
    const bookmark = icon('Save reading position', 'M5 3h14v19l-7-5-7 5Z', async () => {
      if (bookmark.getAttribute('aria-pressed') === 'true') {
        const saved = (await browser.storage.local.get(key))[key];
        if (saved != null) window.scrollTo(0, saved);
        await browser.storage.local.remove(key);
        setBookmark(false);
      } else {
        await browser.storage.local.set({[key]: window.scrollY});
        setBookmark(true);
      }
    });
    function setBookmark(saved) {
      bookmark.setAttribute('aria-pressed', String(saved));
      bookmark.title = saved ? 'Return to saved position and clear' : 'Save reading position';
      bookmark.setAttribute('aria-label', bookmark.title);
    }
    browser.storage.local.get(key).then(data => setBookmark(data[key] != null));
    icon('Custom CSS', 'M10 2h4l1 3 3 1 3 0 1 4-2 2 1 4-3 3-3-1-2 4H9l-1-3-3-1-3-3 1-3-1-4 3-2 3-1Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
      () => browser.runtime.sendMessage({type:'WIKIFOLIO_OPEN_OPTIONS'}));
    button(rail, 'Show Wikipedia menus and search', () => {
      if (document.documentElement.classList.toggle('wf-native')) {
        document.querySelector('.vector-header-container, #mw-head')?.scrollIntoView({block:'start'});
      }
    }, 'W');

    function select(parent, name, title, options) {
      const label = element('label', parent, title);
      const menu = element('select', label);
      menu.dataset.setting = name;
      for (const [id, value] of Object.entries(options)) element('option', menu, value).value = id;
      menu.onchange = () => updateSettingFromPage({[name]:menu.value});
    }
    select(panel, 'theme', 'Themes', {system:'System', ...Object.fromEntries(
      Object.entries(WF.THEMES).map(([id, theme]) => [id,theme.label]))});
    const fonts = element('div', panel);
    const names = {serif:'Serif',sans:'Sans',humanist:'Humanist',mono:'Mono'};
    select(fonts, 'headingFont', 'Heading Fonts', names);
    select(fonts, 'fontFamily', 'Body Fonts', names);
    function segment(name, title, choices) {
      const group = element('section', panel, title);
      const row = element('div', group);
      for (const [id, value] of Object.entries(choices)) {
        const btn = button(row, title + ' ' + value, () => updateSettingFromPage({[name]:id}), value);
        btn.dataset.setting = name;
        btn.value = id;
      }
    }
    segment('width','Article Width',{narrow:'S',medium:'M',wide:'L'});
    segment('fontSize','Font Size',{14:'S',15:'M',18:'L'});
    segment('corners','Border Radius',{rounded:'Rounded',square:'Square'});
    segment('cover','Cover Image',{show:'Show',hide:'Hide'});
    segment('links','Links Style',{underline:'Underline',color:'Color'});
    segment('articles','Articles Style',{full:'Full',pics:'Pics',text:'Text'});
    button(panel, 'Reset reading preferences', () => {
      const defaults = {...WF.DEFAULT_SETTINGS};
      for (const name of ['customCss','enabled','quietChrome','showToc','floatingTrigger']) delete defaults[name];
      updateSettingFromPage(defaults);
    }, 'Reset to defaults');

    document.addEventListener('click', e => {
      if (!panel.contains(e.target) && e.target !== trigger) closeQuickPanel();
      if (!search.contains(e.target) && !find.contains(e.target)) search.hidden = true;
    });
    document.addEventListener('keydown', e => {
      if (!currentSettings.enabled) return;
      if (e.key === 'Escape') {
        closeQuickPanel();
        search.hidden = true;
        setTocDrawerOpen(false);
        document.documentElement.classList.remove('wf-native');
      }
      if (e.key === '/' && currentSettings.floatingTrigger && !e.ctrlKey && !e.metaKey && !e.altKey &&
          !e.target.isContentEditable && !e.target.closest('input,textarea,select')) {
        e.preventDefault();
        search.hidden = true;
        find.click();
      }
    });
  }

  function syncQuickPanelState() {
    const panel = document.getElementById(QUICK_PANEL_ID);
    if (!panel) return;
    for (const node of panel.querySelectorAll('[data-setting]')) {
      const value = String(currentSettings[node.dataset.setting]);
      if (node.tagName === 'SELECT') node.value = value;
      else node.setAttribute('aria-pressed', String(node.value === value));
    }
  }

  // Copy only decoded pixels. Never request another thumbnail or image URL.
  function paint(canvas, img) {
    if (!img.naturalWidth) return;
    canvas.width = Math.min(canvas.closest('#wf-related') ? 100 : 1600, img.naturalWidth);
    canvas.height = Math.round(canvas.width * img.naturalHeight / img.naturalWidth);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  }

  function buildArticleHeader() {
    const title = document.querySelector('#firstHeading');
    const article = document.querySelector('#mw-content-text .mw-parser-output');
    if (!title || !article || document.body.matches('.ns-special, .action-edit, .action-history')) return;
    const header = title.closest('.mw-body-header,.vector-page-titlebar') || title;
    const images = [...article.querySelectorAll('img')].filter(img =>
      !img.closest('.navbox,.ambox,.metadata,.mw-math-element,.sistersitebox') &&
      !/\.(svg|gif)(\.png)?($|\?)/i.test(img.src) && (img.width >= 160 || !img.width));
    const candidates = images.slice(0, 8);
    const cover = document.createElement('canvas');
    cover.id = 'wf-cover';
    cover.setAttribute('aria-hidden','true');
    function chooseCover() {
      const photo = candidates.find(img => img.naturalWidth >= 200 && img.naturalHeight >= 120 &&
        img.naturalWidth / img.naturalHeight >= 0.75 && img.naturalWidth / img.naturalHeight <= 3);
      if (!photo) return;
      paint(cover, photo);
      header.before(cover);
    }
    for (const img of candidates) if (!img.complete) img.addEventListener('load', chooseCover, {once:true});
    chooseCover();

    const description = article.querySelector('.shortdescription')?.textContent.trim();
    if (description) {
      const sub = document.createElement('div');
      sub.id = 'wf-description';
      sub.textContent = description;
      header.after(sub);
    }
    const links = document.createElement('nav');
    links.id = 'wf-related';
    links.setAttribute('aria-label','Related articles');
    const used = new Set();
    for (const link of article.querySelectorAll('p a[href], .hatnote a[href], .infobox a[href]')) {
      if (link.origin !== location.origin || !/^\/wiki\/[^:]+$/.test(link.pathname) ||
          link.pathname === location.pathname || used.has(link.pathname) || !link.textContent.trim() ||
          link.closest('.reference,.new,.mw-file-description')) continue;
      used.add(link.pathname);
      const card = element('a',links);
      card.href = link.href;
      const pic = images.find(img => img.alt && img.alt.toLowerCase().includes(link.textContent.trim().toLowerCase()));
      if (pic) {
        const thumb = element('canvas',card);
        if (pic.complete) paint(thumb,pic);
        else pic.addEventListener('load', () => paint(thumb,pic), {once:true});
      }
      const label = element('span',card,link.textContent.trim());
      if (pic?.alt && pic.alt !== link.textContent.trim()) element('small',label,pic.alt);
      if (used.size === 3) break;
    }
    if (links.children.length) article.before(links);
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

    const img = document.createElement('canvas');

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
      paint(img, targetImg);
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
    buildArticleHeader();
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
