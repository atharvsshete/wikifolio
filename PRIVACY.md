# WikiFolio Privacy Policy

**Last updated:** December 25, 2026

WikiFolio is built to run **100% locally** inside your browser with zero data collection.

## Data Collected

**None.** WikiFolio does not collect, transmit, store remotely, or share any personal information, browsing history, reading activity, telemetry, analytics, or crash reports.

## Network Requests

WikiFolio makes **zero external network requests** and performs **zero redirects**. It applies CSS and DOM layout enhancements directly to `https://*.wikipedia.org/*` pages already loaded by your browser.

## Local Storage

WikiFolio stores the following data strictly on your device using Firefox's `browser.storage.local` (and a synchronous same-origin cache in `localStorage` on Wikipedia to prevent a flash of unstyled content):

- Your appearance preferences (theme, heading/body fonts, font size, line height, reading column width, cover visibility, rounding, and Quiet Chrome settings).
- Your optional custom CSS rules written in the Custom CSS Studio.
- Optional per-article scroll-position bookmarks you explicitly save.

This data never leaves your browser and is removed automatically if you clear extension storage or uninstall WikiFolio.

## Permissions Used

- `storage`: Saves your local theme, typography, bookmark, and custom CSS preferences.
- `https://*.wikipedia.org/*`: Applies WikiFolio's reader layout and custom CSS directly on Wikipedia pages.

## Contact

Questions or issues can be reported at: https://github.com/atharvsshete/wikifolio/issues
