import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const types = execFileSync(
  'pnpm',
  ['exec', 'supabase', 'gen', 'types', 'typescript', '--local'],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
);
const target = 'packages/database/src/generated.ts';
if (process.argv.includes('--check')) {
  if (readFileSync(target, 'utf8') !== types)
    throw Error('Generated types are stale. Run pnpm db:types.');
} else writeFileSync(target, types);
