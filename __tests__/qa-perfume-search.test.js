// QA: pencarian & filter parfum, termasuk fallback keyword saat semantic search gagal.
// Model TFLite, encoder, dan index embedding di-mock sehingga test tidak memuat model asli.
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { CATALOG } from '../src/domain/catalog';
import { matchesQuery } from '../src/domain/search';
import {
  buildSearchCatalog,
  getKeywordMatches,
  rankFragrances,
} from '../machinelearning_Huggingface/catalogSearch';
import { usePerfumeSearch } from '../machinelearning_Huggingface/usePerfumeSearch';

const mockLoad = jest.fn();
const mockEncode = jest.fn();
const mockScore = jest.fn();
jest.mock('../machinelearning_Huggingface/modelBundle', () => ({
  __esModule: true,
  default: { load: (...args) => mockLoad(...args) },
}));
jest.mock('../machinelearning_Huggingface/encoder', () => ({
  createEncoder: () => (...args) => mockEncode(...args),
}));
jest.mock('../machinelearning_Huggingface/embeddingIndex', () => ({
  prepareIndex: jest.fn(async () => 'vectors'),
  scoreCatalog: (...args) => mockScore(...args),
}));

const searchCatalog = buildSearchCatalog(CATALOG);
const search = (query, accord) =>
  rankFragrances(getKeywordMatches(searchCatalog, query, accord));
const target = CATALOG[0];

describe('Pencarian keyword & filter (tanpa model)', () => {
  test('SRCH-01 nama parfum persis menempati peringkat pertama', () => {
    expect(search(target.name)[0].fragrance.id).toBe(target.id);
  });

  test('SRCH-02 query kosong mengembalikan seluruh katalog', () => {
    expect(search('')).toHaveLength(CATALOG.length);
  });

  test('SRCH-03 filter accord hanya menampilkan parfum dengan accord tersebut', () => {
    const results = search('', 'woody');
    const expected = CATALOG.filter(item => item.accords.includes('woody'));
    expect(results).toHaveLength(expected.length);
    expect(results.every(r => r.fragrance.accords.includes('woody'))).toBe(true);
  });

  test('SRCH-04 filter accord tetap berlaku walau nama parfum cocok', () => {
    const missing = ['citrus', 'fresh', 'woody', 'floral', 'sweet', 'musky', 'spicy', 'green']
      .find(accord => !target.accords.includes(accord));
    expect(search(target.name, missing).map(r => r.fragrance.id)).not.toContain(target.id);
  });

  test('SRCH-05 kata kunci Bahasa Indonesia ("kayu") dipetakan ke accord "woody"', () => {
    const results = search('parfum kayu');
    expect(results.length).toBeGreaterThan(0);
    const byId = new Map(searchCatalog.map(entry => [entry.id, entry]));
    expect(results.every(r => byId.get(r.fragrance.id).vocabulary.has('woody'))).toBe(true);
  });

  test('SRCH-06 query yang tidak cocok apa pun mengembalikan daftar kosong', () => {
    expect(search('qwxzv-tidak-ada')).toEqual([]);
  });

  test('SRCH-07 matchesQuery tidak peka huruf besar & aksen', () => {
    expect(matchesQuery('  creme brulee ', 'Crème', 'Brûlée')).toBe(true);
    expect(matchesQuery('vanilla', 'Rose', undefined)).toBe(false);
  });
});

describe('usePerfumeSearch: semantic search & fallback', () => {
  let latest;
  function Probe(props) {
    latest = usePerfumeSearch(props);
    return null;
  }
  const wait = ms =>
    act(async () => {
      await new Promise(resolve => setTimeout(resolve, ms));
    });
  async function mount(props) {
    let renderer;
    await act(async () => {
      renderer = ReactTestRenderer.create(<Probe {...props} />);
    });
    await wait(400); // melewati debounce 300 ms
    return renderer;
  }

  beforeEach(() => {
    mockLoad.mockReset();
    mockEncode.mockReset();
    mockScore.mockReset();
  });

  // Urutan penting: modul menyimpan index yang sudah siap, dan me-reset bila gagal dimuat.
  test('SRCH-08 model gagal dimuat → status "unavailable" dan hasil keyword tetap tampil', async () => {
    mockLoad.mockRejectedValue(new Error('model missing'));
    const renderer = await mount({ query: target.name, accord: null, active: true });
    expect(latest.status).toBe('unavailable');
    expect(latest.searching).toBe(false);
    expect(latest.results[0].fragrance.id).toBe(target.id);
    expect(mockEncode).not.toHaveBeenCalled();
    await act(async () => renderer.unmount());
  });

  test('SRCH-09 encoder query gagal → queryFailed=true dan hasil keyword tetap tampil', async () => {
    mockLoad.mockResolvedValue({ model: {}, tokenizer: {}, manifest: { version: 't' }, catalogIndex: null });
    mockEncode.mockRejectedValue(new Error('inference crashed'));
    const renderer = await mount({ query: target.name, accord: null, active: true });
    expect(latest.status).toBe('ready');
    expect(latest.queryFailed).toBe(true);
    expect(latest.searching).toBe(false);
    expect(latest.results[0].fragrance.id).toBe(target.id);
    await act(async () => renderer.unmount());
  });

  test('SRCH-10 semantic search berhasil → parfum dengan similarity tinggi ikut tampil', async () => {
    const semantic = CATALOG[1];
    mockEncode.mockResolvedValue(new Float32Array(4));
    mockScore.mockReturnValue(new Map([[semantic.id, 0.9], [CATALOG[2].id, 0.1]]));
    const renderer = await mount({ query: 'qwxzv makna', accord: null, active: true });
    expect(latest.queryFailed).toBe(false);
    expect(latest.results.map(r => r.fragrance.id)).toEqual([semantic.id]);
    expect(mockEncode).toHaveBeenCalledWith('qwxzv makna', 'query');
    await act(async () => renderer.unmount());
  });

  test('SRCH-11 urut A-Z dan filter accord diterapkan pada hasil hook', async () => {
    mockEncode.mockRejectedValue(new Error('offline'));
    const renderer = await mount({ query: '', accord: 'floral', active: true, alphabetical: true });
    const names = latest.results.map(r => r.fragrance.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(latest.results.every(r => r.fragrance.accords.includes('floral'))).toBe(true);
    await act(async () => renderer.unmount());
  });

  test('SRCH-12 tab pencarian parfum tidak aktif → tidak ada hasil', async () => {
    const renderer = await mount({ query: target.name, accord: null, active: false });
    expect(latest.results).toEqual([]);
    await act(async () => renderer.unmount());
  });
});
