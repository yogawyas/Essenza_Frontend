const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
const upstream = require('@react-native/metro-babel-transformer');
const { readPublicConfig } = require('../backend/client/publicConfig.build');
const projectRoot = join(__dirname, '..');
const publicConfigPath = join(
  projectRoot,
  'backend',
  'client',
  'publicConfig.js',
);
const modelBundlePath = join(
  projectRoot,
  'machinelearning_Huggingface',
  'modelBundle.js',
);
const localModelPath = join(
  projectRoot,
  'machinelearning_Huggingface',
  'bundle.local.js',
);

exports.transform = ({ src, filename, ...options }) => {
  if (filename.endsWith('.svg')) {
    src = 'module.exports = ' + JSON.stringify(src) + ';';
  } else if (resolve(projectRoot, filename) === publicConfigPath) {
    src =
      'export default ' + JSON.stringify(readPublicConfig(projectRoot)) + ';';
  } else if (resolve(projectRoot, filename) === modelBundlePath) {
    src = optionalModelBundle() || src;
  }
  return upstream.transform({ ...options, filename, src });
};

exports.getCacheKey = () =>
  createHash('sha256')
    .update(upstream.getCacheKey())
    .update(JSON.stringify(readPublicConfig(projectRoot)))
    .update(optionalModelBundle())
    .digest('hex');

function optionalModelBundle() {
  try {
    return readFileSync(localModelPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    throw error;
  }
}
