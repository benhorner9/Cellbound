const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const manifest = require('./cellbound-world-files.json');
const release = process.env.GITHUB_SHA;
if (!/^[a-f0-9]{40}$/.test(release)) throw new Error('Expected a Git commit SHA');
const prefix = '/game/releases/' + release + '/';
const verifyLive = process.argv.includes('--verify-live');
async function readAsset(name) {
  if (!verifyLive) return fs.readFile(path.join('world-release', name));
  const response = await fetch('https://playcellbound.com' + prefix + name, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(name + ': HTTP ' + response.status);
  return Buffer.from(await response.arrayBuffer());
}

async function build() {
  for (const [name, expected] of Object.entries(manifest.files)) {
    const bytes = await readAsset(name);
    const digest = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
    if (digest !== expected) throw new Error(name + ' differs from the approved source');
    if (verifyLive) continue;
    const dest = path.join('dist-assets', name);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, bytes);
    if (name === 'index.html') {
      await fs.mkdir('dist-entry', { recursive: true });
      await fs.writeFile('dist-entry/index.html', bytes.toString().replace('<head>', '<head>\n<base href="' + prefix + '">'));
    }
  }
}
build().catch(error => { console.error(error.message); process.exitCode = 1; });
