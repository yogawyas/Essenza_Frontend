import { useEffect, useState } from 'react';
import {
  hasSemanticModel,
  logSemanticFailure,
  scoreSemanticQuery,
} from './semanticSearch';

export function useSemanticScores(query) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!hasSemanticModel || !query) return;
    let active = true;
    scoreSemanticQuery(query).then(scores => {
      if (active) setResult({ query, scores });
    }).catch(error => logSemanticFailure('Recommendation', error));
    return () => { active = false; };
  }, [query]);
  return query && result?.query === query ? result.scores : undefined;
}

