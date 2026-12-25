#!/usr/bin/env python3
"""
Automated isolated Firefox E2E verification for WikiFolio using geckodriver.
Zero external Python dependencies (uses stdlib urllib + http.server + subprocess).
"""

import base64
import functools
import http.server
import json
import re
import shutil
import socket
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXT_DIR = ROOT / "extension"
DIST_ZIP = ROOT / "dist" / "wikifolio.zip"
REVIEW_DIR = ROOT / "review"
GECKODRIVER = ROOT / ".test/geckodriver"
if not GECKODRIVER.exists():
    GECKODRIVER = Path("/tmp/geckodriver-0.37.1")
EXT_ID = "wikifolio@atharvsshete.github.io"


def find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def parse_rgb(color_str: str):
    m = re.match(r"rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)", color_str or "")
    if not m:
        raise ValueError(f"Cannot parse color: {color_str!r}")
    return tuple(int(m.group(i)) for i in (1, 2, 3))


def rel_luminance(rgb):
    def chan(c):
        v = c / 255.0
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4

    r, g, b = rgb
    return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b)


def contrast_ratio(c1: str, c2: str) -> float:
    l1 = rel_luminance(parse_rgb(c1))
    l2 = rel_luminance(parse_rgb(c2))
    hi, lo = max(l1, l2), min(l1, l2)
    return (hi + 0.05) / (lo + 0.05)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


class WebDriverClient:
    def __init__(self, base_url: str):
        self.base_url = base_url.rstrip("/")
        self.session_id = None

    def _req(self, method: str, path: str, body=None):
        url = self.base_url + path
        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {"Content-Type": "application/json"} if data is not None else {}
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"WebDriver {method} {path} failed ({e.code}): {err_body}") from e

    def create_session(self, capabilities: dict):
        res = self._req("POST", "/session", {"capabilities": capabilities})
        val = res["value"]
        self.session_id = val["sessionId"]
        return val

    def delete_session(self):
        if self.session_id:
            try:
                self._req("DELETE", f"/session/{self.session_id}")
            except Exception:
                pass
            self.session_id = None

    def install_addon(self, path: Path, temporary: bool = True) -> str:
        res = self._req(
            "POST",
            f"/session/{self.session_id}/moz/addon/install",
            {"path": str(path), "temporary": temporary},
        )
        return res["value"]

    def uninstall_addon(self, addon_id: str):
        self._req(
            "POST",
            f"/session/{self.session_id}/moz/addon/uninstall",
            {"id": addon_id},
        )

    def set_window_rect(self, width: int, height: int):
        self._req(
            "POST",
            f"/session/{self.session_id}/window/rect",
            {"width": width, "height": height},
        )

    def get(self, url: str):
        self._req("POST", f"/session/{self.session_id}/url", {"url": url})

    def refresh(self):
        self._req("POST", f"/session/{self.session_id}/refresh", {})

    def get_window_handle(self) -> str:
        return self._req("GET", f"/session/{self.session_id}/window")["value"]

    def get_window_handles(self) -> list:
        return self._req("GET", f"/session/{self.session_id}/window/handles")["value"]

    def switch_to_window(self, handle: str):
        self._req("POST", f"/session/{self.session_id}/window", {"handle": handle})

    def execute_script(self, script: str, args=None):
        res = self._req(
            "POST",
            f"/session/{self.session_id}/execute/sync",
            {"script": script, "args": args or []},
        )
        return res["value"]

    def screenshot(self, out_path: Path):
        res = self._req("GET", f"/session/{self.session_id}/screenshot")
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(base64.b64decode(res["value"]))


TEST_BRIDGE_JS = """
// Test-only harness bridge (never included in production extension/)
document.addEventListener('wf-test-save-settings', (e) => {
  const detail = e.detail ? JSON.parse(e.detail) : {};
  globalThis.WikiFolioSettings.saveSettings(detail);
});
"""


def build_test_addon_zip(dest_zip: Path):
    """Create a test-only addon zip matching http://127.0.0.1/tests/* with a storage test bridge."""
    with tempfile.TemporaryDirectory() as tmp:
        tmp_ext = Path(tmp) / "ext"
        shutil.copytree(EXT_DIR, tmp_ext)
        manifest_path = tmp_ext / "manifest.json"
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest["permissions"] = list(set(manifest["permissions"] + ["http://127.0.0.1/*"]))
        manifest["content_scripts"][0]["all_frames"] = True
        manifest["content_scripts"][0]["matches"] = [
            "https://*.wikipedia.org/*",
            "http://127.0.0.1/tests/*",
        ]
        manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

        content_js = tmp_ext / "content" / "content.js"
        content_js.write_text(content_js.read_text(encoding="utf-8") + "\n" + TEST_BRIDGE_JS, encoding="utf-8")

        with zipfile.ZipFile(dest_zip, "w", zipfile.ZIP_DEFLATED) as zf:
            for file in tmp_ext.rglob("*"):
                if file.is_file():
                    zf.write(file, file.relative_to(tmp_ext))


def wait_for(predicate, timeout=6.0, interval=0.1, desc="condition"):
    deadline = time.time() + timeout
    last_val = None
    while time.time() < deadline:
        last_val = predicate()
        if last_val:
            return last_val
        time.sleep(interval)
    raise AssertionError(f"Timed out waiting for {desc} (last={last_val!r})")


def save_settings_via_extension(driver: WebDriverClient, partial: dict):
    driver.execute_script(
        "document.dispatchEvent(new CustomEvent('wf-test-save-settings', { detail: arguments[0] }));",
        [json.dumps(partial)],
    )


def run_tests():
    if not GECKODRIVER.exists():
        raise FileNotFoundError(f"geckodriver not found at {GECKODRIVER}")
    if not DIST_ZIP.exists():
        raise FileNotFoundError(f"Production zip not found at {DIST_ZIP}; run scripts/build.sh first")

    REVIEW_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Start local HTTP server rooted at repo root so /tests/* and /extension/* are reachable
    http_port = find_free_port()
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", http_port), handler)
    http_thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    http_thread.start()

    # 2. Start geckodriver
    gd_port = find_free_port()
    gd_proc = subprocess.Popen(
        [str(GECKODRIVER), "--host", "127.0.0.1", "--port", str(gd_port)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
    )

    driver = WebDriverClient(f"http://127.0.0.1:{gd_port}")
    results = []

    def record(name, detail=""):
        results.append((name, detail))
        print(f"  [PASS] {name}" + (f" — {detail}" if detail else ""))

    try:
        wait_for(
            lambda: _check_gd(f"http://127.0.0.1:{gd_port}/status"),
            timeout=10.0,
            desc="geckodriver /status",
        )

        # Create isolated headless Firefox session (no personal profile touched)
        caps = {
            "alwaysMatch": {
                "browserName": "firefox",
                "moz:firefoxOptions": {
                    "args": ["-headless"],
                    "prefs": {
                        "ui.systemUsesDarkTheme": 0,
                        "layout.css.prefers-color-scheme.content-override": 1,
                    },
                },
            }
        }
        driver.create_session(caps)
        driver.set_window_rect(1280, 900)

        # Test 0: Verify production dist/wikifolio.zip installs cleanly in Firefox
        prod_id = driver.install_addon(DIST_ZIP, temporary=True)
        assert prod_id == EXT_ID, f"Unexpected addon id: {prod_id}"
        driver.uninstall_addon(prod_id)
        record("Production dist/wikifolio.zip install", f"installed & verified id={prod_id}")

        with tempfile.TemporaryDirectory() as tmp_dir:
            test_zip = Path(tmp_dir) / "wikifolio-test.zip"
            build_test_addon_zip(test_zip)
            installed_id = driver.install_addon(test_zip, temporary=True)
            assert installed_id == EXT_ID

            wiki_url = f"http://127.0.0.1:{http_port}/tests/fixture-vector2022.html"
            legacy_url = f"http://127.0.0.1:{http_port}/tests/fixture-vector-legacy.html"
            popup_preview_url = f"http://127.0.0.1:{http_port}/extension/popup/popup.html"
            options_preview_url = f"http://127.0.0.1:{http_port}/extension/options/options.html"

            # Open Wikipedia Vector 2022 fixture
            wiki_handle = driver.get_window_handle()
            driver.get(wiki_url.replace("vector2022", "cover"))
            wait_for(lambda: driver.execute_script("return document.querySelector('#wf-cover')?.width === 1280;"), desc="decoded cover")
            assert driver.execute_script("return document.querySelectorAll('#wf-related a').length === 3")
            for theme in ["light", "nature", "oled"]:
                save_settings_via_extension(driver, {"theme": theme})
                wait_for(lambda: driver.execute_script("return document.documentElement.dataset.wfTheme") == theme)
                if theme == "nature":
                    driver.execute_script("document.getElementById('wf-floating-trigger').click()")
                driver.screenshot(REVIEW_DIR / f"reader-{theme}.png")
                driver.execute_script("document.body.click()")
            driver.execute_script("document.querySelector('[data-setting=cover][value=hide]').click()")
            wait_for(lambda: driver.execute_script("return !document.querySelector('#wf-cover').offsetWidth"))
            driver.execute_script("document.querySelector('#wf-quick-panel > button').click()")
            wait_for(lambda: driver.execute_script("return document.querySelector('#wf-cover').offsetWidth === 764"))
            assert driver.execute_script("return performance.getEntriesByType('resource').filter(r=>r.name.includes('andromeda.jpg')).length === 1")
            assert driver.execute_script("""
                const toggle = document.querySelector('#wf-toc-sidebar [aria-expanded]');
                toggle.click();
                const visible = document.querySelector('.wf-toc-level-3').offsetHeight > 0;
                toggle.click();
                document.querySelector('#wf-rail [title^="Find"]').click();
                const field = document.querySelector('#wf-find input');
                field.value = 'naked eye';
                field.dispatchEvent(new Event('input'));
                return visible && document.querySelectorAll('#wf-find button').length === 1;
            """)
            record("Local cover, related links, themes and reset")
            driver.get(wiki_url)

            # Test 1: document_start activation, editorial layout, sticky ToC, floating Aa
            info = wait_for(
                lambda: driver.execute_script(
                    """
                    const html = document.documentElement;
                    const toc = document.getElementById('wf-toc-sidebar');
                    const trigger = document.getElementById('wf-floating-trigger');
                    if (!html.classList.contains('wf-active') || !toc || !trigger) return null;
                    return {
                      theme: html.dataset.wfTheme,
                      tocCount: toc.querySelectorAll('.wf-toc-link').length,
                      triggerVisible: getComputedStyle(trigger).display !== 'none',
                      tocVisible: getComputedStyle(toc).display !== 'none',
                      hasTableWrapper: document.querySelectorAll('.wf-table-scroll').length,
                      overflow: html.scrollWidth - html.clientWidth
                    };
                    """
                ),
                desc="WikiFolio content script activation",
            )
            assert info["tocCount"] >= 6, f"Expected >=6 ToC links, got {info['tocCount']}"
            assert info["triggerVisible"], "Typography toolbar trigger should be visible"
            assert info["tocVisible"], "Sticky ToC should be visible on 1280px desktop"
            assert info["hasTableWrapper"] >= 1, "Wikitable should be wrapped in .wf-table-scroll"
            assert info["overflow"] <= 0, f"Initial desktop overflow: {info['overflow']}px"
            record("Vector 2022 activation & DOM enhancements", f"tocLinks={info['tocCount']}, theme={info['theme']}, overflow={info['overflow']}px")

            assert driver.execute_script("""
                const menus = document.querySelector('#wf-rail [title^="Show Wikipedia"]');
                const search = document.querySelector('#searchInput');
                const hidden = !search.offsetWidth;
                menus.click();
                const visible = search.offsetWidth > 0;
                menus.click();
                return hidden && visible && !search.offsetWidth;
            """)
            driver.execute_script("document.querySelector('#wf-rail [title^=Save]').click()")
            wait_for(lambda: driver.execute_script("return !!document.querySelector('#wf-rail [aria-pressed=true]')"))
            driver.refresh()
            wait_for(lambda: driver.execute_script("return !!document.querySelector('#wf-rail [aria-pressed=true]')"))
            driver.execute_script("document.querySelector('#wf-rail [aria-pressed=true]').click()")
            wait_for(lambda: driver.execute_script("return !!document.querySelector('#wf-rail [aria-pressed=false]')"))
            record("Native menus, local bookmark persistence and removal")

            # Test the reading panel and options page launch via background.js
            before_handles = set(driver.get_window_handles())
            driver.execute_script(
                """
                document.getElementById('wf-floating-trigger').click();
                const panel = document.getElementById('wf-quick-panel');
                if (!panel.classList.contains('wf-open')) throw new Error('Quick panel did not open');
                document.querySelector("#wf-rail [title='Custom CSS']").click();
                """
            )
            new_tab = wait_for(
                lambda: next((h for h in driver.get_window_handles() if h not in before_handles), None),
                desc="Options studio tab opened via reading panel -> background.js",
            )
            assert new_tab is not None
            driver.switch_to_window(wiki_handle)
            record("Typography toolbar quick panel & openOptionsPage", "opened options tab cleanly")

            # Test 2: All themes + Contrast + Dark Math Inversion + Screenshots
            themes_to_test = [
                ("light", False, REVIEW_DIR / "desktop-light.png"),
                ("sepia", False, REVIEW_DIR / "desktop-sepia.png"),
                ("sage", False, None),
                ("nature", True, None),
                ("slate", True, REVIEW_DIR / "desktop-dark-slate.png"),
                ("oled", True, REVIEW_DIR / "desktop-oled.png"),
                ("system", False, None),
            ]
            for theme_id, expect_dark, shot_path in themes_to_test:
                save_settings_via_extension(driver, {"theme": theme_id})
                expected_resolved = "light" if theme_id == "system" else theme_id
                style_info = wait_for(
                    lambda: driver.execute_script(
                        """
                        const html = document.documentElement;
                        if (html.dataset.wfTheme !== arguments[0]) return null;
                        const body = getComputedStyle(document.body);
                        const infobox = getComputedStyle(document.querySelector('.infobox'));
                        const mathImg = getComputedStyle(document.querySelector('.mwe-math-fallback-image-display'));
                        return {
                          bg: body.backgroundColor,
                          fg: body.color,
                          isDark: html.classList.contains('wf-dark'),
                          infoboxBg: infobox.backgroundColor,
                          mathFilter: mathImg.filter
                        };
                        """,
                        [expected_resolved],
                    ),
                    desc=f"theme {theme_id} applied",
                )
                cr = contrast_ratio(style_info["bg"], style_info["fg"])
                assert cr >= 7.0, f"Low contrast for {theme_id}: {cr:.2f} ({style_info})"
                assert style_info["isDark"] == expect_dark, f"Dark flag mismatch for {theme_id}"
                if expect_dark:
                    assert "invert" in style_info["mathFilter"], f"Math invert missing in {theme_id}: {style_info['mathFilter']}"
                if theme_id == "oled":
                    assert style_info["bg"] == "rgb(0, 0, 0)", f"AMOLED body bg not pure black: {style_info['bg']}"
                    assert style_info["infoboxBg"] == "rgb(0, 0, 0)", f"AMOLED infobox surface not pure black: {style_info['infoboxBg']}"
                if shot_path:
                    time.sleep(0.15)
                    driver.screenshot(shot_path)
                record(f"Theme '{theme_id}'", f"contrast={cr:.1f}:1, dark={expect_dark}")

            # Test 3: Typography (Font family, Font size, Line height) & Reading Width
            save_settings_via_extension(
                driver,
                {"theme": "light", "fontFamily": "sans", "fontSize": 21, "lineHeight": 1.9, "width": "wide"},
            )
            typo = wait_for(
                lambda: driver.execute_script(
                    """
                    const html = document.documentElement;
                    if (html.dataset.wfFont !== 'sans' || html.dataset.wfWidth !== 'wide') return null;
                    const cs = getComputedStyle(document.querySelector('.mw-parser-output'));
                    return {
                      fontSize: cs.fontSize,
                      lineHeight: cs.lineHeight,
                      wfWidth: getComputedStyle(html).getPropertyValue('--wf-width').trim(),
                      overflow: html.scrollWidth - html.clientWidth
                    };
                    """
                ),
                desc="typography & width update",
            )
            assert typo["fontSize"] == "21px", f"Expected 21px, got {typo['fontSize']}"
            assert typo["wfWidth"] == "920px", f"Expected 920px, got {typo['wfWidth']}"
            assert typo["overflow"] <= 0, f"Desktop wide overflow: {typo['overflow']}px"
            record("Typography & width controls", f"fontSize={typo['fontSize']}, width={typo['wfWidth']}, overflow={typo['overflow']}px")

            # Test Narrow width too, then restore editorial defaults
            save_settings_via_extension(
                driver,
                {"fontFamily": "serif", "fontSize": 18, "lineHeight": 1.72, "width": "medium"},
            )
            wait_for(
                lambda: driver.execute_script("return document.documentElement.dataset.wfWidth === 'medium';"),
                desc="restore medium width",
            )

            # Test 4: Sticky ToC Scroll-Spy Active Tracking
            driver.execute_script(
                "document.getElementById('History').scrollIntoView({ behavior: 'instant', block: 'start' });"
            )
            active_target = wait_for(
                lambda: driver.execute_script(
                    """
                    const active = document.querySelector('#wf-toc-sidebar .wf-toc-link.wf-toc-active');
                    return active ? active.dataset.wfTarget : null;
                    """
                ),
                desc="ToC scroll-spy active section",
            )
            assert active_target in ("History", "Solvay_Conferences", "Applications"), f"Unexpected active ToC section: {active_target}"
            driver.execute_script("window.scrollTo(0, 0);")
            record("Sticky ToC scroll-spy", f"active section tracked: #{active_target}")

            # Test 5: Quiet Chrome & Instant Enable/Disable Toggle
            quiet_state = driver.execute_script(
                """
                return {
                  siteNotice: getComputedStyle(document.getElementById('siteNotice')).display,
                  ambox: getComputedStyle(document.querySelector('.ambox')).display,
                  editOpacity: getComputedStyle(document.querySelector('.mw-editsection')).opacity
                };
                """
            )
            assert quiet_state["siteNotice"] == "none"
            assert quiet_state["ambox"] == "none"
            assert quiet_state["editOpacity"] == "0"

            save_settings_via_extension(driver, {"quietChrome": False})
            noisy_state = wait_for(
                lambda: driver.execute_script(
                    """
                    const d = getComputedStyle(document.getElementById('siteNotice')).display;
                    return d !== 'none' ? d : null;
                    """
                ),
                desc="Quiet Chrome disabled",
            )
            assert noisy_state != "none"

            # Re-enable Quiet Chrome, then test Master Enable/Disable toggle
            save_settings_via_extension(driver, {"quietChrome": True, "enabled": False})
            wait_for(
                lambda: driver.execute_script(
                    "return !document.documentElement.classList.contains('wf-active') && getComputedStyle(document.getElementById('wf-toc-sidebar')).display === 'none';"
                ),
                desc="WikiFolio instant disable",
            )

            save_settings_via_extension(driver, {"enabled": True})
            wait_for(
                lambda: driver.execute_script("return document.documentElement.classList.contains('wf-active');"),
                desc="WikiFolio instant re-enable",
            )
            record("Quiet Chrome & instant Enable/Disable", "verified toggle off/on cleanly")

            # Test 6: Custom CSS Injection & Persistence Across Reloads
            sample_css = "html.wf-active {\n  --wf-accent: #e11d48;\n}\nhtml.wf-active #firstHeading {\n  letter-spacing: 0.03em !important;\n}\n"
            save_settings_via_extension(driver, {"customCss": sample_css})
            custom_link_color = wait_for(
                lambda: driver.execute_script(
                    """
                    const a = document.querySelector('#mw-content-text a');
                    const c = getComputedStyle(a).color;
                    return c === 'rgb(225, 29, 72)' ? c : null;
                    """
                ),
                desc="Custom CSS live injection",
            )
            # Reload page and verify persistence from browser.storage.local (and zero-FOUC cache)
            driver.refresh()
            persisted_color = wait_for(
                lambda: driver.execute_script(
                    """
                    const styleEl = document.getElementById('wf-custom-css');
                    const a = document.querySelector('#mw-content-text a');
                    if (!styleEl || !styleEl.textContent.includes('#e11d48') || !a) return null;
                    const c = getComputedStyle(a).color;
                    return c === 'rgb(225, 29, 72)' ? c : null;
                    """
                ),
                desc="Custom CSS persistence across reload",
            )
            assert custom_link_color == persisted_color == "rgb(225, 29, 72)"

            # Cleanly reset custom CSS
            save_settings_via_extension(driver, {"customCss": ""})
            wait_for(
                lambda: driver.execute_script(
                    "const el = document.getElementById('wf-custom-css'); return !el || el.textContent === '';"
                ),
                desc="Custom CSS reset",
            )
            record("Custom CSS injection & reload persistence", "verified live update + persistence across reload + reset")

            # Test 7: Mobile 460px Zero Horizontal Overflow & Collapsible ToC Drawer
            # Firefox enforces a 500px minimum desktop window. Use a real 460px subframe.
            driver.set_window_rect(640, 980)
            driver.get("about:blank")
            frame = driver.execute_script("""
                const frame = document.createElement('iframe');
                frame.style.cssText = 'width:460px;height:844px;border:none';
                frame.src = arguments[0];
                document.body.append(frame);
                return frame;
            """, [wiki_url])
            driver._req("POST", f"/session/{driver.session_id}/frame", {"id": frame})
            wait_for(lambda: driver.execute_script("return !!document.getElementById('wf-toc-mobile-btn')"))
            mobile_check = driver.execute_script(
                """
                const html = document.documentElement;
                const mobileBtn = document.getElementById('wf-toc-mobile-btn');
                return {
                  clientWidth: html.clientWidth,
                  scrollWidth: html.scrollWidth,
                  overflow: html.scrollWidth - html.clientWidth,
                  mobileBtnVisible: getComputedStyle(mobileBtn).display !== 'none'
                };
                """
            )
            assert mobile_check["clientWidth"] == 460, mobile_check
            assert mobile_check["overflow"] <= 0, f"Mobile horizontal overflow: {mobile_check}"
            assert mobile_check["mobileBtnVisible"], "Mobile ToC drawer button should be visible at 460px"
            driver._req("POST", f"/session/{driver.session_id}/frame", {"id": None})
            frame_id = frame["element-6066-11e4-a52e-4f735466cecf"]
            shot = driver._req("GET", f"/session/{driver.session_id}/element/{frame_id}/screenshot")
            (REVIEW_DIR / "mobile-460px.png").write_bytes(base64.b64decode(shot["value"]))
            driver._req("POST", f"/session/{driver.session_id}/frame", {"id": frame})

            # Verify opening & closing mobile ToC drawer
            driver.execute_script("document.getElementById('wf-toc-mobile-btn').click();")
            assert driver.execute_script("return document.getElementById('wf-toc-sidebar').classList.contains('wf-toc-drawer-open');")
            driver.execute_script("document.querySelector('#wf-toc-sidebar .wf-toc-close').click();")
            record("Mobile 460px layout & collapsible ToC", f"scrollWidth={mobile_check['scrollWidth']}, clientWidth={mobile_check['clientWidth']}, overflow={mobile_check['overflow']}px")

            driver._req("POST", f"/session/{driver.session_id}/frame", {"id": None})
            # Test 8: Vector Legacy Fixture Compatibility
            driver.set_window_rect(1280, 900)
            driver.get(legacy_url)
            legacy_check = wait_for(
                lambda: driver.execute_script(
                    """
                    const html = document.documentElement;
                    if (!html.classList.contains('wf-active')) return null;
                    const toc = document.getElementById('wf-toc-sidebar');
                    if (!toc) return null;
                    return {
                      tocLinks: toc.querySelectorAll('.wf-toc-link').length,
                      panelHidden: getComputedStyle(document.getElementById('mw-panel')).display === 'none',
                      legacyTocHidden: getComputedStyle(document.getElementById('toc')).display === 'none',
                      overflow: html.scrollWidth - html.clientWidth
                    };
                    """
                ),
                desc="Vector Legacy compatibility",
            )
            assert legacy_check["tocLinks"] >= 4
            assert legacy_check["panelHidden"] and legacy_check["legacyTocHidden"]
            assert legacy_check["overflow"] <= 0
            record("Vector Legacy fixture compatibility", f"tocLinks={legacy_check['tocLinks']}, overflow={legacy_check['overflow']}px")

            # Test 9: Popup UI & Custom CSS Studio UI verification + Screenshots
            driver.set_window_rect(420, 780)
            driver.get(popup_preview_url)
            wait_for(
                lambda: driver.execute_script("return document.querySelectorAll('[data-theme]').length === 7;"),
                desc="Popup UI render",
            )
            time.sleep(0.15)
            driver.screenshot(REVIEW_DIR / "popup.png")

            driver.set_window_rect(1280, 900)
            driver.get(options_preview_url)
            wait_for(
                lambda: driver.execute_script("return document.querySelectorAll('.var-chip').length >= 10;"),
                desc="Custom CSS Studio render",
            )
            driver.execute_script(
                """
                document.querySelector('.snippet-btn').click();
                """
            )
            editor_val = driver.execute_script("return document.getElementById('css-editor').value;")
            assert "--wf-accent" in editor_val, "Starter snippet should insert CSS into editor"
            time.sleep(0.15)
            driver.screenshot(REVIEW_DIR / "options-custom-css.png")
            record("Popup & Custom CSS Studio UI", "verified controls, variable chips, snippets, and captured screenshots")

        print(f"\nAll {len(results)} isolated Firefox E2E tests PASSED.")
    finally:
        driver.delete_session()
        gd_proc.terminate()
        try:
            gd_proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            gd_proc.kill()
        httpd.shutdown()


def _check_gd(url: str) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=2) as r:
            return r.status == 200
    except Exception:
        return False


if __name__ == "__main__":
    run_tests()
