import { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CATALOG } from '../src/domain/catalog';
import {
  buildSearchCatalog,
  getKeywordMatches,
  rankFragrances,
} from './catalogSearch';
import { createEncoder } from './encoder';
import { prepareIndex, scoreCatalog } from './embeddingIndex';
import modelBundle from './modelBundle';

const SEARCH_DEBOUNCE_MS = 300;
let searchCatalog;
let initialization;
let progress = 0;
const listeners = new Set();

function getSearchCatalog() {
  searchCatalog ??= buildSearchCatalog(CATALOG);
  return searchCatalog;
}

function prepareSearch() {
  if (!initialization) {
    progress = 0;
    initialization = (async () => {
      const { model, tokenizer, manifest, catalogIndex } =
        await modelBundle.load();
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
      throw error;
    });
  }
  return initialization;
}

export function usePerfumeSearch({ query, accord, active, alphabetical }) {
  const text = query.trim();
  const [setup, setSetup] = useState(null);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!active || !modelBundle) {
      return;
    }
    let listening = true;
    const report = percent => setSetup({ status: 'preparing', percent });
    listeners.add(report);
    report(progress);
    prepareSearch().then(
      index => listening && setSetup({ status: 'ready', index }),
      () => listening && setSetup({ status: 'unavailable' }),
    );
    return () => {
      listening = false;
      listeners.delete(report);
    };
  }, [active]);

  const index = setup?.index;
  useEffect(() => {
    setResult(null);
    if (!active || !text || !index) {
      return;
    }
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const queryVector = await index.encode(text.slice(0, 512), 'query');
        if (current) {
          setResult({
            index,
            text,
            accord,
            scores: scoreCatalog(
              index.catalog,
              index.vectors,
              queryVector,
              accord,
            ),
          });
        }
      } catch {
        if (current) {
          setResult({ index, text, accord, scores: null });
        }
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [active, text, accord, index]);

  const currentResult =
    active &&
    result?.index === index &&
    result?.text === text &&
    result?.accord === accord
      ? result
      : null;
  const scores = currentResult?.scores;
  const results = useMemo(() => {
    if (!active) {
      return [];
    }
    const ranked = rankFragrances(
      getKeywordMatches(getSearchCatalog(), text, accord),
      scores,
    );
    if (alphabetical) {
      ranked.sort((a, b) => a.fragrance.name.localeCompare(b.fragrance.name));
    }
    return ranked;
  }, [active, text, accord, scores, alphabetical]);

  return {
    results,
    status: setup?.status,
    progress: setup?.percent,
    searching: Boolean(active && text && index && !currentResult),
    queryFailed: currentResult?.scores === null,
  };
}
