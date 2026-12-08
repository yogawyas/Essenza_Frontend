import { useEffect, useState } from 'react';
import { getSupabase } from '../../backend/client/supabase';

const empty = { lists: [], status: 'idle' };

export function usePublicScentlists(userId) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    async function fetchLists() {
      setResult({ userId, lists: [], status: 'loading' });
      try {
        const { data, error } = await getSupabase().rpc('list_public_essenza_scentlists');
        if (error) throw error;
        const lists = (data ?? []).map(({ collection, author_id, author_name }) => ({
          ...collection,
          entryId: author_id + ':' + collection.id,
          authorId: author_id,
          publicAuthor: { id: author_id, name: author_name },
        }));
        if (active) setResult({ userId, lists, status: 'ready' });
      } catch {
        if (active) setResult({ userId, lists: [], status: 'error' });
      }
    }
    fetchLists();
    return () => { active = false; };
  }, [attempt, userId]);
  return {
    ...(userId && result?.userId === userId ? result : empty),
    retry: () => setAttempt(value => value + 1),
  };
}

export function openScentlist(nav, list) {
  if (list.publicAuthor) {
    nav.navigate('List', {
      id: list.entryId,
      publicCollection: list,
      publicAuthor: list.publicAuthor,
    });
  } else {
    nav.navigate('List', { id: list.id });
  }
}

