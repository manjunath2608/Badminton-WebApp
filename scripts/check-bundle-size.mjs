import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

/**
 * Bundle-size budget for the production build. Budgets are gzip totals with
 * modest headroom over the v2.4.0 build; raise them deliberately in the same
 * PR that grows the bundle, with the reason in the PR description.
 */
const BUDGETS = [
  { label: 'JavaScript', extensions: ['.js'], maxGzipBytes: 550 * 1024 },
  { label: 'CSS', extensions: ['.css'], maxGzipBytes: 60 * 1024 },
];

const assetsDir = path.join(process.cwd(), 'dist', 'assets');
let files;
try {
  files = readdirSync(assetsDir);
} catch {
  console.error('dist/assets not found — run `npm run build` first.');
  process.exit(1);
}

let failed = false;
for (const budget of BUDGETS) {
  const matching = files.filter((file) =>
    budget.extensions.some((extension) => file.endsWith(extension)),
  );
  const gzipBytes = matching.reduce(
    (total, file) => total + gzipSync(readFileSync(path.join(assetsDir, file))).length,
    0,
  );
  const rawBytes = matching.reduce(
    (total, file) => total + statSync(path.join(assetsDir, file)).size,
    0,
  );
  const status = gzipBytes <= budget.maxGzipBytes ? 'ok' : 'OVER BUDGET';
  if (gzipBytes > budget.maxGzipBytes) failed = true;
  console.log(
    `${budget.label}: ${matching.length} files, ${(rawBytes / 1024).toFixed(0)} KiB raw, ` +
      `${(gzipBytes / 1024).toFixed(0)} KiB gzip (budget ${(budget.maxGzipBytes / 1024).toFixed(0)} KiB) — ${status}`,
  );
}

if (failed) {
  console.error('Bundle budget exceeded. Trim the bundle or raise the budget deliberately.');
  process.exit(1);
}
