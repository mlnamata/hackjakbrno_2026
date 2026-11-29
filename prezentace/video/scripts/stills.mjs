// Kontrolní snímky: node scripts/stills.mjs <prefix> <snímek,snímek,…> [měřítko]
// Jednou zabalí projekt a vyrenderuje všechny snímky do out/qa/<prefix>-<snímek>.png.
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import path from 'node:path';

const [prefix, list, scale = '0.5', comp = 'Cinematic'] = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, '..');
const serveUrl = await bundle({ entryPoint: path.join(root, 'src/index.ts'), publicDir: path.join(root, 'public') });
// bez sítě: REMOTION_BROWSER=/cesta/k/chrome-headless-shell (jinak Remotion stahuje vlastní)
const browserExecutable = process.env.REMOTION_BROWSER ?? null;
const composition = await selectComposition({ serveUrl, id: comp, inputProps: {}, browserExecutable });
for (const f of list.split(',').map(Number)) {
  const output = path.join(root, 'out/qa', `${prefix}-${f}.png`);
  await renderStill({ serveUrl, composition, frame: f, output, scale: Number(scale), inputProps: {}, browserExecutable });
  console.log(output);
}
