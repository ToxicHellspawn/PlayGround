#!/usr/bin/env bash
set -euo pipefail

cd "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

: "${CAPTURE_URL:?Set CAPTURE_URL to the preview URL}"
: "${CAPTURE_DIR:?Set CAPTURE_DIR for screenshots}"

mkdir -p "$CAPTURE_DIR"

NODE_PATH_DIR="$HOME/.local/share/omgithub-playwright"
CAPTURE_URL="$CAPTURE_URL" CAPTURE_DIR="$CAPTURE_DIR" NODE_PATH_DIR="$NODE_PATH_DIR" /usr/bin/time -p node <<'NODE'
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const runtime = process.env.NODE_PATH_DIR;
const requirePlaywright = createRequire(path.join(runtime, 'package.json'));
const { chromium } = requirePlaywright('playwright');

const url = process.env.CAPTURE_URL;
const output = process.env.CAPTURE_DIR;
let browser;
let exitCode = 0;

function transient(error) {
  error.exitCode = 75;
  throw error;
}

(async () => {
  try {
    const configPath = path.join(runtime, process.platform === 'darwin' ? 'metal.json' : 'linux.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (process.platform === 'linux') {
      const displayFile = path.join(runtime, 'display');
      process.env.DISPLAY ||= ':' + fs.readFileSync(displayFile, 'utf8').trim();
    }

    browser = await chromium.launch({ ...config.browser.launchOptions, timeout: 30000 }).catch(transient);

    for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
      const page = await browser.newPage({ viewport: { width, height } }).catch(transient);
      page.setDefaultTimeout(30000);

      let response;
      try {
        response = await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 });
      } catch (error) {
        if (error.name === 'TimeoutError' || /net::|navigation|ERR_|timeout/i.test(error.message)) {
          transient(error);
        }
        throw error;
      }

      if (!response) throw Object.assign(new Error('No navigation response'), { exitCode: 75 });
      if (!response.ok()) {
        const code = response.status();
        throw Object.assign(new Error(`HTTP ${code} loading ${url}`), {
          exitCode: [408, 429, 500, 502, 503, 504].includes(code) ? 75 : 1
        });
      }

      await page.locator('body').waitFor({ state: 'visible', timeout: 30000 });
      await page.waitForFunction(() => document.fonts?.status === 'loaded', null, { timeout: 30000 });
      await page.waitForTimeout(1500);

      const appVisible = await page.locator('#app').isVisible().catch(() => false);
      if (!appVisible) throw new Error('Rendered app shell #app is not visible');

      const screenshotPath = path.join(output, `final-${name}.png`);
      await page.screenshot({ path: screenshotPath, fullPage: true, timeout: 30000 });
      console.log(`Captured ${name}: ${screenshotPath}`);
      await page.close();
    }
  } catch (error) {
    console.error(error?.stack || error);
    exitCode = Number.isInteger(error?.exitCode) ? error.exitCode : 1;
  } finally {
    if (browser) {
      try { await browser.close(); }
      catch (error) {
        console.error(error?.stack || error);
        exitCode ||= 75;
      }
    }
  }

  process.exit(exitCode);
})();
NODE
