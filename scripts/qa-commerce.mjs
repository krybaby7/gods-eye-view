#!/usr/bin/env node
// Isolate the browser from live providers and exercise the actual grid service
// with a clean cache. Only the optional data files supplied by the caller are read.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import puppeteer from 'puppeteer';
import { createDenyProxy } from '../src/tooling/qaLookProxy.mjs';
import { createNewsService } from '../server/providers/news/index.js';
import { createFixtureWorld, installFixtures } from './qa-world.fixtures.mjs';
const url = new URL(process.argv[2] || 'http://127.0.0.1:5182/');
assert.equal(url.hostname, '127.0.0.1');
assert.equal(url.protocol, 'http:');
const out = path.resolve(process.env.GEV_LOOK_OUT || 'qa-artifacts/commerce');
await fs.mkdir(out, { recursive: true });
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gev-commerce-'));
const world = createFixtureWorld(path.join(dir, 'world'));
const news = createNewsService({
  cacheDir: path.join(dir, 'news'),
  env: {
    GEV_TRADE_DB: process.env.GEV_TRADE_DB,
    GEV_BALANCES_FILE: process.env.GEV_BALANCES_FILE,
  },
});
const proxy = await createDenyProxy(url.origin);
const report = {
  errors: [],
  transport: {
    snapshots: 0,
    refreshes: 0,
    imageryTiles: 0,
    suppressedApis: [],
    suppressedHosts: [],
  },
};
let browser, page;
const wait = { timeout: 480000, polling: 500 };
const shot = async (name) => {
  // After the camera test the software renderer only needs to draw for captures.
  await page.evaluate(() => {
    const viewer = window.__godsEyeView?.viewer;
    if (viewer && !viewer.useDefaultRenderLoop) {
      viewer.resize();
      viewer.scene.requestRender();
      viewer.render();
    }
  });
  await page.screenshot({ path: path.join(out, name + '.png') });
};
const commerce = async (query) => {
  const result = await news.grid('commerce', query);
  console.log('Local query', query.view, query.demo ?? '', result.status);
  return result;
};
const choose = async (id, kind) => {
  await page.select('[aria-label="Example event"]', id);
  await page.waitForSelector('[data-commerce-relevance="' + kind + '"]', {
    visible: true,
    timeout: 120000,
  });
  console.log('Verified', id, kind);
};
const sheetText = () => page.$eval('.commerce-content', (e) => e.innerText);
const click = async (label) => {
  const clicked = await page.evaluate((label) => {
    const button = Array.from(
      document.querySelectorAll('.commerce button,.commerce-launch button'),
    ).find((e) => e.innerText.includes(label));
    if (button && !button.disabled) {
      button.click();
      return true;
    }
    return false;
  }, label);
  assert.ok(clicked, 'Missing button: ' + label);
};
async function checkFit() {
  const dims = await page.$eval('.commerce', (el) => [
    el.clientWidth,
    el.scrollWidth,
  ]);
  assert.ok(
    dims[0] > 0 && dims[1] <= dims[0] + 1,
    'Commerce overflow ' + dims.join('/'),
  );
}
async function ready() {
  await page.waitForFunction(
    () =>
      window.__godsEyeView?.viewer &&
      document.getElementById('loading-screen')?.classList.contains('hidden'),
    wait,
  );
  await page.evaluate(async () => {
    const { viewer, styleManager } = window.__godsEyeView;
    await styleManager.initialRestorePromise;
    // SwiftShader shares the CPU with the test process. Limit the render
    // resolution without changing the CSS size or any application settings.
    viewer.resolutionScale = 0.5;
    viewer.scene.globe.maximumScreenSpaceError = 8;
    viewer.scene.postProcessStages.fxaa.enabled = false;
    const C = window.Cesium;
    const imagery = await C.TileMapServiceImageryProvider.fromUrl(
      C.buildModuleUrl('Assets/Textures/NaturalEarthII'),
    );
    viewer.terrainProvider = new C.EllipsoidTerrainProvider();
    viewer.imageryLayers.removeAll();
    viewer.imageryLayers.addImageryProvider(imagery);
    viewer.camera.cancelFlight();
    viewer.camera.setView({
      destination: C.Cartesian3.fromDegrees(31, 27, 9_000_000),
      orientation: { heading: 0, pitch: -Math.PI / 2, roll: 0 },
    });
    viewer.scene.requestRender();
  });
  console.log('Parked globe');
  await page.waitForFunction(() => {
    const layer =
      window.__godsEyeView?.dataManager?.layers.get('world')?.module;
    const snapshot = layer?.getSnapshot();
    return (
      snapshot?.enabled &&
      layer.countryCenter('EGY') &&
      !snapshot.loading &&
      snapshot.countries.EGY
    );
  }, wait);
}
try {
  const desktop = process.env.GEV_QA_GL === 'desktop';
  browser = await puppeteer.launch({
    headless: !desktop,
    timeout: 150000,
    protocolTimeout: 480000,
    args: [
      '--no-sandbox',
      '--disable-quic',
      '--use-gl=angle',
      ...(desktop
        ? [
            '--enable-webgl',
            '--ignore-gpu-blocklist',
            '--use-angle=gl',
            '--window-size=1500,980',
          ]
        : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
      '--proxy-server=' + proxy.address,
      '--proxy-bypass-list=<-loopback>',
    ],
  });
  page = await browser.newPage();
  const pageOrigins = new Set();
  page.on('request', (request) => {
    if (/^https?:/.test(request.url()))
      pageOrigins.add(new URL(request.url()).origin);
  });
  await page.setViewport({ width: 1440, height: 900 });
  page.setDefaultTimeout(120000);
  await installFixtures(page, url.origin, world, report, {
    strict: true,
    commerce,
  });
  page.on('response', (r) => {
    if (r.status() >= 500) console.log('Error response', r.status(), r.url());
  });
  page.on('pageerror', (e) => {
    console.warn(e.message);
    report.errors.push(e.message);
  });
  page.on('console', (e) => {
    if (e.text().includes('[trade]')) console.log(e.text());
  });
  url.search = '?welcome=0&world-fixtures=1&commerce=demo';
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 300000 });
  console.log('Booted page');
  await ready();
  console.log('Board ready');
  await page.waitForSelector('.commerce-lead:enabled');
  console.log(
    'Renderer',
    await page.evaluate(() => {
      const gl = window.__godsEyeView.viewer.scene.context._gl;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    }),
  );
  await page.$eval('.commerce-lead', (btn) => btn.click());
  console.log('Selected example');
  await page.waitForSelector('[data-commerce-relevance="potential"]');
  assert.match(await sheetText(), /58.8%/);
  await click('Follow the link to Egypt');
  await page.waitForSelector('[data-commerce-relevance="potential"]');
  assert.equal(
    await page.$eval('#world-sheet-code', (e) => e.innerText),
    'EGY',
  );
  assert.match(await sheetText(), /33.0%/);
  await click('Show both countries');
  await page.waitForFunction(
    () => !window.__godsEyeView.viewer.camera._currentFlight,
    wait,
  );
  await checkFit();
  console.log('Verified follow from Russia to Egypt');
  await shot('selected');
  await page.waitForFunction(
    () =>
      window.__godsEyeView.dataManager.layers.get('world').module.getSnapshot()
        .visible,
    wait,
  );
  console.log('Globe rendered');
  await page.waitForFunction(
    () => window.__godsEyeView.viewer.scene.globe.tilesLoaded,
    wait,
  );
  const endpoints = await page.evaluate(() => {
    const { viewer, dataManager } = window.__godsEyeView;
    const C = window.Cesium;
    const layer = dataManager.layers.get('world').module;
    return ['RUS', 'EGY'].map((iso3) => {
      const { lon, lat } = layer.countryCenter(iso3);
      const { x, y } = C.SceneTransforms.worldToWindowCoordinates(
        viewer.scene,
        C.Cartesian3.fromDegrees(lon, lat, 55000),
      );
      const { clientWidth, clientHeight } = viewer.scene.canvas;
      return {
        iso3,
        x,
        y,
        visible:
          x >= 28 &&
          y >= 14 &&
          x < clientWidth - 28 &&
          y < clientHeight - 14 &&
          !layer.labelCovered(x, y, 28, 14),
      };
    });
  });
  console.log('Framed endpoints', endpoints);
  await shot('wheat');
  assert.ok(
    endpoints.every((point) => point.visible),
    'A framed endpoint is hidden',
  );
  if (desktop)
    await page.evaluate(() => {
      window.__godsEyeView.viewer.useDefaultRenderLoop = false;
    });
  await page.evaluate(() =>
    Array.from(document.querySelectorAll('.commerce summary'))
      .find((el) => el.innerText.includes('interrupted'))
      .click(),
  );
  await page.select('[aria-label="Interruption"]', '0.5');
  await page.waitForFunction(
    () =>
      document
        .querySelector('.commerce-content')
        ?.textContent.includes('29.4%'),
    wait,
  );
  await checkFit();
  await shot('scenario');
  await page.setViewport({ width: 1280, height: 720 });
  await choose('agreement', 'direct');
  await checkFit();
  await choose('vehicle', 'none');
  await choose('exemption', 'excluded');
  await checkFit();
  await shot('exemption');
  await choose('missing', 'potential');
  assert.doesNotMatch(await sheetText(), /33\.0%|44\.7%/);
  await page.click('#world-sheet-close');
  await page.click('.commerce-launch .commerce-action');
  await page.waitForSelector('[data-commerce-relevance="potential"]');
  assert.equal(
    await page.$eval('#world-sheet-code', (e) => e.innerText),
    'EGY',
  );
  console.log('Verified country entry');
  if (process.env.GEV_TRADE_DB) {
    await click('Compare all goods');
    await page.waitForSelector('[aria-label="Which product groups"]');
    await page.select('[aria-label="Which product groups"]', 'strategic');
    await page.waitForSelector('.commerce-row');
    await checkFit();
    await shot('pair');
    await click('Egypt trade');
    await page.waitForSelector('.commerce-search');
    await page.type('.commerce-search input', '1001');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.commerce-stack button.commerce-row');
    await page.click('.commerce-stack button.commerce-row');
    await page.waitForFunction(
      () =>
        document
          .querySelector('.commerce-content')
          ?.textContent.includes('Suppliers by import value'),
      wait,
    );
    await checkFit();
    await shot('market');
    console.log('Verified strategic filter, country and product exploration');
    await page.evaluate(() =>
      window.__godsEyeView.dataManager.layers
        .get('world')
        .module.selectCountry('IND'),
    );
    await page.click('#frame-sheet-more');
    await page.click('[data-frame-tab="trade"]');
    await page.waitForSelector('.commerce-search');
    await page.type('.commerce-search input', '271111');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.commerce-stack button.commerce-row');
    await page.click('.commerce-stack button.commerce-row');
    await page.waitForFunction(
      () =>
        document
          .querySelector('.commerce-content')
          ?.textContent.includes('Suppliers by import value'),
      wait,
    );
    await click('United States');
    await page.waitForSelector('[aria-label="Interruption"]');
    assert.match(await sheetText(), /India/);
    await page.evaluate(() =>
      Array.from(document.querySelectorAll('.commerce summary'))
        .find((el) => el.innerText.includes('Trade evidence'))
        .click(),
    );
    assert.match(await sheetText(), /17\.2% of imports/);
    await checkFit();
    await shot('lng');
    await page.select('[aria-label="Trade year"]', '2023');
    await page.waitForFunction(
      () =>
        document
          .querySelector('.commerce-content')
          ?.textContent.includes('Trade record · 2023'),
      wait,
    );
    console.log('Verified US–India LNG, physical share and year change');
  }
  url.search = '?welcome=0&world-fixtures=1';
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 300000 });
  await page.waitForFunction(() => Boolean(window.__godsEyeView?.viewer), wait);
  assert.equal(await page.$('.commerce-launch,[data-world-tab=trade]'), null);
  assert.deepEqual(report.errors, []);
  assert.equal(proxy.totals.deniedApi, 0);
  // The system Chromium also checks for updates on an empty tab. The proxy
  // blocks those requests too. Reject every page request reaching the proxy
  // outside the local origin, and any other unexpected background origin.
  const denied = new Set(
    Object.keys(proxy.totals.deniedTargets).map(
      (target) => new URL(target).origin,
    ),
  );
  console.log('Origins blocked by the proxy', [...denied]);
  const browserUpdates = new Set([
    'http://clients2.google.com',
    'http://update.googleapis.com',
  ]);
  assert.deepEqual(
    [...denied].filter(
      (origin) => pageOrigins.has(origin) || !browserUpdates.has(origin),
    ),
    [],
  );
  console.log('Verified opt-out and no page errors');
} catch (error) {
  console.error(error.message, report.errors.slice(0, 5));
  if (page) {
    console.error(
      await page
        .evaluate(() => ({
          sheet: document
            .querySelector('#world-character-sheet')
            ?.innerText?.slice(0, 850),
          loading: document
            .getElementById('loading-screen')
            ?.innerText?.slice(0, 300),
          board: (() => {
            const s = window.__godsEyeView?.dataManager?.layers
              .get('world')
              ?.module.getSnapshot();
            return [s?.enabled, s?.visible, s?.loading, s?.error];
          })(),
          selected: window.__godsEyeView?.dataManager?.layers
            .get('world')
            ?.module.getSnapshot().selected,
        }))
        .catch(() => {}),
    );
    await shot('failure').catch(() => {});
  }
  throw error;
} finally {
  await browser?.close();
  await proxy.close();
  await news.stop();
  await fs.rm(dir, { recursive: true, force: true });
}
