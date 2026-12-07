const fs = require('node:fs/promises');
const http = require('node:http');
const assert = require('node:assert/strict');
const playwright = require('playwright');

async function main() {
  const prefix = '/game/releases/' + process.env.GITHUB_SHA + '/';
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost').pathname;
    const file = ['/', '/game/'].includes(url) ? 'dist-entry/index.html'
      : url.startsWith(prefix) ? 'dist-assets/' + url.slice(prefix.length) : null;
    try {
      if (!file) throw new Error('Unknown path');
      const bytes = await fs.readFile(file);
      res.setHeader('Content-Type', file.endsWith('.js') ? 'application/javascript' : 'text/html');
      res.end(bytes);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await playwright[process.argv[2]].launch();
    for (const entry of ['/', '/game/']) {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('https://*.supabase.co/**', async route => {
        const req = route.request();
        const password = req.url().includes('grant_type=password');
        await route.fulfill({ json: password ? { access_token: 'fixture', refresh_token: 'fixture-refresh',
          expires_in: 3600, user: { email: 'player@example.test' } } : [] });
      });
      await page.routeWebSocket('wss://mireholt-server.benhorner9.workers.dev/ws', ws => {
        ws.onMessage(raw => {
          const msg = JSON.parse(raw);
          if (msg.t === 'hello' && msg.token === 'fixture') ws.send(JSON.stringify({ t: 'needCharacter', canImport: false }));
        });
      });
      await page.goto('http://127.0.0.1:' + server.address().port + entry);
      assert.match(await page.title(), /Cellbound/);
      await page.locator('#tEmail').fill('player@example.test');
      await page.locator('#tPass').fill('local-fixture');
      await page.locator('#tGo').click();
      await page.locator('#tOnline').click();
      await page.locator('#netName').waitFor();
      assert.deepEqual(errors, []);
      console.log(entry + ' passed sign-in and multiplayer character selection');
      await page.close();
    }
  } finally { if (browser) await browser.close(); server.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
