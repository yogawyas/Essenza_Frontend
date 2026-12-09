import { CATALOG } from '../src/domain/catalog';
import { buildSearchCatalog, getKeywordMatches, rankFragrances } from '../machinelearning_Huggingface/catalogSearch';

const catalog = buildSearchCatalog(CATALOG);
const fallback = (query, accord) => rankFragrances(getKeywordMatches(catalog, query, accord));

test.each(['Parfum untuk kerja', 'Parfum buat meeting sama klien', 'parfum untuk rapat di kantor'])(
  'menemukan parfum untuk kerja saat model belum tersedia: %s', query => {
    const results = fallback(query);
    expect(results.length).toBeGreaterThan(0);
    expect(results.slice(0, 10).every(({ fragrance }) => fragrance.occasions.includes('Kerja'))).toBe(true);
  },
);

test.each(['parfum untuk sekolah', 'wangi buat sekolah', 'parfum untuk kelas', 'perfume for school'])(
  'menemukan parfum untuk sekolah saat model belum tersedia: %s', query => {
    const results = fallback(query);
    expect(results.length).toBeGreaterThan(0);
    expect(results.slice(0, 10).every(({ fragrance }) => fragrance.occasions.includes('Kuliah'))).toBe(true);
  },
);

test('deskripsi hutan setelah hujan menghasilkan parfum dengan karakter hutan', () => {
  const results = fallback('Wangi kayak habis hujan di hutan');
  expect(results.length).toBeGreaterThan(0);
  expect(results.slice(0, 10).every(({ fragrance }) => fragrance.accords.includes('woody'))).toBe(true);
  expect(results[0].relevance).toBeGreaterThanOrEqual(results[results.length - 1].relevance);
});

test.each(['aroma habis hujan', 'wangi setelah hujan', 'the smell after rain'])(
  'pencarian suasana hujan tetap menghasilkan parfum tanpa model: %s', query => {
    const results = fallback(query);
    expect(results.length).toBeGreaterThan(0);
    expect(results.slice(0, 10).every(({ fragrance }) => fragrance.accords.includes('woody'))).toBe(true);
  },
);

test.each(['parfum untuk siang', 'wangi untuk siang hari', 'perfume for daytime'])(
  'menemukan parfum untuk siang ketika model tidak tersedia: %s', query => {
    const results = fallback(query);
    expect(results.length).toBeGreaterThan(0);
    expect(results.slice(0, 10).every(({ fragrance }) =>
      fragrance.occasions.some(occasion => ['Kuliah', 'Santai'].includes(occasion)),
    )).toBe(true);
  },
);

test('filter accord tetap diterapkan pada pencarian suasana', () => {
  const results = fallback('Wangi kayak habis hujan di hutan', 'green');
  expect(results.length).toBeGreaterThan(0);
  expect(results.every(({ fragrance }) => fragrance.accords.includes('green'))).toBe(true);
});

test('kueri tanpa makna dikenal tidak menghasilkan rekomendasi acak', () => {
  expect(fallback('qwxzv-tidak-ada')).toEqual([]);
  expect(fallback('parfum bukan untuk kerja')).toEqual([]);
});

test('nama parfum persis tetap didahulukan dari hasil semantic', () => {
  const target = CATALOG.find(item => item.name === 'CK One');
  const scores = new Map([[target.id, 0.4], [CATALOG[0].id, 0.95]]);
  expect(rankFragrances(getKeywordMatches(catalog, target.name), scores)[0].fragrance.id).toBe(target.id);
});
