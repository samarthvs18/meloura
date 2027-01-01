const fs = require('node:fs');
const path = require('node:path');
const dir = path.resolve(__dirname, '../coverage/runtime');
if (process.env.MELOURA_BROWSER_COVERAGE === '1') {
  const save = () => {
    const data = globalThis.__coverage__;
    if (!data) return;
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'ssr-' + process.pid + '.json');
    fs.writeFileSync(file + '.tmp', JSON.stringify(data));
    fs.renameSync(file + '.tmp', file);
  };
  setInterval(save, 3000).unref();
  process.once('exit', save);
}
