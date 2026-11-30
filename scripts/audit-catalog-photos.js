const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const root = path.resolve(__dirname, '..');
const original = require.extensions['.js'];
require.extensions['.js'] = (mod, file) => {
  if (!file.startsWith(path.join(root, 'src', 'domain') + path.sep)) return original(mod, file);
  const code = fs.readFileSync(file, 'utf8');
  mod._compile(babel.transformSync(code, { configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-modules-commonjs'] }).code, file);
};
for (const ext of ['.jpg', '.png', '.webp']) require.extensions[ext] = (mod, file) => { mod.exports = file; };
const { CATALOG } = require('../src/domain/catalog');
const missing = CATALOG.filter(item => !item.photo);
if (require.main === module) {
  console.log(`Catalog: ${CATALOG.length}; photos configured: ${CATALOG.length - missing.length}; missing: ${missing.length}`);
  if (process.argv.includes('--json')) console.log(JSON.stringify(missing.map(({id, brand, name, concentration}) => ({id, brand, name, concentration})), null, 2));
}
module.exports = { CATALOG, missing };
