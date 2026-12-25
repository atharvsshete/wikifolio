<img src="extension/icons/icon.svg" width="64" height="64" alt="WikiFolio">

# WikiFolio

**WikiFolio** is a clean, private, 100% local editorial reading experience and Custom CSS Studio for Wikipedia on **Firefox** and **Zen Browser** (Manifest V2).

- **Zero tracking, zero analytics, zero external requests, zero redirects** — styles `https://*.wikipedia.org/*` directly in place.
- **No Flash of Unstyled Content (FOUC)** — base styles and cached theme/typography variables are applied synchronously at `document_start`.
- **Minimal permissions** — only `storage` and `https://*.wikipedia.org/*`, with `data_collection_permissions: { required: ["none"] }`.

## Features

1. **Editorial Magazine Layout (Vector 2022 & Vector Legacy)**
   - Centered, comfortable reading column with refined typography, large rounded article covers (reusing images already loaded on the page), and generous spacing.
   - Sticky left **Table of Contents** with expandable subsections and active section tracking (collapses into a clean slide-over drawer on narrow viewports).
   - Card-styled `.infobox`, scrollable `.wikitable` tables, editorial blockquotes, figures/captions, instant local citation hover popovers, local media lightbox, and clean reference sections.
   - **Quiet Chrome** mode tucks away noisy banners (`#siteNotice`, `.ambox`) and reveals `[edit]` links cleanly on heading hover.

2. **Themes & Typography Controls**
   - **6 Curated Themes + System OS Sync**: System, Crisp Light, Warm Sepia, Soft Sage, Nature Dark, Slate Dark, and **AMOLED Black** (true `#000000` background and surfaces) — with high-contrast styling for text, links, infoboxes, tables, navboxes, and automatic dark-theme inversion for Wikipedia math formula images.
   - **Independent Typography & Layout**: Choose heading and body fonts independently (Editorial Serif, Modern Sans, Humanist, Monospace), adjust font size (`14px`–`24px`), line height (`1.35`–`2.10`), reading column width (Narrow / Medium / Wide), cover visibility, rounding, link styling, and related articles.
   - **Quick Reading Tools**: Press **T** on the right toolbar for appearance controls, **/** to find text locally in the current article, the bookmark icon to save and return to your scroll position in local storage, and **W** to reveal Wikipedia's native menus and search.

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

## Interactive Preview

Open [review/reader-preview.html](review/reader-preview.html) in a browser to try the reader with the local Andromeda fixture. Select **T** to change the theme. Both preview snapshots are excluded from the Firefox package.

## Privacy & License

- **Privacy Policy:** [PRIVACY.md](PRIVACY.md) — WikiFolio collects zero data and makes zero network requests.
- **License:** [MIT License](LICENSE)
