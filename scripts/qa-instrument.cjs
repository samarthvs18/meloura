const { createInstrumenter } = require('istanbul-lib-instrument');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
function instrument(source, id) {
  const file = path.relative(root, id).split(path.sep).join('/');
  if (
    !/^(apps\/(admin|storefront)|packages\/[^/]+)\/src\/.*(?<!\.d)\.tsx?$/.test(
      file,
    )
  )
    return;
  const tool = createInstrumenter({
    esModules: true,
    produceSourceMap: true,
    compact: false,
    parserPlugins: ['typescript', ...(file.endsWith('tsx') ? ['jsx'] : [])],
    coverageGlobalScope: 'globalThis',
    coverageGlobalScopeFunc: false,
  });
  const code = tool.instrumentSync(source, file);
  return { code, map: tool.lastSourceMap(), empty: tool.lastFileCoverage() };
}
module.exports = function (source) {
  const result = instrument(source, this.resourcePath);
  if (!result) return source;
  this.callback(null, result.code, result.map);
};
module.exports.transform = instrument;
