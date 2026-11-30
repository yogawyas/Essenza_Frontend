import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const LIMIT = 10;
const emptyHistory = () => ({ accounts: [], perfumes: [] });

function cleanEntries(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  return value.filter(item => {
    if (typeof item !== 'string' || !item.trim() || item.length > 100) return false;
    const key = item.trim().toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, LIMIT);
}

export function useSearchHistory(session) {
  const owner = session?.userId || session?.email || 'local';
  const key = '@essenza/search-history-v1/' + encodeURIComponent(owner);
  const [stored, setStored] = useState({ key: null, value: emptyHistory() });
  const current = useRef(null);
  const writes = useRef(Promise.resolve());

  useEffect(() => {
    let active = true;
    current.current = null;
    setStored({ key, value: emptyHistory() });
    AsyncStorage.getItem(key).then(raw => {
      let parsed = {};
      try { parsed = raw ? JSON.parse(raw) : {}; } catch { /* Ignore damaged local history. */ }
      const value = { accounts: cleanEntries(parsed?.accounts), perfumes: cleanEntries(parsed?.perfumes) };
      if (active) {
        current.current = { key, value };
        setStored({ key, value });
      }
    }).catch(() => {
      if (active) current.current = { key, value: emptyHistory() };
    });
    return () => { active = false; current.current = null; };
  }, [key]);

  const update = useCallback((category, transform) => {
    if (!['accounts', 'perfumes'].includes(category) || current.current?.key !== key) return;
    const value = { ...current.current.value, [category]: transform(current.current.value[category]) };
    current.current = { key, value };
    setStored({ key, value });
    writes.current = writes.current.catch(() => {}).then(() => AsyncStorage.setItem(key, JSON.stringify(value)));
    writes.current.catch(() => {});
  }, [key]);

  const add = useCallback((category, query) => {
    const term = query.trim().slice(0, 100);
    if (!term) return;
    update(category, entries => [term, ...entries.filter(item => item.toLocaleLowerCase() !== term.toLocaleLowerCase())].slice(0, LIMIT));
  }, [update]);
  const remove = useCallback((category, query) => update(category, entries => entries.filter(item => item !== query)), [update]);
  const clear = useCallback(category => update(category, () => []), [update]);
  return { history: stored.key === key ? stored.value : emptyHistory(), add, remove, clear };
}
