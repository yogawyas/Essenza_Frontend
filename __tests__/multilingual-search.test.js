import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import {
  buildSearchCatalog,
  getKeywordMatches,
  rankFragrances,
} from '../machinelearning_Huggingface/catalogSearch';
import {
  EMBEDDING_SIZE,
  encodeInputs,
} from '../machinelearning_Huggingface/encoder';
import {
  prepareIndex,
  scoreCatalog,
} from '../machinelearning_Huggingface/embeddingIndex';

const catalog = buildSearchCatalog([
  {
    id: 'one',
    name: 'Rose Water',
    brand: 'Maker',
    accords: ['fresh', 'floral'],
    description: 'An airy bouquet.',
  },
  {
    id: 'two',
    name: 'Cedar Smoke',
    brand: 'Maker',
    accords: ['woody'],
    description: 'A smoky scent.',
  },
]);

test.each([
  'parfum fresh floral',
  'wangi bunga yang segar',
  'a fresh floral perfume',
])('finds both accords in %s using the offline keyword fallback', query => {
  const results = rankFragrances(getKeywordMatches(catalog, query));
  expect(results.map(result => result.fragrance.id)).toEqual(['one']);
});

test('recognizes a woody accord in a longer query', () => {
  for (const query of ["Something that's Woody", 'Something that’s Woody']) {
    const results = rankFragrances(getKeywordMatches(catalog, query));
    expect(results.map(result => result.fragrance.id)).toEqual(['two']);
  }
});

test('exact perfume matches rank before semantic matches and accord filters still apply', () => {
  const scores = new Map([
    ['one', 0.95],
    ['two', 0.55],
  ]);
  const matches = getKeywordMatches(catalog, 'Cedar Smoke');
  expect(
    rankFragrances(matches, scores).map(result => result.fragrance.id),
  ).toEqual(['two', 'one']);
  expect(
    rankFragrances(getKeywordMatches(catalog, 'Cedar Smoke', 'floral'), scores),
  ).toHaveLength(1);
});

test('the model inputs retain the end token after truncation and exclude padding in the mask', () => {
  const tokenizer = { encode: () => ({ ids: [0, 891, 2] }) };
  const short = encodeInputs(tokenizer, 'query: bunga', 1, 2);
  expect(Array.from(short.input_ids.slice(0, 5))).toEqual([0, 891, 2, 1, 1]);
  expect(Array.from(short.attention_mask.slice(0, 5))).toEqual([1, 1, 1, 0, 0]);

  tokenizer.encode = () => ({ ids: [0, ...Array(200).fill(891), 2] });
  const long = encodeInputs(tokenizer, 'long query', 1, 2);
  expect(long.input_ids).toHaveLength(128);
  expect(long.input_ids[127]).toBe(2);
  expect(long.attention_mask.every(value => value === 1)).toBe(true);
});

test('reuses the local index and regenerates it when searchable catalog text changes', async () => {
  let saved;
  const storage = {
    getItem: async () => saved ?? null,
    setItem: async (_, value) => {
      saved = value;
    },
  };
  const rose = Float32Array.from({ length: EMBEDDING_SIZE }, (_, i) =>
    Number(i === 0),
  );
  const cedar = Float32Array.from({ length: EMBEDDING_SIZE }, (_, i) =>
    Number(i === 1),
  );
  const encode = jest.fn(async passage =>
    passage.includes('Rose Water') ? rose : cedar,
  );
  const config = {
    catalog,
    storage,
    encode,
    modelVersion: 'fixture',
    report: jest.fn(),
  };
  await prepareIndex(config);
  const cached = await prepareIndex(config);
  expect(encode).toHaveBeenCalledTimes(2);
  expect(scoreCatalog(catalog, cached, rose)).toEqual(
    new Map([
      ['one', 1],
      ['two', 0],
    ]),
  );

  await prepareIndex({
    ...config,
    catalog: [
      { ...catalog[0], passage: 'Rose Water. New description' },
      catalog[1],
    ],
  });
  expect(encode).toHaveBeenCalledTimes(4);
});

test('uses the packaged index only when it matches the current catalog', async () => {
  const bytes = Buffer.alloc(catalog.length * EMBEDDING_SIZE);
  bytes[0] = 127;
  bytes[EMBEDDING_SIZE + 1] = 127;
  const bundledIndex = {
    catalogDigest: createHash('sha256')
      .update(JSON.stringify(catalog.map(({ id, passage }) => [id, passage])))
      .digest('hex'),
    vectors: bytes.toString('base64'),
  };
  const query = new Float32Array(EMBEDDING_SIZE);
  query[0] = 1;
  const config = {
    catalog,
    bundledIndex,
    modelVersion: 'fixture',
    encode: jest.fn(async () => query),
    storage: { getItem: jest.fn(), setItem: jest.fn() },
    report: jest.fn(),
  };

  const vectors = await prepareIndex(config);
  expect(config.encode).not.toHaveBeenCalled();
  expect(config.storage.getItem).not.toHaveBeenCalled();
  expect(scoreCatalog(catalog, vectors, query).get('one')).toBe(1);

  await prepareIndex({ ...config, catalog: catalog.slice(1) });
  expect(config.encode).toHaveBeenCalledTimes(1);
});
