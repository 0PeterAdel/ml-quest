#!/usr/bin/env python3
"""
Playwright Mobile & Responsive Verification Suite for NEURAL VANGUARD (ML Quest).
Verifies layout, visibility, zero clipping, compact HUDs, touch controls, and full
gameplay flows across mobile portrait, small Android, mobile landscape, and desktop.
"""

import argparse
import http.server
import json
import os
import socketserver
import sys
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT_DIR / "dist"
BUNDLE_NAME = "Neural-Vanguard-ML-RTX.html"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST_DIR), **kwargs)

    def log_message(self, format, *args):
        pass


def start_server():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


AUDIT_JS = """
() => {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const docOverflow = document.documentElement.scrollWidth - vw;
  const overflows = [];

  const els = Array.from(document.querySelectorAll(
    'button, a, input, select, textarea, h1, h2, h3, .title-card, .modal-card, .battle-hud-top, .action-pill, .strike-deck, .top-strip, .relic-bar'
  ));
  for (const el of els) {
    const st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') continue;
    // Skip elements scrolled horizontally inside intentional overflow-x scrollers
    const inHScroll = el.closest('.strike-tools, .relic-scroll, .top-strip-right, .pt-table-wrap');
    if (inHScroll) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.right > vw + 2) {
      overflows.push({
        side: 'right',
        tag: el.tagName,
        cls: String(el.className || ''),
        text: (el.innerText || '').slice(0, 35).replace(/\\s+/g, ' '),
        right: Math.round(r.right),
        vw
      });
    }
    if (r.left < -2) {
      overflows.push({
        side: 'left',
        tag: el.tagName,
        cls: String(el.className || ''),
        text: (el.innerText || '').slice(0, 35).replace(/\\s+/g, ' '),
        left: Math.round(r.left)
      });
    }
  }

  const visibleCount = (sel) => Array.from(document.querySelectorAll(sel)).filter((el) => {
    const st = window.getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0;
  }).length;

  const rectOf = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      left: Math.round(r.left),
      right: Math.round(r.right),
      width: Math.round(r.width),
      height: Math.round(r.height),
    };
  };

  const firstInput = document.querySelector('input.input, select.input, textarea.input');
  const inputFontSize = firstInput ? parseFloat(window.getComputedStyle(firstInput).fontSize) : null;

  return {
    vw,
    vh,
    docOverflow,
    overflows,
    visibleEngageBtns: visibleCount('[data-act="engage"]'),
    visibleDashBtns: visibleCount('[data-act="dash"]'),
    titleH1: rectOf('.title-card h1'),
    titleCard: rectOf('.title-card'),
    firstSectorCard: rectOf('.sector-card'),
    relicBar: rectOf('.relic-bar'),
    topHud: rectOf('.battle-hud-top'),
    actionPill: rectOf('.action-pill'),
    strikeDeck: rectOf('.strike-deck'),
    strikeTools: rectOf('.strike-tools'),
    qStem: rectOf('.q-stem'),
    anchorPanel: rectOf('.anchor-panel'),
    nextBtn: rectOf('[data-act="next"]'),
    modalCard: rectOf('.modal-card'),
    inputFontSize,
    arenaStage: window.__NEURAL_VANGUARD__?.getArenaStage ? window.__NEURAL_VANGUARD__.getArenaStage() : null,
  };
}
"""


def find_chromium():
    for candidate in ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"]:
        if os.path.exists(candidate):
            return candidate
    return None


def main():
    parser = argparse.ArgumentParser(description="Verify NEURAL VANGUARD mobile UI with Playwright")
    parser.add_argument("--screenshots", type=str, default="", help="Directory to save screenshots")
    parser.add_argument("--url", type=str, default="", help="Optional remote URL to test instead of local dist/")
    args = parser.parse_args()

    out_dir = Path(args.screenshots) if args.screenshots else None
    if out_dir:
        out_dir.mkdir(parents=True, exist_ok=True)

    httpd = None
    if args.url:
        target_url = args.url
    else:
        bundle_path = DIST_DIR / BUNDLE_NAME
        if not bundle_path.exists():
            print(f"ERROR: {bundle_path} not found. Run `npm run build:rtx` first.", file=sys.stderr)
            sys.exit(1)
        httpd, port = start_server()
        target_url = f"http://127.0.0.1:{port}/{BUNDLE_NAME}"

    viewports = [
        ("iphone_14", 390, 844, True),
        ("iphone_se", 375, 667, True),
        ("small_android", 360, 640, True),
        ("mobile_landscape", 844, 390, True),
        ("desktop", 1280, 800, False),
    ]

    failures = []
    report = {}

    def check(cond, msg):
        if not cond:
            failures.append(msg)
            print(f"  [FAIL] {msg}", flush=True)

    def assert_strike_arena_visible(m, label, name, w, h, is_mobile):
        if not is_mobile:
            return
        hud = m["topHud"]
        deck = m["strikeDeck"]
        arena = m["arenaStage"]
        check(hud is not None and deck is not None and arena is not None, f"{name}/{label}: missing hud/deck/arena")
        if not (hud and deck and arena):
            return
        if h <= 500 and w >= 560:
            # Landscape split-screen: left >= 40% width is pure live arena
            open_w = deck["left"]
            check(open_w >= int(w * 0.40), f"{name}/{label}: landscape arena width {open_w}px < 40% of {w}px")
            check(
                16 <= arena["player"]["x"] <= open_w - 16 and 16 <= arena["enemy"]["x"] <= open_w - 16,
                f"{name}/{label}: ships outside left arena (open_w={open_w}, p={arena['player']}, e={arena['enemy']})",
            )
            check(
                arena["player"]["y"] >= hud["bottom"] + 15 and arena["enemy"]["y"] >= hud["bottom"] + 15,
                f"{name}/{label}: ships under top HUD (hud.bottom={hud['bottom']}, p={arena['player']}, e={arena['enemy']})",
            )
        else:
            # Portrait mobile RPG split: top >= 34% height below single-row HUD is pure live arena
            open_h = deck["top"] - hud["bottom"]
            check(hud["height"] <= 54, f"{name}/{label}: top HUD too tall ({hud['height']}px > 54px)")
            check(open_h >= int(h * 0.34), f"{name}/{label}: open live arena height {open_h}px < 34% of {h}px")
            check(
                hud["bottom"] + 15 <= arena["player"]["y"] <= deck["top"] - 20,
                f"{name}/{label}: player ship obscured (hud.bottom={hud['bottom']}, deck.top={deck['top']}, p={arena['player']})",
            )
            check(
                hud["bottom"] + 15 <= arena["enemy"]["y"] <= deck["top"] - 20,
                f"{name}/{label}: enemy ship obscured (hud.bottom={hud['bottom']}, deck.top={deck['top']}, e={arena['enemy']})",
            )

    def snap(page, name, label):
        if out_dir and name in ("iphone_14", "small_android", "mobile_landscape", "desktop"):
            page.screenshot(path=str(out_dir / f"{name}_{label}.png"))

    exe = find_chromium()
    launch_kwargs = {
        "headless": True,
        "args": ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    }
    if exe:
        launch_kwargs["executable_path"] = exe

    with sync_playwright() as p:
        browser = p.chromium.launch(**launch_kwargs)
        for name, w, h, is_mobile in viewports:
            print(f"=== Testing {name} ({w}x{h}) ===", flush=True)
            ctx = browser.new_context(
                viewport={"width": w, "height": h},
                device_scale_factor=1,
                is_mobile=is_mobile,
                has_touch=is_mobile,
            )
            page = ctx.new_page()
            page.set_default_timeout(20000)
            page_errors = []
            page.on("pageerror", lambda err: page_errors.append(str(err)))

            page.goto(target_url, wait_until="domcontentloaded")
            page.wait_for_timeout(300)

            vp_data = {"screens": {}}

            # 1. Intro
            m = page.evaluate(AUDIT_JS)
            vp_data["screens"]["01_intro"] = m
            check(m["docOverflow"] <= 0, f"{name}/intro: docOverflow={m['docOverflow']}")
            check(len(m["overflows"]) == 0, f"{name}/intro: overflows={m['overflows']}")
            snap(page, name, "01_intro")

            # 2. Title
            page.evaluate("() => document.querySelector('[data-act=\"skip-intro\"]')?.click()")
            page.wait_for_timeout(250)
            m = page.evaluate(AUDIT_JS)
            vp_data["screens"]["02_title"] = m
            check(m["docOverflow"] <= 0, f"{name}/title: docOverflow={m['docOverflow']}")
            check(len(m["overflows"]) == 0, f"{name}/title: overflows={m['overflows']}")
            check(m["titleH1"] and m["titleH1"]["top"] >= 0, f"{name}/title: H1 clipped at top ({m['titleH1']})")
            check(m["titleCard"] and m["titleCard"]["top"] >= 0, f"{name}/title: card clipped at top ({m['titleCard']})")
            snap(page, name, "02_title")

            # 3. Overworld
            page.locator('[data-act="overworld"]').click()
            page.wait_for_timeout(250)
            m = page.evaluate(AUDIT_JS)
            vp_data["screens"]["03_overworld"] = m
            check(m["docOverflow"] <= 0, f"{name}/overworld: docOverflow={m['docOverflow']}")
            check(len(m["overflows"]) == 0, f"{name}/overworld: overflows={m['overflows']}")
            if is_mobile and h >= 600:
                check(
                    m["firstSectorCard"] and m["firstSectorCard"]["top"] < h - 80,
                    f"{name}/overworld: Sector 1 not visible above fold ({m['firstSectorCard']})",
                )
                check(
                    m["relicBar"] and m["relicBar"]["height"] <= 64,
                    f"{name}/overworld: relic bar too tall ({m['relicBar']})",
                )
            snap(page, name, "03_overworld")

            # 4. Codex Modal
            page.locator('[data-act="codex"]').click()
            page.wait_for_timeout(250)
            m = page.evaluate(AUDIT_JS)
            vp_data["screens"]["04_codex"] = m
            check(m["docOverflow"] <= 0, f"{name}/codex: docOverflow={m['docOverflow']}")
            check(len(m["overflows"]) == 0, f"{name}/codex: overflows={m['overflows']}")
            if is_mobile and w <= 768:
                check(m["inputFontSize"] >= 16, f"{name}/codex: input font-size {m['inputFontSize']} < 16px (iOS zoom risk)")
            snap(page, name, "04_codex")
            page.locator('[data-act="close-codex"]').click()
            page.wait_for_timeout(200)

            # 5. Battle Action Mode
            page.locator(".sector-card").first.click()
            page.wait_for_timeout(350)
            m = page.evaluate(AUDIT_JS)
            vp_data["screens"]["05_battle_action"] = m
            check(m["docOverflow"] <= 0, f"{name}/action: docOverflow={m['docOverflow']}")
            check(len(m["overflows"]) == 0, f"{name}/action: overflows={m['overflows']}")
            check(m["visibleEngageBtns"] == 1, f"{name}/action: expected 1 Strike button, got {m['visibleEngageBtns']}")
            if is_mobile:
                check(m["visibleDashBtns"] == 1, f"{name}/action: expected 1 Dash button on mobile, got {m['visibleDashBtns']}")
                check(
                    m["topHud"] and m["topHud"]["height"] <= 54,
                    f"{name}/action: topHud too tall ({m['topHud']['height']}px > 54px)",
                )
            # Verify Dash & Freeze work without error
            if m["visibleDashBtns"] == 1:
                page.locator('[data-act="dash"]').click()
            page.locator('[data-act="postpone"]').click()
            page.wait_for_timeout(150)
            snap(page, name, "05_battle_action")

            # 6. Battle Strike Mode (MCQ)
            page.locator('[data-act="engage"]').click()
            page.wait_for_timeout(300)
            m = page.evaluate(AUDIT_JS)
            vp_data["screens"]["06_battle_strike"] = m
            check(m["docOverflow"] <= 0, f"{name}/strike: docOverflow={m['docOverflow']}")
            check(len(m["overflows"]) == 0, f"{name}/strike: overflows={m['overflows']}")
            check(m["qStem"] and m["qStem"]["top"] >= 0 and m["qStem"]["bottom"] <= h, f"{name}/strike: qStem clipped ({m['qStem']})")
            if is_mobile:
                check(
                    m["strikeTools"] and m["strikeTools"]["height"] <= 52,
                    f"{name}/strike: strikeTools wrapped too tall ({m['strikeTools']})",
                )
            assert_strike_arena_visible(m, "strike", name, w, h, is_mobile)
            snap(page, name, "06_battle_strike")

            # 7. Battle Strike Feedback Anchor
            page.locator(".opt-btn").first.click()
            page.wait_for_timeout(350)
            m = page.evaluate(AUDIT_JS)
            vp_data["screens"]["07_battle_feedback"] = m
            check(m["docOverflow"] <= 0, f"{name}/feedback: docOverflow={m['docOverflow']}")
            check(len(m["overflows"]) == 0, f"{name}/feedback: overflows={m['overflows']}")
            check(m["anchorPanel"] is not None, f"{name}/feedback: anchorPanel missing")
            check(
                m["nextBtn"] and m["nextBtn"]["bottom"] <= h + 2,
                f"{name}/feedback: Next button not scrolled into view ({m['nextBtn']} vs vh={h})",
            )
            assert_strike_arena_visible(m, "feedback", name, w, h, is_mobile)
            snap(page, name, "07_battle_feedback")

            # 8. Written Recall Question (Q#112 -> duel:111) via Codex
            page.locator('[data-act="overworld"]').click()
            page.wait_for_timeout(200)
            page.locator('[data-act="codex"]').click()
            page.wait_for_timeout(200)
            page.fill("#codex-search", "learning rate")
            page.wait_for_timeout(200)
            page.locator('.codex-item summary').filter(has_text="#112").first.click()
            page.wait_for_timeout(150)
            page.locator('[data-act="duel:111"]').click()
            page.wait_for_timeout(250)
            page.locator('[data-act="engage"]').click()
            page.wait_for_timeout(250)
            m = page.evaluate(AUDIT_JS)
            vp_data["screens"]["08_written"] = m
            check(m["docOverflow"] <= 0, f"{name}/written: docOverflow={m['docOverflow']}")
            check(len(m["overflows"]) == 0, f"{name}/written: overflows={m['overflows']}")
            assert_strike_arena_visible(m, "written", name, w, h, is_mobile)
            snap(page, name, "08_written")

            # 9. PlayTennis Final Boss (Q#113 -> duel:112) + Solve -> Debrief
            page.locator('[data-act="overworld"]').click()
            page.wait_for_timeout(200)
            page.locator('[data-act="codex"]').click()
            page.wait_for_timeout(200)
            page.fill("#codex-search", "Use Naive Bayes to classify")
            page.wait_for_timeout(200)
            page.locator('.codex-item summary').first.click()
            page.wait_for_timeout(150)
            page.locator('[data-act="duel:112"]').click()
            page.wait_for_timeout(250)
            page.locator('[data-act="engage"]').click()
            page.wait_for_timeout(250)
            m = page.evaluate(AUDIT_JS)
            vp_data["screens"]["09_playtennis"] = m
            check(m["docOverflow"] <= 0, f"{name}/playtennis: docOverflow={m['docOverflow']}")
            check(len(m["overflows"]) == 0, f"{name}/playtennis: overflows={m['overflows']}")
            if is_mobile and w <= 768:
                check(m["inputFontSize"] >= 16, f"{name}/playtennis: input font-size {m['inputFontSize']} < 16px")
            assert_strike_arena_visible(m, "playtennis", name, w, h, is_mobile)
            snap(page, name, "09_playtennis")

            # Solve PlayTennis Boss -> Debrief modal
            page.fill("#pt-yes", "0.00529")
            page.fill("#pt-no", "0.02057")
            page.fill("#pt-pct", "79.54")
            page.select_option("#pt-label", "No")
            page.locator('[data-act="submit-pt"]').click()
            page.wait_for_timeout(350)
            page.locator('[data-act="next"]').click()
            page.wait_for_timeout(300)
            m = page.evaluate(AUDIT_JS)
            vp_data["screens"]["10_debrief"] = m
            check(m["docOverflow"] <= 0, f"{name}/debrief: docOverflow={m['docOverflow']}")
            check(len(m["overflows"]) == 0, f"{name}/debrief: overflows={m['overflows']}")
            check(m["modalCard"] is not None, f"{name}/debrief: modalCard missing")
            snap(page, name, "10_debrief")

            check(len(page_errors) == 0, f"{name}: JS page errors={page_errors}")
            vp_data["errors"] = page_errors
            report[name] = vp_data
            ctx.close()
            print(f"  Completed {name} (errors: {len(page_errors)})", flush=True)

        browser.close()

    if httpd:
        httpd.shutdown()

    if out_dir:
        (out_dir / "report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False))

    if failures:
        print(f"\nMOBILE VERIFICATION FAILED ({len(failures)} issues):", file=sys.stderr)
        for f in failures:
            print(f"  - {f}", file=sys.stderr)
        sys.exit(1)

    print("\nALL MOBILE & RESPONSIVE CHECKS PASSED ACROSS ALL 5 VIEWPORTS!", flush=True)


if __name__ == "__main__":
    main()
