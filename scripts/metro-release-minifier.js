const {
  basename,
  extname,
  join,
  relative,
  resolve,
  sep,
} = require('node:path');
const { obfuscate } = require('javascript-obfuscator');
const minify = require('metro-minify-terser');
const { composeSourceMaps } = require('metro-source-map');

const projectRoot = join(__dirname, '..');
const sourceFolders = ['src' + sep, ['backend', 'client', ''].join(sep)];

module.exports = async function minifyRelease(options) {
  const path = relative(projectRoot, resolve(projectRoot, options.filename));
  const isAppCode =
    sourceFolders.some(folder => path.startsWith(folder)) &&
    ['.js', '.jsx', '.ts', '.tsx'].includes(extname(path));
  if (!isAppCode) {
    return minify(options);
  }

  const minified = await minify({
    ...options,
    config: {
      ...options.config,
      compress: { ...options.config.compress, drop_console: true },
    },
  });

  // Metro has already resolved imports. Keep exported properties and the module wrapper intact.
  const result = obfuscate(minified.code, {
    target: 'browser-no-eval',
    compact: true,
    seed: path.split(sep).join('/'),
    simplify: false,
    renameGlobals: false,
    renameProperties: false,
    stringArray: false,
    reservedNames: (options.reserved ?? []).map(
      name => '^' + name.replace(/[.*+?^\u0024{}()|[\]\\]/g, '\\$&') + '$',
    ),
    sourceMap: Boolean(minified.map),
    sourceMapMode: 'separate',
    sourceMapSourcesMode: 'sources',
    inputFileName: basename(path),
  });

  return {
    code: result
      .getObfuscatedCode()
      .replace(/\n?\/\/# sourceMappingURL=[^\r\n]*\s*$/, ''),
    map: minified.map
      ? composeSourceMaps([minified.map, JSON.parse(result.getSourceMap())])
      : undefined,
  };
};
