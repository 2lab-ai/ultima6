// Run with node --test tools/web/test-seo.mjs. No build or game files required, and nothing
// leaves this machine: the public site's and Google's hosts are answered here.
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
  assert.deepEqual(await meta('meta[name="twitter:card"]'), ['summary_large_image']);
  assert.deepEqual(await meta('meta[name="google-site-verification"]'), ['rvy-dI0SikmWDZswws34tJF368LPiFOmdZiBY_G1AOM']);
  assert.deepEqual(await meta('meta[name="msvalidate.01"]'), ['E31F0F98AFF0BAAB227F708123FB8700']);
  const app = JSON.parse(await page.locator('head script[type="application/ld+json"]').textContent());
  assert.equal(app['@context'], 'https://schema.org');
  assert.equal(app['@type'], 'WebApplication');
  assert.equal(app.url, home);
  assert.equal(app.name, title);
  assert.equal(app.description, description);
  // The preview image: this site's own file, a PNG of the size the page states.
  const [image] = await meta('meta[property="og:image"]');
  assert.equal(app.image, image);
  assert.ok(image.startsWith(home));
  const png = await fetch(server.url + image.slice(home.length));
  assert.equal(png.headers.get('content-type'), 'image/png');
  const bytes = Buffer.from(await png.arrayBuffer());
  assert.equal(bytes.toString('latin1', 1, 4), 'PNG');
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1200, 630]);
  assert.deepEqual(await meta('meta[property="og:image:width"]'), ['1200']);
  assert.deepEqual(await meta('meta[property="og:image:height"]'), ['630']);
  assert.match((await meta('meta[property="og:image:alt"]'))[0], /unofficial/i);
  // What the page says before any script runs, in text that is shown.
  const shown = await page.locator('#launcher').innerText();
  for (const fact of [/unofficial browser launcher for the Amiga version of Ultima VI/, /your own ZIP, HFE or ADF files/,
    /never uploads them/, /JavaScript and WebAssembly/, /Chromium/]) assert.match(shown, fact);
  assert.match(await page.locator('#notices').innerText(), /Google Analytics/);
});

test('the visit count: on the public host the page runs the tag and its hit within the policy, without an old link\'s key; on any other host nothing is asked or queued', async () => {
  const visit = async (url) => {
    const page = await browser.newPage();
    const google = [];
    await page.addInitScript(() => {
      window.__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    });
    // The public site is this server's files under its headers. In place of Google's tag: one hit
    // to the host the real tag posts to, and one to a region's.
    await page.route(/^https:/, async (route) => {
      const asked = new URL(route.request().url());
      if (asked.origin === new URL(home).origin) {
        const file = await fetch(new URL(asked.pathname, server.url));
        return route.fulfill({ status: file.status, headers: Object.fromEntries(file.headers), body: Buffer.from(await file.arrayBuffer()) });
      }
      google.push(asked.origin);
      if (asked.href !== 'https://www.googletagmanager.com/gtag/js?id=G-R7C8CHD45C') return route.fulfill({ status: 204 });
      return route.fulfill({ contentType: 'text/javascript', body: `window.__hits = Promise.all(['www', 'region1'].map((at) =>
        fetch('https://' + at + '.google-analytics.com/g/collect', { method: 'POST', mode: 'no-cors' })));` });
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const counted = await page.evaluate(() => Boolean(window.dataLayer));
    if (counted) await page.waitForFunction(() => window.__hits);
    const seen = await page.evaluate(async () => {
      await window.__hits;
      return { csp: window.__csp, config: Array.from(window.dataLayer?.[1] ?? []) };
    });
    await page.close();
    return { ...seen, google: google.sort() };
  };
  assert.deepEqual(await visit(`${home}?k=old&from=x`), {
    csp: [],
    config: ['config', 'G-R7C8CHD45C', { page_location: `${home}?from=x` }],
    google: ['https://region1.google-analytics.com', 'https://www.google-analytics.com', 'https://www.googletagmanager.com'],
  });
  assert.deepEqual(await visit(server.url), { csp: [], config: [], google: [] });
});

test('an unknown path, at any depth, answers 404 with a page of its own that is not indexed', async () => {
  for (const path of ['no-such-page', 'no/such/page']) {
    const page = await browser.newPage();
    const styles = page.waitForResponse(response => response.url() === server.url + 'shell.css');
    const response = await page.goto(server.url + path);
    assert.equal(response.status(), 404);
    assert.match(response.headers()['content-type'], /^text\/html\b/i);
    assert.equal((await styles).status(), 200);
    assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'), 'noindex');
    assert.equal(await page.getByRole('link').evaluate(link => link.href), server.url);
    await page.close();
  }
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
