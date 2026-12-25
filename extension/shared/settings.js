(function (root) {
  'use strict';

  const STORAGE_KEY = 'wikifolio_settings';
  const CACHE_KEY = 'wf_settings_cache_v1';

  const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    theme: 'system', // system | light | sepia | sage | slate | oled
    headingFont: 'serif',
    corners: 'rounded',
    cover: 'show',
    links: 'underline',
    articles: 'pics',
    fontFamily: 'serif', // serif | sans | humanist | mono
    fontSize: 15, // 14..24
    lineHeight: 1.44, // 1.35..2.1
    width: 'medium', // narrow | medium | wide
    showToc: true,
    quietChrome: true,
    floatingTrigger: true,
    customCss: ''
  });

  const THEMES = Object.freeze({
    light: {
      id: 'light',
      label: 'Crisp Light',
      isDark: false,
      swatchBg: '#eff3f8',
      swatchSurface: '#f4f6f9',
      swatchFg: '#1e293b',
      swatchAccent: '#1d4ed8',
      vars: {
        '--wf-bg': '#eff3f8',
        '--wf-surface': '#eff3f8',
        '--wf-surface-alt': '#e2e8f1',
        '--wf-fg': '#191d24',
        '--wf-fg-muted': '#59677d',
        '--wf-heading': '#191d24',
        '--wf-accent': '#2563eb',
        '--wf-accent-hover': '#1d4ed8',
        '--wf-accent-soft': 'rgba(37, 99, 235, 0.08)',
        '--wf-border': '#d3dce8',
        '--wf-shadow': '0 2px 12px rgba(15, 23, 42, 0.04)',
        '--wf-code-bg': '#f4f6f8',
        '--wf-quote-bg': '#f9fafb'
      }
    },
    sepia: {
      id: 'sepia',
      label: 'Warm Sepia',
      isDark: false,
      swatchBg: '#f7f1e3',
      swatchSurface: '#efe6d2',
      swatchFg: '#3b2f24',
      swatchAccent: '#9a4b1f',
      vars: {
        '--wf-bg': '#f7f1e3',
        '--wf-surface': '#efe6d2',
        '--wf-surface-alt': '#e7dbc3',
        '--wf-fg': '#3b2f24',
        '--wf-fg-muted': '#6b5947',
        '--wf-heading': '#241a12',
        '--wf-accent': '#9a4b1f',
        '--wf-accent-hover': '#7c3813',
        '--wf-accent-soft': 'rgba(154, 75, 31, 0.11)',
        '--wf-border': '#dfd2b8',
        '--wf-shadow': '0 4px 20px rgba(59, 47, 36, 0.06)',
        '--wf-code-bg': '#eae0cb',
        '--wf-quote-bg': '#f1e9d7'
      }
    },
    sage: {
      id: 'sage',
      label: 'Soft Sage',
      isDark: false,
      swatchBg: '#eef3ee',
      swatchSurface: '#e2ebe3',
      swatchFg: '#1f2e24',
      swatchAccent: '#1f6e4a',
      vars: {
        '--wf-bg': '#eef3ee',
        '--wf-surface': '#e3ece4',
        '--wf-surface-alt': '#d8e4da',
        '--wf-fg': '#1f2e24',
        '--wf-fg-muted': '#4c6253',
        '--wf-heading': '#102016',
        '--wf-accent': '#1f6e4a',
        '--wf-accent-hover': '#165337',
        '--wf-accent-soft': 'rgba(31, 110, 74, 0.11)',
        '--wf-border': '#cad9cc',
        '--wf-shadow': '0 4px 20px rgba(16, 32, 22, 0.05)',
        '--wf-code-bg': '#dde7de',
        '--wf-quote-bg': '#e5eee6'
      }
    },
    nature: {
      id: 'nature',
      label: 'Nature',
      isDark: true,
      swatchBg: '#2e2924',
      swatchSurface: '#2e2924',
      swatchFg: '#faf7f3',
      swatchAccent: '#e8ba87',
      vars: {
        '--wf-bg': '#2e2924',
        '--wf-surface': '#2e2924',
        '--wf-surface-alt': '#484038',
        '--wf-fg': '#faf7f3',
        '--wf-fg-muted': '#c2b9b0',
        '--wf-heading': '#faf7f3',
        '--wf-accent': '#e8ba87',
        '--wf-accent-hover': '#fddab5',
        '--wf-accent-soft': 'rgba(96, 165, 250, 0.14)',
        '--wf-border': '#564b40',
        '--wf-shadow': '0 6px 24px rgba(0, 0, 0, 0.35)',
        '--wf-code-bg': '#413a33',
        '--wf-quote-bg': '#39312a'
      }
    },
    slate: {
      id: 'slate',
      label: 'Slate Dark',
      isDark: true,
      swatchBg: '#141923',
      swatchSurface: '#1c2331',
      swatchFg: '#dce3ee',
      swatchAccent: '#60a5fa',
      vars: {
        '--wf-bg': '#141923',
        '--wf-surface': '#1c2331',
        '--wf-surface-alt': '#242d3f',
        '--wf-fg': '#dce3ee',
        '--wf-fg-muted': '#96a5bc',
        '--wf-heading': '#f3f6fb',
        '--wf-accent': '#60a5fa',
        '--wf-accent-hover': '#93c5fd',
        '--wf-accent-soft': 'rgba(96, 165, 250, 0.14)',
        '--wf-border': '#2b3548',
        '--wf-shadow': '0 6px 24px rgba(0, 0, 0, 0.35)',
        '--wf-code-bg': '#1e2636',
        '--wf-quote-bg': '#19202d'
      }
    },
    oled: {
      id: 'oled',
      label: 'AMOLED Black',
      isDark: true,
      swatchBg: '#000000',
      swatchSurface: '#000000',
      swatchFg: '#e5e7eb',
      swatchAccent: '#7dd3fc',
      vars: {
        '--wf-bg': '#000000',
        '--wf-surface': '#000000',
        '--wf-surface-alt': '#0a0a0a',
        '--wf-fg': '#e5e7eb',
        '--wf-fg-muted': '#9ca3af',
        '--wf-heading': '#ffffff',
        '--wf-accent': '#7dd3fc',
        '--wf-accent-hover': '#bae6fd',
        '--wf-accent-soft': 'rgba(125, 211, 252, 0.14)',
        '--wf-border': '#222222',
        '--wf-shadow': 'none',
        '--wf-code-bg': '#080808',
        '--wf-quote-bg': '#000000'
      }
    }
  });

  const FONT_PRESETS = Object.freeze({
    serif: {
      id: 'serif',
      label: 'Editorial Serif',
      body: "'Noto Serif', 'Newsreader', 'Charter', 'Iowan Old Style', 'Georgia', serif",
      heading: "'Noto Serif', 'Newsreader', 'Charter', 'Iowan Old Style', 'Georgia', serif"
    },
    sans: {
      id: 'sans',
      label: 'Modern Sans',
      body: "'Inter', 'SF Pro Text', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Roboto, sans-serif",
      heading: "'Inter', 'SF Pro Display', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Roboto, sans-serif"
    },
    humanist: {
      id: 'humanist',
      label: 'Humanist',
      body: "'Atkinson Hyperlegible', 'Optima', 'Candara', 'Noto Sans', sans-serif",
      heading: "'Charter', 'Iowan Old Style', 'Georgia', serif"
    },
    mono: {
      id: 'mono',
      label: 'Monospace',
      body: "'JetBrains Mono', 'Fira Code', 'SFMono-Regular', Consolas, monospace",
      heading: "'JetBrains Mono', 'Fira Code', 'SFMono-Regular', Consolas, monospace"
    }
  });

  const WIDTH_PRESETS = Object.freeze({
    narrow: { id: 'narrow', label: 'Narrow', value: '640px' },
    medium: { id: 'medium', label: 'Medium', value: '700px' },
    wide: { id: 'wide', label: 'Wide', value: '920px' }
  });

  const CSS_VARIABLES_DOC = Object.freeze([
    { name: '--wf-bg', desc: 'Page background color' },
    { name: '--wf-surface', desc: 'Cards, infoboxes, tables & sidebar surface' },
    { name: '--wf-surface-alt', desc: 'Alternating table rows & secondary blocks' },
    { name: '--wf-fg', desc: 'Primary body text color' },
    { name: '--wf-fg-muted', desc: 'Captions, metadata & secondary text' },
    { name: '--wf-heading', desc: 'Article & section headings color' },
    { name: '--wf-accent', desc: 'Links & active highlights' },
    { name: '--wf-accent-soft', desc: 'Soft tinted pill background' },
    { name: '--wf-border', desc: 'Subtle divider & card border color' },
    { name: '--wf-width', desc: 'Reading column max-width (e.g. 760px)' },
    { name: '--wf-font-body', desc: 'Body typography font stack' },
    { name: '--wf-font-heading', desc: 'Heading typography font stack' },
    { name: '--wf-font-size', desc: 'Base body font size (e.g. 18px)' },
    { name: '--wf-line-height', desc: 'Base body line height (e.g. 1.72)' },
    { name: '--wf-toc-width', desc: 'Sticky Table of Contents sidebar width' }
  ]);

  function clamp(value, min, max, fallback) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, num));
  }

  function sanitizeSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const validThemes = ['system', ...Object.keys(THEMES)];
    const validFonts = Object.keys(FONT_PRESETS);
    const validWidths = Object.keys(WIDTH_PRESETS);

    const rawTheme = src.theme === 'amoled' ? 'oled' : src.theme;
    return {
      enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_SETTINGS.enabled,
      theme: validThemes.includes(rawTheme) ? rawTheme : DEFAULT_SETTINGS.theme,
      headingFont: validFonts.includes(src.headingFont) ? src.headingFont : 'serif',
      corners: src.corners === 'square' ? 'square' : 'rounded',
      cover: src.cover === 'hide' ? 'hide' : 'show',
      links: src.links === 'color' ? 'color' : 'underline',
      articles: ['full', 'pics', 'text'].includes(src.articles) ? src.articles : 'pics',
      fontFamily: validFonts.includes(src.fontFamily) ? src.fontFamily : DEFAULT_SETTINGS.fontFamily,
      fontSize: Math.round(clamp(src.fontSize, 14, 24, DEFAULT_SETTINGS.fontSize)),
      lineHeight: Math.round(clamp(src.lineHeight, 1.35, 2.1, DEFAULT_SETTINGS.lineHeight) * 100) / 100,
      width: validWidths.includes(src.width) ? src.width : DEFAULT_SETTINGS.width,
      showToc: typeof src.showToc === 'boolean' ? src.showToc : DEFAULT_SETTINGS.showToc,
      quietChrome: typeof src.quietChrome === 'boolean' ? src.quietChrome : DEFAULT_SETTINGS.quietChrome,
      floatingTrigger: typeof src.floatingTrigger === 'boolean' ? src.floatingTrigger : DEFAULT_SETTINGS.floatingTrigger,
      customCss: typeof src.customCss === 'string' ? src.customCss : DEFAULT_SETTINGS.customCss
    };
  }

  function resolveThemeId(themeSetting, prefersDark) {
    if (themeSetting === 'system') {
      return prefersDark ? 'slate' : 'light';
    }
    return THEMES[themeSetting] ? themeSetting : 'light';
  }

  function buildCssVariables(settings, prefersDark) {
    const resolvedId = resolveThemeId(settings.theme, prefersDark);
    const theme = THEMES[resolvedId] || THEMES.light;
    const font = FONT_PRESETS[settings.fontFamily] || FONT_PRESETS.serif;
    const width = WIDTH_PRESETS[settings.width] || WIDTH_PRESETS.medium;

    return {
      resolvedThemeId: resolvedId,
      isDark: theme.isDark,
      vars: Object.assign({}, theme.vars, {
        '--wf-width': width.value,
        '--wf-font-body': font.body,
        '--wf-font-heading': FONT_PRESETS[settings.headingFont].heading,
        '--wf-font-size': settings.fontSize + 'px',
        '--wf-line-height': String(settings.lineHeight),
        '--wf-toc-width': '252px',
        '--wf-radius': settings.corners === 'rounded' ? '22px' : '5px',
        '--wf-accent': settings.links === 'underline' ? theme.vars['--wf-fg'] : theme.vars['--wf-accent']
      })
    };
  }

  async function loadSettings() {
    if (typeof browser !== 'undefined' && browser.storage && browser.storage.local) {
      const result = await browser.storage.local.get(STORAGE_KEY);
      return sanitizeSettings(result[STORAGE_KEY]);
    }
    return sanitizeSettings(DEFAULT_SETTINGS);
  }

  async function saveSettings(partialOrFull) {
    const current = await loadSettings();
    const next = sanitizeSettings(Object.assign({}, current, partialOrFull));
    if (typeof browser !== 'undefined' && browser.storage && browser.storage.local) {
      await browser.storage.local.set({ [STORAGE_KEY]: next });
    }
    return next;
  }

  root.WikiFolioSettings = Object.freeze({
    STORAGE_KEY,
    CACHE_KEY,
    DEFAULT_SETTINGS,
    THEMES,
    FONT_PRESETS,
    WIDTH_PRESETS,
    CSS_VARIABLES_DOC,
    sanitizeSettings,
    resolveThemeId,
    buildCssVariables,
    loadSettings,
    saveSettings
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);
