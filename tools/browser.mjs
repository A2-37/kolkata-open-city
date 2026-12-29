// Shared by the other tools: finds Chrome, starts the dev server if it is not running, opens the game.
//
// CHROME=/path/to/chrome  use another browser
// GAME_URL=http://...     test another address, such as a deployed build
// SOFTWARE_GL=1           draw on the processor, for machines without a graphics chip (always on in CI)
import fs from 'fs';
import puppeteer from 'puppeteer-core';

export const URL_BASE = (process.env.GAME_URL || 'http://localhost:5178').replace(/\/$/, '') + '/';

const PLACES = {
  win32: [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ],
  darwin: [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ],
  linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'],
};

function findChrome() {
  const found = process.env.CHROME || (PLACES[process.platform] || PLACES.linux).find(p => fs.existsSync(p));
  if (!found) {
    console.error('Could not find Chrome. Set CHROME to the path of a Chrome, Chromium or Edge program.');
    process.exit(1);
  }
  return found;
}

function gpuArgs() {
  if (process.env.SOFTWARE_GL || process.env.CI)
    return ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  const args = ['--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu'];
  if (process.platform == 'win32') args.push('--use-angle=d3d11');
  return args;
}

/** Starts Chrome without a window. `args` are added to the ones that pick the graphics chip. */
export function launch({ args = [], ...options } = {}) {
  if (process.env.CI) args = ['--no-sandbox', ...args];
  return puppeteer.launch({
    executablePath: findChrome(),
    headless: 'new',
    protocolTimeout: 170000,
    ...options,
    args: [...gpuArgs(), '--mute-audio', ...args],
  });
}

const answers = () =>
  fetch(URL_BASE).then(
    r => r.ok,
    () => false,
  );

/** Uses the server that is already running, or starts one. Returns a function that stops what it started. */
export async function serve() {
  if (await answers()) return async () => {};
  if (process.env.GAME_URL) throw new Error('Nothing answers at ' + URL_BASE);
  const { createServer } = await import('vite');
  const server = await createServer({ logLevel: 'error' });
  await server.listen();
  return () => server.close();
}

/** Opens the game and waits until it is ready. `query` is the part of the address after the question mark. */
export async function openGame(browser, query = 'test&q=low', { page, timeout = 120000 } = {}) {
  const p = page || (await browser.newPage());
  p.errors = [];
  p.on('pageerror', e => {
    if (p.errors.includes(e.message)) return;
    p.errors.push(e.message);
    console.log('PAGE ERROR', e.stack?.slice(0, 900) || e.message);
  });
  await p.goto(URL_BASE + '?' + query, { waitUntil: 'domcontentloaded', timeout });
  await p.waitForFunction('window.K&&document.body.classList.contains("ready")', { timeout });
  return p;
}
