import fs from 'fs';
import path from 'path';
import url from 'url';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'assets', 'recipes');
const OUT_FILE = path.join(ROOT, 'data', 'assetsMap.js');
const ALLOWED = new Set(['.jpg','.jpeg','.png','.webp','.mp3','.wav']);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

function toRelForward(p) {
  return path.relative(ROOT, p).split(path.sep).join('/');
}

function generate() {
  if (!fs.existsSync(ASSETS_DIR)) {
    console.error('Missing folder:', ASSETS_DIR);
    process.exit(1);
  }
  const files = walk(ASSETS_DIR).filter(p => ALLOWED.has(path.extname(p).toLowerCase()));
  const lines = files
    .map(abs => {
      const rel = toRelForward(abs);       // e.g. assets/recipes/pancakes/cover.jpg
      const req = `../${rel}`;             // from data/assetsMap.js to assets/...
      return `  "${rel}": require("${req}")`;
    })
    .sort((a,b)=>a.localeCompare(b));

  const content = `// AUTO-GENERATED. Run: npm run gen:assetsmap
export const ASSETS = {
${lines.join(',\n')}
};

export const resolveAsset = (p) => {
  const hit = ASSETS[p];
  if (!hit) {
    console.warn("[assetsMap] Missing mapping for:", p);
  }
  return hit;
};
`;
  fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
  fs.writeFileSync(OUT_FILE, content, 'utf8');
  console.log(`Wrote ${OUT_FILE} (${files.length} assets)`);
}

generate();
