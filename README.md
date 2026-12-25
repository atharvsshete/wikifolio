<img src="extension/icons/icon.svg" width="64" height="64" alt="WikiFolio">

# WikiFolio

**WikiFolio** is a clean, private, 100% local Wikiwand-inspired editorial reading experience and Custom CSS Studio for Wikipedia on **Firefox** and **Zen Browser** (Manifest V2).

- **Zero tracking, zero analytics, zero external requests, zero redirects** — styles `https://*.wikipedia.org/*` directly in place.
- **No Flash of Unstyled Content (FOUC)** — base styles and cached theme/typography variables are applied synchronously at `document_start`.
- **Minimal permissions** — only `storage` and `https://*.wikipedia.org/*`, with `data_collection_permissions: { required: ["none"] }`.

## Features

1. **Editorial Magazine Layout (Vector 2022 & Vector Legacy)**
   - Centered, comfortable reading column with refined typography and generous spacing.
   - Sticky left **Table of Contents** with expandable subsections and active section tracking (collapses into a clean slide-over drawer on narrow viewports).
   - Card-styled `.infobox`, scrollable `.wikitable` tables, editorial blockquotes, figures/captions, and reference sections.
   - **Quiet Chrome** mode tucks away noisy banners (`#siteNotice`, `.ambox`) and reveals `[edit]` links cleanly on heading hover.

2. **Themes & Typography Controls**
   - **6 Themes + System OS Sync**: System, Crisp Light, Warm Sepia, Soft Sage, Nature, Slate Dark, and **AMOLED Black** (true `#000000` background and surfaces) — with high-contrast styling for text, links, infoboxes, tables, navboxes, and automatic dark-theme inversion for Wikipedia math formula images.
   - **Typography & Layout**: Editorial Serif, Modern Sans, Humanist, and Monospace presets; Font Size (`14px`–`24px`), Line Height (`1.35`–`2.10`), and Reading Column Width (Narrow / Medium / Wide).
   - Press **T** on the right toolbar to choose heading and body fonts independently, adjust sizing, show or hide the cover, and control rounding, links and related articles. Use **Reset to defaults** to apply the new reader defaults to an existing installation.
   - The cover and related cards reuse images and links on the current page. Articles without a suitable photo open with the title. The extension does not fetch high-resolution replacements, AI answers, translations or remote previews.
   - Use **/** to find text in this article. The bookmark saves the current scroll position in local extension storage for that article. Click again to return and clear it. **W** reveals Wikipedia’s own menus and search. Following links or using native search still uses Wikipedia normally.

3. **Custom CSS Studio**
   - Built-in Custom CSS editor (quick editor in the popup + full studio on the options page) with live preview on open Wikipedia tabs, persistence in `browser.storage.local`, `.css` import/export, starter snippets, and clean CSS custom properties (`--wf-bg`, `--wf-fg`, `--wf-accent`, `--wf-surface`, `--wf-width`, `--wf-font-body`, etc.).

## Building & Installing

### Build the extension package
```bash
bash scripts/build.sh
```
This validates `extension/manifest.json` and produces `dist/wikifolio.zip`.

### Load temporarily in Firefox or Zen
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and select `extension/manifest.json` (or `dist/wikifolio.zip`).
3. Visit any `https://*.wikipedia.org/*` article.

## Running Automated Isolated Firefox Tests

```bash
python3 tests/run_firefox_tests.py
```

Place geckodriver in `.test/geckodriver` or `/tmp/geckodriver-0.37.1`. The cover fixture uses [NASA/JPL-Caltech GALEX image PIA04921](https://images-assets.nasa.gov/image/PIA04921/PIA04921~medium.jpg) and is excluded from the extension package.

The test suite launches an isolated headless Firefox instance via geckodriver against local Vector 2022 and Vector Legacy Wikipedia fixtures, verifies themes, contrast, typography, width controls, sticky ToC scroll-spy, instant enable/disable, custom CSS persistence across reloads, and zero horizontal overflow at desktop (`1280px`) and mobile (`460px`) widths, and captures review screenshots in `review/`.

## Interactive preview

Open [the self-contained preview](review/reader-preview.html) in a browser to try the reader with the local Andromeda fixture. Select **T** to change the theme. Preview settings last only until reload. The preview omits the extension-only CSS editor and Wikipedia menus. The [embedded version](review/reader-frame.html) is sized for a narrow pane. Both previews are snapshots and are excluded from the Firefox package.
