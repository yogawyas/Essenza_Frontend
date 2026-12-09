import { useCallback, useEffect, useState } from 'react';
import { listSavedScentlists } from '../../backend/client/scentlistSocial';

export function useSavedScentlists(userId, enabled, navigation) {
  const [result, setResult] = useState({ lists: [], status: 'idle' });
  const refresh = useCallback(async () => {
    if (!userId || !enabled) return;
    setResult(current => ({ ...current, status: 'loading' }));
    try {
      const data = await listSavedScentlists();
      const lists = data.map(({ collection, author_id, author_name }) => ({
        ...collection,
        entryId: `${author_id}:${collection.id}`,
        authorId: author_id,
        publicAuthor: { id: author_id, name: author_name },
      }));
      setResult({ lists, status: 'ready' });
    } catch {
      setResult(current => ({ ...current, status: 'error' }));
    }
  }, [userId, enabled]);
  useEffect(() => {
    refresh();
    return navigation.addListener('focus', refresh);
  }, [refresh, navigation]);
  return { ...result, refresh };
}
