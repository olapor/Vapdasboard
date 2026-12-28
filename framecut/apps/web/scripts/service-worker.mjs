// Tras compilar, escribe `public/sw.js` con la lista exacta de archivos de esta versión.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const build = path.join(root, '.next');

const assets = readdirSync(path.join(build, 'static'), { recursive: true, withFileTypes: true })
  // El motor de los subtítulos automáticos pesa mucho: lo descarga y lo guarda quien los pide.
  .filter((entry) => entry.isFile() && !/\.(map|wasm)$/.test(entry.name))
  .map((entry) => path.relative(build, path.join(entry.parentPath, entry.name)))
  .map((file) => `/_next/${file.split(path.sep).join('/')}`)
  .sort();
const template = readFileSync(path.join(import.meta.dirname, 'service-worker.template.js'), 'utf8');
const buildId = readFileSync(path.join(build, 'BUILD_ID'), 'utf8');
const version = createHash('sha256')
  .update(buildId + assets.join() + template)
  .digest('hex')
  .slice(0, 16);

writeFileSync(
  path.join(root, 'public', 'sw.js'),
  template
    .replace("'__VERSION__'", JSON.stringify(version))
    .replace("'__ASSETS__'", JSON.stringify(assets)),
);
console.log(`Service worker ${version}: ${assets.length} archivos`);
