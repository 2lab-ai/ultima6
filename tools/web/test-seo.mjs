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

const PAGE_POLICY = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
const FRAME_POLICY = "default-src 'none'; script-src 'self' https://www.googletagmanager.com; connect-src https://*.google-analytics.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts";

test('the policies: the page allows no other host; the frame that counts visits has its own, allows only the tag\'s hosts, and is not indexed', async () => {
  for (const path of ['', 'index.html', 'app.js', 'no-such-page']) {
    const { headers } = await fetch(server.url + path);
    assert.equal(headers.get('content-security-policy'), PAGE_POLICY, `/${path}`);
    assert.equal(headers.get('x-robots-tag'), null, `/${path}`);
  }
  const frame = await fetch(server.url + 'analytics/');
  assert.equal(frame.status, 200);
  assert.equal(frame.headers.get('content-security-policy'), FRAME_POLICY);
  assert.equal(frame.headers.get('x-robots-tag'), 'noindex');
  assert.equal(frame.headers.get('referrer-policy'), 'no-referrer', 'the other headers still apply');
  assert.match(await frame.text(), /<meta name="robots" content="noindex">/);
});

test('the visit count: Google\'s code runs in a frame that cannot reach the page, the page runs none, and nothing of the address is sent; elsewhere nothing is loaded', async () => {
  // A visit to `url` of the public site (this server's files under its headers), by a link on
  // another site's page that gives its whole address away as the referrer.
  const from = 'https://news.example/private-path?from=private-query';
  const visit = async (url) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const google = [];
    const refused = [];
    page.on('console', (message) => { if (/Content Security Policy/.test(message.text())) refused.push(message.text()); });
    await context.route(/^https:/, async (route) => {
      const request = route.request();
      const asked = new URL(request.url());
      if (asked.href === from) return route.fulfill({ contentType: 'text/html', body: `<meta name="referrer" content="unsafe-url"><a href="${url}">visit</a>` });
      if (asked.origin === new URL(home).origin) {
        const file = await fetch(new URL(asked.pathname, server.url));
        return route.fulfill({ status: file.status, headers: Object.fromEntries(file.headers), body: Buffer.from(await file.arrayBuffer()) });
      }
      google.push({ by: request.frame() === page.mainFrame() ? 'page' : 'frame', at: asked.origin, sent: request.url() + (request.postData() ?? '') });
      if (asked.href !== 'https://www.googletagmanager.com/gtag/js?id=G-R7C8CHD45C') return route.fulfill({ status: 204 });
      // Stands in for Google's tag. Like the real one it reads document.cookie first and sends
      // nothing if that throws; then all it was told goes to the host the real one posts to, and
      // to a region's.
      return route.fulfill({ contentType: 'text/javascript', body: `document.cookie;
        for (const at of ['www', 'region1']) fetch('https://' + at + '.google-analytics.com/g/collect', { method: 'POST',
          mode: 'no-cors', body: JSON.stringify(Array.from(dataLayer, (entry) => Array.from(entry))) });` });
    });
    await page.goto(from);
    const counted = url.startsWith(home) && url !== home + 'analytics/';
    const hits = counted ? Promise.all(['www', 'region1'].map(at => page.waitForRequest(`https://${at}.google-analytics.com/g/collect`))) : null;
    await page.click('a');
    await page.waitForURL(asked => asked.origin === new URL(url).origin);
    await hits;
    const ran = await page.evaluate(() => ['gtag', 'dataLayer', 'google_tag_manager'].filter(name => name in window));
    const frame = page.frames()[1];
    const reach = await frame?.evaluate(async () => {
      const attempt = async (what) => { try { await what(); return 'reached'; } catch (err) { return err.name; } };
      return { origin: self.origin, page: await attempt(() => parent.document), storage: await attempt(() => localStorage),
        files: await attempt(() => new Promise((done, fail) => { const open = indexedDB.open('u6'); open.onsuccess = done; open.onerror = () => fail(open.error); })) };
    });
    const sandbox = await page.evaluate(() => document.querySelector('iframe')?.getAttribute('sandbox'));
    const own = await page.evaluate(() => self.origin);
    await context.close();
    return { ran, google, refused, reach, sandbox, own };
  };

  const seen = await visit(`${home}?k=old&save=private.sav#x`);
  assert.deepEqual(seen.ran, [], 'the page has none of the tag\'s names');
  assert.deepEqual(seen.google.map(({ by, at }) => `${by} ${at}`).sort(), ['frame https://region1.google-analytics.com',
    'frame https://www.google-analytics.com', 'frame https://www.googletagmanager.com'], 'only the frame asks Google');
  assert.deepEqual(seen.refused, [], 'both policies let the count through');
  assert.equal(seen.sandbox, 'allow-scripts');
  assert.deepEqual(seen.reach, { origin: 'null', page: 'SecurityError', storage: 'SecurityError', files: 'SecurityError' });
  for (const { sent } of seen.google) assert.doesNotMatch(sent, /old|private|save|k=|#x/, 'nothing of either address');
  const told = JSON.parse(seen.google.find(({ at }) => at === 'https://www.google-analytics.com').sent.replace(/^.*?\/g\/collect/, ''));
  assert.deepEqual(told.filter(([command]) => command !== 'js'), [
    ['consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' }],
    ['config', 'G-R7C8CHD45C', { page_location: home, page_title: 'Ultima VI for Amiga | Unofficial Browser Launcher',
      page_referrer: 'https://news.example', allow_google_signals: false, allow_ad_personalization_signals: false }],
  ]);

  // Another host loads no frame. The frame's own page, opened by itself, asks Google nothing and
  // still has no origin.
  const { own, ...elsewhere } = await visit(server.url);
  assert.deepEqual(elsewhere, { ran: [], google: [], refused: [], reach: undefined, sandbox: undefined });
  const alone = await visit(home + 'analytics/');
  assert.deepEqual([alone.google, alone.ran, alone.own], [[], [], 'null']);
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
