# Mozilla Add-ons (AMO) Store Listing — WikiFolio

Copy-paste ready metadata for submitting [dist/wikifolio.zip](dist/wikifolio.zip) at [addons.mozilla.org/developers](https://addons.mozilla.org/developers/).

## Basic Listing Fields

- **Name:** `WikiFolio`
- **Add-on URL slug:** `wikifolio`
- **Summary (<= 250 chars):**
  > A clean, private, 100% local editorial reader and Custom CSS studio for Wikipedia — featuring curated themes including true pitch-black AMOLED, independent typography controls, sticky table of contents, and zero tracking.
- **Categories:** `Appearance`, `Other` (or `Search Tools` / `Feeds, News & Blogging`)
- **Tags:** `wikipedia`, `reader`, `dark mode`, `amoled`, `custom css`, `typography`, `themes`, `minimal`
- **License:** `MIT License` (included in [LICENSE](LICENSE))
- **Homepage:** `https://github.com/atharvsshete/wikifolio`
- **Support Site:** `https://github.com/atharvsshete/wikifolio/issues`
- **Privacy Policy URL:** `https://github.com/atharvsshete/wikifolio/blob/main/PRIVACY.md`
- **Store Icon (128×128 PNG):** `assets/store-icon-128.png`

## Full Description

WikiFolio transforms Wikipedia (`https://*.wikipedia.org/*`) into a calm, distraction-free editorial reading environment — **100% locally in your browser**, with zero redirects, zero tracking, and zero external requests.

### Highlights
- **Editorial Reading Layout:** Centered reading column, rounded article covers (reusing images already loaded by Wikipedia), seamless Quick Facts infobox cards, scrollable wikitables, local citation hover popovers, and a distraction-free image lightbox.
- **Sticky Table of Contents:** Persistent left-hand outline with smooth scroll-spy active section tracking and collapsible subsections (automatically adapts to a slide-over drawer on narrow screens).
- **Curated Themes + True AMOLED Black:** Choose between System OS Sync, Crisp Light, Warm Sepia, Soft Sage, Nature Dark, Slate Dark, and pure `#000000` AMOLED Black — including automatic dark-theme contrast for Wikipedia math formulas and inline-styled tables.
- **Granular Typography & Layout Controls:** Pick heading and body fonts independently (Serif, Modern Sans, Humanist, Monospace), fine-tune font size, line height, reading width, cover display, Quiet Chrome (hides noisy banners and reveals `[edit]` links on hover), and instant one-click enable/disable.
- **Built-in Custom CSS Studio:** Write, live-preview, import, and export custom CSS rules using clean CSS custom properties (`--wf-bg`, `--wf-fg`, `--wf-accent`, `--wf-surface`, `--wf-width`, and more).
- **Private by Design:** Requires only `storage` and `https://*.wikipedia.org/*`, with `data_collection_permissions: { required: ["none"] }`.

## Notes for Mozilla Reviewers

- **No build step / no obfuscation:** All JavaScript, CSS, and HTML files inside `dist/wikifolio.zip` are plain, unminified, human-readable source files identical to `extension/` in the repository.
- **Zero external requests:** The extension never calls `fetch`/`XMLHttpRequest` or loads remote assets. Article covers, citation popovers, and related links strictly reuse DOM elements already present on the loaded Wikipedia page.
- **Permissions justification:**
  - `storage`: Persists user theme/typography preferences, optional custom CSS, and optional local scroll bookmarks in `browser.storage.local`.
  - `https://*.wikipedia.org/*`: Injects `content/wikifolio.css`, `shared/settings.js`, and `content/content.js` at `document_start` to style Wikipedia articles without a flash of unstyled content.
- **How to test:** Visit any `https://en.wikipedia.org/wiki/...` article. Click the **T** icon on the right toolbar (or the WikiFolio toolbar popup) to switch themes (including AMOLED), change fonts/width, toggle Quiet Chrome, or open the Custom CSS Studio.

## Ready-to-Upload Screenshots

Upload these verified Firefox screenshots from `review/`:
1. `review/reader-oled.png` — True pitch-black AMOLED theme with article cover & right toolbar
2. `review/reader-light.png` — Crisp Light editorial reader layout
3. `review/reader-nature.png` — Nature Dark theme
4. `review/popup.png` — Minimalist toolbar popup controls
5. `review/options-custom-css.png` — Custom CSS Studio with live preview & CSS variable chips
6. `review/mobile-460px.png` — Responsive narrow-viewport layout
