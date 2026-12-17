// Run with node --test tools/web/test-seo.mjs. No build or game files required.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const home = 'https://ultima6.2lab.ai/';
let server, browser;

before(async () => {
  server = await serve({ root: fileURLToPath(new URL('../../site/', import.meta.url)) });
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

test('the static launcher identifies one unofficial application and its canonical URL', async () => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  // Read only the document. Never start the application or load subresources.
  await page.route('**/*', route => route.request().url() === server.url ? route.continue() : route.abort());
  const response = await page.goto(server.url);
  assert.equal(response.status(), 200);
  const meta = selector => page.locator('head ' + selector).evaluateAll(tags => tags.map(tag => tag.content));
  assert.deepEqual(await page.locator('head link[rel="canonical"]').evaluateAll(links => links.map(link => link.href)), [home]);
  const title = await page.title();
  const [description] = await meta('meta[name="description"]');
  assert.match(title, /Ultima VI/i);
  assert.match(description, /unofficial/i);
  assert.match(description, /your own/i);
  assert.match(description, /Amiga/i);
  assert.deepEqual(await meta('meta[property="og:url"]'), [home]);
  assert.deepEqual(await meta('meta[property="og:title"]'), [title]);
  assert.deepEqual(await meta('meta[property="og:description"]'), [description]);
  assert.deepEqual(await meta('meta[property="og:type"]'), ['website']);
  const app = JSON.parse(await page.locator('head script[type="application/ld+json"]').textContent());
  assert.equal(app['@context'], 'https://schema.org');
  assert.equal(app['@type'], 'WebApplication');
  assert.equal(app.url, home);
  assert.equal(app.name, title);
  assert.equal(app.description, description);
});

test('robots.txt directs crawlers to the public sitemap', async () => {
  const response = await fetch(server.url + 'robots.txt');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/plain\b/i);
  const lines = (await response.text()).trim().split(/\r?\n/).filter(Boolean);
  assert.deepEqual(lines, ['User-agent: *', 'Allow: /', 'Sitemap: ' + home + 'sitemap.xml']);
});

test('the XML sitemap lists just the launcher', async () => {
  const response = await fetch(server.url + 'sitemap.xml');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^(application|text)\/xml\b/i);
  const page = await browser.newPage();
  const urls = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.documentElement.namespaceURI !== 'http://www.sitemaps.org/schemas/sitemap/0.9') return [];
    return Array.from(doc.querySelectorAll('urlset > url > loc'), loc => loc.textContent.trim());
  }, await response.text());
  assert.deepEqual(urls, [home]);
});
