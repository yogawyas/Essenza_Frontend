import { useEffect, useMemo, useState } from 'react';
import { getKeywordMatches, rankFragrances } from './catalogSearch';
import { scoreCatalog } from './embeddingIndex';
import {
  getSearchCatalog,
  hasSemanticModel,
  logSemanticFailure,
  prepareSearch,
  watchIndexProgress,
} from './semanticSearch';

const SEARCH_DEBOUNCE_MS = 300;

export function usePerfumeSearch({ query, accord, active, alphabetical }) {
  const text = query.trim();
  const [setup, setSetup] = useState(null);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!active || !hasSemanticModel) {
      return;
    }
    let listening = true;
    const report = percent => setSetup({ status: 'preparing', percent });
    const unsubscribe = watchIndexProgress(report);
    prepareSearch().then(
      index => listening && setSetup({ status: 'ready', index }),
      () => listening && setSetup({ status: 'unavailable' }),
    );
    return () => {
      listening = false;
      unsubscribe();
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
      } catch (error) {
        logSemanticFailure('Search query', error);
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
