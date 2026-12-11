import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { build, preview } from 'vite';

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || undefined,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
const png = await readFile('public/icon-192.png');
const demo = JSON.parse(await readFile('src/demo.json', 'utf8'));

try {
  for (const [base, outDir] of [['/', 'dist'], ['/paint-picker-pwa/', 'dist-pages']]) {
    await build({ base, build: { outDir } });
    const server = await preview({ base, build: { outDir }, preview: { host: '127.0.0.1', port: 4173, strictPort: true } });
    try {
      const url = 'http://127.0.0.1:4173' + base;
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
        permissions: ['camera', 'clipboard-read', 'clipboard-write'],
      });
      const page = await context.newPage();
      const requests = [];
      const pageErrors = [];
      context.on('request', request => {
        if (/^https?:/.test(request.url())) requests.push([request.method(), request.url()]);
      });
      page.on('pageerror', error => pageErrors.push(error.message));
      await page.goto(url);
      const manifest = await page.evaluate(async () => {
        const link = document.querySelector('link[rel=manifest]');
        const data = await fetch(link.href).then(response => response.json());
        const icons = await Promise.all(data.icons.map(async icon => {
          const response = await fetch(new URL(icon.src, link.href));
          const bitmap = await createImageBitmap(await response.blob());
          const dimensions = `${bitmap.width}x${bitmap.height}`;
          bitmap.close();
          return dimensions;
        }));
        return { start: new URL(data.start_url, link.href).href, scope: new URL(data.scope, link.href).href, icons };
      });
      assert.deepEqual(manifest, { start: url, scope: url, icons: ['192x192', '512x512', '512x512'] });
      await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
      await expect(page.getByText('Ready to use offline')).toBeVisible();
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope), url);
      const chooseSample = async () => {
        await page.getByRole('button', { name: 'Try a sample' }).click();
        const target = page.getByRole('button', { name: 'Sample wallpaper colour' });
        await target.tap({ position: { x: 12, y: 12 } });
        await expect(page.getByRole('listitem')).toHaveCount(3);
        await expect(page.getByText('Paper Linen')).toBeVisible();
        await target.press('ArrowRight');
      };
      await chooseSample();
      await page.getByRole('button', { name: 'Copy shortlist' }).click();
      await expect(page.getByRole('status')).toHaveText('Shortlist copied.');
      assert.match(await page.evaluate(() => navigator.clipboard.readText()), /Paper Linen \(DEMO-01\)/);

      const cameraStart = requests.length;
      await page.getByRole('button', { name: 'Open camera' }).click();
      await page.getByRole('button', { name: 'Capture photo' }).click();
      await page.getByRole('button', { name: 'Retake photo' }).click();
      await page.getByRole('button', { name: 'Close camera' }).click();
      assert.deepEqual(requests.slice(cameraStart), []);

      await page.evaluate(() => {
        navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('', 'NotAllowedError'); };
      });
      await page.getByRole('button', { name: 'Retake photo' }).click();
      await expect(page.getByRole('status')).toContainText('Camera permission was denied');

      const pickPhoto = async () => {
        await page.getByLabel('Choose photo').setInputFiles({ name: 'local.png', mimeType: 'image/png', buffer: png });
        await expect(page.getByRole('status')).toBeEmpty();
        await page.getByRole('button', { name: 'Sample wallpaper colour' }).press('Enter');
        await expect(page.getByText('Sampled colour')).toBeVisible();
      };
      const photoStart = requests.length;
      await pickPhoto();
      assert.ok(requests.slice(photoStart).every(([method, address]) =>
        method === 'GET' && address.startsWith(url + 'assets/') && address.endsWith('.js')),
      JSON.stringify(requests.slice(photoStart)));
      const importStart = requests.length;
      await page.getByLabel('Import palette').setInputFiles({
        name: 'palette.json', mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ ...demo, name: 'Local example', shades: [demo.shades[0]] })),
      });
      await expect(page.getByRole('listitem')).toHaveCount(1);
      await expect(page.getByRole('status')).toHaveText('Loaded Local example.');
      await page.getByLabel('Import palette').setInputFiles({
        name: 'second.json', mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ ...demo, dataType: 'digital', sourceUrl: 'https://www.diy.com/',
          name: 'Second fixture', shades: demo.shades.slice(0, 2) })),
      });
      await expect(page.getByRole('listitem')).toHaveCount(2);
      const palettePicker = page.getByLabel('Paint palette');
      await expect(palettePicker.getByRole('option', { name: 'B&Q — Second fixture' })).toHaveCount(1);
      await palettePicker.selectOption({ label: 'Local example' });
      await expect(page.getByRole('listitem')).toHaveCount(1);
      await palettePicker.selectOption({ label: 'Wallpaper demo palette' });
      await expect(page.getByRole('listitem')).toHaveCount(3);
      assert.deepEqual(requests.slice(importStart), []);
      assert.ok(requests.every(([method, address]) => method === 'GET' && address.startsWith(url)),
        JSON.stringify(requests));

      await context.setOffline(true);
      await page.reload();
      await chooseSample();
      await pickPhoto();
      assert.deepEqual(pageErrors, []);
      await context.close();
      console.log(`Passed camera, sample, clipboard, local import, and offline smoke checks at ${base}`);
    } finally {
      await new Promise(resolve => server.httpServer.close(resolve));
    }
  }
} finally {
  await browser.close();
}
