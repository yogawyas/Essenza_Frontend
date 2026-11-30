const { createHash } = require('node:crypto');
const {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} = require('node:fs');
const { join, resolve } = require('node:path');
const sha256 = data => createHash('sha256').update(data).digest('hex');

function prepareBundle(source) {
  require.resolve('react-native-fast-tflite/package.json');
  require.resolve('react-native-nitro-modules/package.json');
  const { Tokenizer } = require('@huggingface/tokenizers');
  const files = [
    'encoder.tflite',
    'tokenizer.json',
    'tokenizer_config.json',
    'manifest.json',
  ];
  const [model, vocabulary, config, metadata] = files.map(name =>
    readFileSync(join(source, name)),
  );
  const manifest = JSON.parse(metadata);
  const modelHash = sha256(model);
  const inputKeys = manifest.inputs
    ?.map(input => input.key)
    .sort()
    .join(',');
  if (
    model.toString('ascii', 4, 8) !== 'TFL3' ||
    (manifest.modelSha256 && manifest.modelSha256 !== modelHash) ||
    inputKeys !== 'attention_mask,input_ids' ||
    !manifest.inputs.every(
      input => typeof input.name === 'string' && input.name,
    ) ||
    new Set(manifest.inputs.map(input => input.name)).size !== 2 ||
    !Number.isInteger(manifest.padTokenId) ||
    manifest.padTokenId < 0 ||
    !Number.isInteger(manifest.endTokenId) ||
    manifest.endTokenId < 0 ||
    manifest.padTokenId === manifest.endTokenId
  ) {
    throw new Error('Invalid TFLite bundle or tensor manifest.');
  }

  const tokenizer = new Tokenizer(JSON.parse(vocabulary), JSON.parse(config));
  const fixtures = manifest.tokenizerChecks;
  if (!Array.isArray(fixtures) || fixtures.length < 3) {
    throw new Error(
      'Provide reference token IDs for at least three tokenizer checks.',
    );
  }
  for (const { text, ids } of fixtures) {
    const actual = tokenizer.encode(text, { add_special_tokens: true }).ids;
    if (
      !Array.isArray(ids) ||
      ids.at(-1) !== manifest.endTokenId ||
      JSON.stringify(actual) !== JSON.stringify(ids)
    ) {
      throw new Error('A tokenizer check differs from the original model.');
    }
  }

  const hash = createHash('sha256');
  for (const data of [model, vocabulary, config, metadata]) {
    hash.update(sha256(data));
  }
  const version = hash.digest('hex');
  const indexPath = join(source, 'catalog-index.json');
  const index = existsSync(indexPath) ? readFileSync(indexPath) : null;
  if (index) {
    const { modelSha256, catalogDigest, vectors } = JSON.parse(index);
    if (
      modelSha256 !== modelHash ||
      !/^[a-f0-9]{64}$/.test(catalogDigest) ||
      typeof vectors !== 'string' ||
      vectors.length === 0
    ) {
      throw new Error('The catalog index does not match the encoder.');
    }
  }
  const assetDir = join(__dirname, 'assets', version);
  mkdirSync(assetDir, { recursive: true });
  [model, vocabulary, config].forEach((data, i) => {
    writeFileSync(join(assetDir, files[i]), data);
  });
  if (index) {
    writeFileSync(join(assetDir, 'catalog-index.json'), index);
  }
  const asset = './assets/' + version;
  const bundle = `export default {
    async load() {
      if (typeof TextEncoder === 'undefined' || typeof TextDecoder === 'undefined') {
        require('fast-text-encoding');
      }
      const { Tokenizer } = require('@huggingface/tokenizers');
      const { loadBundledModel } = require('./modelAsset');
      const tokenizer = new Tokenizer(
        require('${asset}/tokenizer.json'),
        require('${asset}/tokenizer_config.json'),
      );
      const model = await loadBundledModel(require('${asset}/encoder.tflite'));
      const catalogIndex = ${
        index ? "require('" + asset + "/catalog-index.json')" : 'undefined'
      };
      return { model, tokenizer, catalogIndex, manifest: ${JSON.stringify({
        version,
        inputs: manifest.inputs.map(({ key, name }) => ({ key, name })),
        padTokenId: manifest.padTokenId,
        endTokenId: manifest.endTokenId,
      })} };
    },
  };\n`;
  const entry = join(__dirname, 'bundle.local.js');
  writeFileSync(entry + '.tmp', bundle);
  renameSync(entry + '.tmp', entry);
  console.log(
    'Installed the TFLite bundle (' +
      (model.byteLength / 1e6).toFixed(1) +
      ' MB).',
  );
}

try {
  if (process.argv.length !== 3) {
    throw new Error(
      'Usage: node machinelearning_Huggingface/prepare-bundle.cjs <model-directory>',
    );
  }
  prepareBundle(resolve(process.argv[2]));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
