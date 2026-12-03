import {execFileSync} from 'node:child_process';
import {readFileSync, statSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const inventory = JSON.parse(readFileSync('art-inventory.json', 'utf8'));
const sceneNames = ['master', 'firewall', 'human', 'risk', 'ledger', 'chat', 'kernel'];
const dimensions = {};
const assets = [];
function inspect(path, role) {
  const bytes = statSync(path).size;
  const [width, height] = execFileSync('magick', ['identify', '-ping', '-format', '%w %h', path], {encoding:'utf8'}).split(' ').map(Number);
  assets.push({path, role, width, height, bytes, sha256: createHash('sha256').update(readFileSync(path)).digest('hex')});
  return [width, height];
}
for (const id of sceneNames) {
  dimensions[id] = {};
  for (const variant of ['desktop','mobile']) {
    const key = variant === 'desktop' ? id : id + '-mobile';
    if (!inventory[key]) continue;
    const source = 'source/' + key + '.png';
    const asset = 'art/' + key + '.webp';
    inspect(source, 'original-' + variant);
    execFileSync('magick', [source, '-strip', '-quality', '88', asset]);
    dimensions[id][variant] = inspect(asset, variant);
    const width = variant === 'desktop' ? 960 : 640;
    const responsive = `art/${key}-${width}.webp`;
    execFileSync('magick', [source, '-strip', '-resize', String(width), '-quality', '86', responsive]);
    inspect(responsive, variant + '-responsive');
  }
}
dimensions.plate = inspect('layers/plate.webp', 'canyon-background');
for (const name of ['terrain','gate-left','gate-right','foreground']) {
  try { inspect('layers/' + name + '.webp', 'canyon-layer'); }
  catch (err) { if (err.code !== 'ENOENT' || name !== 'foreground') throw err; }
}
inspect('art/relay.png', 'sprite-sheet');
writeFileSync('dimensions.js', 'window.sceneAssets = ' + JSON.stringify(dimensions, null, 2) + ';\n');
writeFileSync('ASSET-MANIFEST.json', JSON.stringify({phase:'03.2', dimensions, inventory, assets}, null, 2) + '\n');
