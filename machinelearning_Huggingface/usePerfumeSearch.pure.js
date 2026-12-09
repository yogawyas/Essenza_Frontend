/**
 * PURE SEMANTIC SEARCH Hook
 * 100% mengandalkan model ML tanpa keyword matching
 */
import { useEffect, useMemo, useState } from 'react';
import { buildSearchCatalog, rankFragrances, filterByAccord } from './catalogSearch.pure';
import { scoreCatalog } from './embeddingIndex';
import {
  getSearchCatalog,
  hasSemanticModel,
  logSemanticFailure,
  prepareSearch,
  watchIndexProgress,
} from './semanticSearch';

const SEARCH_DEBOUNCE_MS = 300;
const MIN_QUERY_LENGTH = 2; // Minimal 2 karakter untuk semantic search

export function usePerfumeSearch({ query, accord, active, alphabetical }) {
  const text = query.trim();
  const [setup, setSetup] = useState(null);
  const [result, setResult] = useState(null);

  // Setup model (sekali saja)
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
  
  // Pure semantic search - TIDAK ada keyword matching
  useEffect(() => {
    setResult(null);
    
    // Jika query terlalu pendek, tidak perlu semantic search
    if (!active || !text || text.length < MIN_QUERY_LENGTH || !index) {
      return;
    }
    
    let current = true;
    const timer = setTimeout(async () => {
      try {
        // 🔥 PURE SEMANTIC: Encode query tanpa preprocessing
        const queryVector = await index.encode(text.slice(0, 512), 'query');
        
        if (current) {
          // 🔥 PURE SEMANTIC: Score semua parfum
          const filteredCatalog = filterByAccord(index.catalog, accord);
          const scores = scoreCatalog(
            filteredCatalog,
            index.vectors,
            queryVector,
          );
          
          setResult({
            index,
            text,
            accord,
            scores,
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
  
  // 🎯 PURE SEMANTIC RANKING
  const results = useMemo(() => {
    if (!active) {
      return [];
    }
    
    // Jika tidak ada query, tampilkan semua (atau kosong)
    if (!text || text.length < MIN_QUERY_LENGTH) {
      return [];
    }
    
    // Jika scores belum ready, return empty
    if (!scores) {
      return [];
    }
    
    // 🔥 RANKING MURNI BERDASARKAN SEMANTIC SIMILARITY
    const ranked = rankFragrances(
      filterByAccord(index.catalog, accord),
      scores,
      text,
    );
    
    // Sort alfabetis jika diminta (optional UX feature)
    if (alphabetical) {
      ranked.sort((a, b) => a.fragrance.name.localeCompare(b.fragrance.name));
    }
    
    return ranked;
  }, [active, text, accord, scores, alphabetical, index]);

  return {
    results,
    status: setup?.status,
    progress: setup?.percent,
    searching: Boolean(active && text && text.length >= MIN_QUERY_LENGTH && index && !currentResult),
    queryFailed: currentResult?.scores === null,
    isEmpty: results.length === 0 && !query,
    noResults: text.length >= MIN_QUERY_LENGTH && results.length === 0 && scores !== null,
  };
}
