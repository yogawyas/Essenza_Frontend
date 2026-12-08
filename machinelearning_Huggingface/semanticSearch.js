import AsyncStorage from '@react-native-async-storage/async-storage';
import { CATALOG } from '../src/domain/catalog';
import { buildSearchCatalog } from './catalogSearch';
import { createEncoder } from './encoder';
import { prepareIndex, scoreCatalog } from './embeddingIndex';
import modelBundle from './modelBundle';

export const hasSemanticModel = Boolean(modelBundle);
let searchCatalog;
let initialization;
let progress = 0;
const listeners = new Set();

export function getSearchCatalog() {
  searchCatalog ??= buildSearchCatalog(CATALOG);
  return searchCatalog;
}

export function watchIndexProgress(listener) {
  listeners.add(listener);
  listener(progress);
  return () => listeners.delete(listener);
}

export function logSemanticFailure(stage, error) {
  if (__DEV__) {
    console.warn(`[Essenza semantic model] ${stage} failed:`, error);
  }
}

export function prepareSearch() {
  if (!initialization) {
    progress = 0;
    initialization = (async () => {
      const { model, tokenizer, manifest, catalogIndex } = await modelBundle.load();
      const encode = createEncoder(model, tokenizer, manifest);
      const catalog = getSearchCatalog();
      const vectors = await prepareIndex({
        catalog,
        encode,
        modelVersion: manifest.version,
        bundledIndex: catalogIndex,
        storage: AsyncStorage,
        report: (completed, total) => {
          progress = Math.round((completed / total) * 100);
          listeners.forEach(listener => listener(progress));
        },
      });
      return { catalog, encode, vectors };
    })().catch(error => {
      initialization = undefined;
      logSemanticFailure('Initialization', error);
      throw error;
    });
  }
  return initialization;
}

export async function scoreSemanticQuery(query) {
  const index = await prepareSearch();
  const vector = await index.encode(query.slice(0, 512), 'query');
  return scoreCatalog(index.catalog, index.vectors, vector);
}

