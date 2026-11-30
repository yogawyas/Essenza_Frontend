const { createRequire } = require('node:module');
const { extname, join, resolve } = require('node:path');
const { writeFileSync } = require('node:fs');
const { compileFunction } = require('node:vm');

function exportCatalog(root, output) {
  const requireProject = createRequire(join(root, 'package.json'));
  const { transformFileSync } = requireProject('@babel/core');
  const commonJs = requireProject('@babel/plugin-transform-modules-commonjs');
  const imageExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp']);
  const modules = new Map();

  function load(filename) {
    if (imageExtensions.has(extname(filename))) {
      return undefined;
    }
    if (extname(filename) !== '.js') {
      return requireProject(filename);
    }
    if (modules.has(filename)) {
      return modules.get(filename).exports;
    }
    const module = { exports: {} };
    modules.set(filename, module);
    const local = createRequire(filename);
    const { code } = transformFileSync(filename, {
      babelrc: false,
      configFile: false,
      plugins: [commonJs],
    });
    const evaluate = compileFunction(code, ['require', 'module', 'exports'], {
      filename,
    });
    evaluate(id => load(local.resolve(id)), module, module.exports);
    return module.exports;
  }

  const { CATALOG } = load(join(root, 'src/domain/catalog.js'));
  const { buildSearchCatalog } = load(
    join(root, 'machinelearning_Huggingface/catalogSearch.js'),
  );
  const entries = buildSearchCatalog(CATALOG).map(({ id, passage }) => [
    id,
    passage,
  ]);
  writeFileSync(output, JSON.stringify(entries), 'utf8');
  console.log('Exported ' + entries.length + ' catalog passages.');
}

if (!process.argv[2]) {
  console.error('Usage: node export-catalog.cjs <output.json> [project-root]');
  process.exitCode = 1;
} else {
  exportCatalog(
    resolve(process.argv[3] || join(__dirname, '..')),
    resolve(process.argv[2]),
  );
}
