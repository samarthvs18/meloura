const fs = require('node:fs');
const path = require('node:path');
const { createCoverageMap } = require('istanbul-lib-coverage');
const { transform } = require('./qa-instrument.cjs');
const root = path.resolve(__dirname, '..');
const dir = path.join(root, 'coverage/runtime');
const snapshots = fs.readdirSync(dir).filter((name) => name.endsWith('.json'));
const rows = ['runtime\tsource\tstatements\tbranches\tfunctions\tlines'];
for (const runtime of ['browser', 'ssr', 'union']) {
  const map = createCoverageMap({});
  for (const base of [
    'apps/storefront',
    'apps/admin',
    'packages/contracts',
    'packages/api-client',
    'packages/database',
  ]) {
    if (runtime === 'ssr' && base === 'apps/admin') continue;
    const src = path.join(root, base, 'src');
    for (const file of fs.readdirSync(src, { recursive: true })) {
      const full = path.join(src, file);
      if (!/(?<!\.d)\.tsx?$/.test(file)) continue;
      const probe = transform(fs.readFileSync(full, 'utf8'), full);
      map.addFileCoverage(probe.empty);
    }
  }
  let imported = 0;
  for (const name of snapshots) {
    if (runtime !== 'union' && !name.startsWith(runtime + '-')) continue;
    for (const [key, data] of Object.entries(
      JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')),
    )) {
      if (!map.files().includes(key)) throw Error('Unexpected source ' + key);
      const dest = map.fileCoverageFor(key).data;
      for (const field of ['statementMap', 'branchMap', 'fnMap'])
        if (JSON.stringify(data[field]) !== JSON.stringify(dest[field]))
          throw Error('Stale or incompatible locations ' + key);
      for (const type of ['s', 'f', 'b'])
        for (const [id, n] of Object.entries(data[type])) {
          dest[type][id] = Array.isArray(n)
            ? n.map((v, i) => Math.max(dest[type][id][i], Number(v > 0)))
            : Math.max(dest[type][id], Number(n > 0));
        }
      imported++;
    }
  }
  if (!imported) throw Error('No ' + runtime + ' snapshots');
  for (const prefix of new Set(
    map.files().map((file) => file.split('/').slice(0, 2).join('/')),
  )) {
    const files = map.files().filter((f) => f.startsWith(prefix + '/'));
    const summary = createCoverageMap(
      Object.fromEntries(files.map((f) => [f, map.fileCoverageFor(f)])),
    ).getCoverageSummary();
    rows.push(
      [
        runtime,
        prefix,
        ...['statements', 'branches', 'functions', 'lines'].map(
          (k) =>
            summary[k].covered +
            '/' +
            summary[k].total +
            ' (' +
            summary[k].pct +
            '%)',
        ),
      ].join('\t'),
    );
  }
}
process.stdout.write(rows.join('\n') + '\n');
