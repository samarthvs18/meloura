import { readFileSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import process from 'node:process';

const read = (path) => readFileSync(path, 'utf8');
const staging = process.argv.includes('--m413');
const current = staging || process.argv.includes('--m412');
const metrics = JSON.parse(
  read(
    current
      ? 'coverage/v8/coverage-summary.json'
      : 'coverage/coverage-summary.json',
  ),
);
const details = JSON.parse(
  read(
    current
      ? 'coverage/v8/coverage-final.json'
      : 'coverage/coverage-final.json',
  ),
);
const groups = new Map();
const keys = ['statements', 'branches', 'functions', 'lines'];
const gaps = [
  'file\tdomain\tuncovered functions (line:name)\tuncovered branches (line:column#arm)\tuncovered statement lines\tpossible error lines',
];
const domains = [
  ['inventory', /inventory|stock/],
  ['reservations', /reserv|expir/],
  ['orders', /order/],
  ['checkout', /checkout|delivery/],
  ['cart', /cart|bag|pricing/],
  ['staff and auth', /staff|auth|permission/],
  ['media', /media|image|gallery/],
  [
    'catalogue',
    /catalogue|product|collection|variant|merchand|browse|lifecycle/,
  ],
  ['configuration', /env|config/],
];
for (const [path, c] of Object.entries(details)) {
  const file = relative(process.cwd(), path);
  const domain =
    domains.find(([, pattern]) => pattern.test(file))?.[0] ?? 'other';
  const unit = file.split('/').slice(0, 2).join('/');
  for (const name of [
    'Overall',
    unit,
    'Domain · ' + domain,
    'File · ' + file,
  ]) {
    const group = groups.get(name) ?? keys.map(() => [0, 0]);
    keys.forEach((k, i) => {
      group[i][0] += metrics[path][k].covered;
      group[i][1] += metrics[path][k].total;
    });
    groups.set(name, group);
  }
  const functions = Object.entries(c.f)
    .filter(([, hits]) => !hits)
    .map(([id]) => c.fnMap[id].loc.start.line + ':' + c.fnMap[id].name);
  const branches = Object.entries(c.b).flatMap(([id, hits]) =>
    hits.flatMap((hit, i) => {
      if (hit) return [];
      const branch = c.branchMap[id];
      const point = branch.locations[i].start;
      const pos = point.line == null ? branch.loc.start : point;
      return [
        (pos.line ?? branch.line ?? '?') +
          ':' +
          (pos.column ?? '?') +
          '#' +
          id +
          '.' +
          i,
      ];
    }),
  );
  const lines = [
    ...new Set(
      Object.entries(c.s)
        .filter(([, hits]) => !hits)
        .map(([id]) => c.statementMap[id].start.line),
    ),
  ];
  const source = read(path).split('\n');
  const errors = lines.filter((line) =>
    /throw|catch|error|fail|denied|unavailable|\b[45]\d\d\b/i.test(
      source[line - 1],
    ),
  );
  gaps.push(
    [
      file,
      domain,
      functions.join(','),
      branches.join(','),
      lines.join(','),
      errors.join(','),
    ].join('\t'),
  );
}
const rows = [...groups]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([name, group]) =>
    [
      name,
      ...group.map(([hit, total]) =>
        total
          ? ((100 * hit) / total).toFixed(2) + '% (' + hit + '/' + total + ')'
          : 'N/A',
      ),
    ].join('\t'),
  );
const dir = staging
  ? 'docs/qa/m4.13/'
  : current
    ? 'docs/qa/m4.12/'
    : 'docs/qa/m4.11/';
writeFileSync(
  dir + 'coverage.tsv',
  ['scope\tstatements\tbranches\tfunctions\tlines', ...rows].join('\n') + '\n',
);
writeFileSync(dir + 'gaps.tsv', gaps.join('\n') + '\n');
