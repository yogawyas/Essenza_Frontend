import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const LIMIT = 10;
const emptyHistory = () => ({ accounts: [], perfumes: [] });

export function historyEntryKey(entry) {
  return typeof entry === 'string' ? 'query:' + entry.trim().toLocaleLowerCase() : 'profile:' + entry.id;
}

function profileEntry(value) {
  if (typeof value?.id !== 'string' || !value.id || value.id.length > 100 ||
      typeof value.name !== 'string' || !value.name.trim() || value.name.length > 100) return null;
  const { id, name, photoUri } = value;
  return {
    id,
    name,
    ...(typeof photoUri === 'string' && photoUri.length <= 100000 ? { photoUri } : {}),
  };
}

function cleanEntries(value, allowProfiles = false) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  return value.map(item => {
    if (typeof item === 'string') return item.trim().slice(0, 100) || null;
    return allowProfiles ? profileEntry(item) : null;
  }).filter(item => {
    if (!item) return false;
    const key = historyEntryKey(item);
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
      const value = { accounts: cleanEntries(parsed?.accounts, true), perfumes: cleanEntries(parsed?.perfumes) };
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
    update(category, entries => [term, ...entries.filter(item => historyEntryKey(item) !== historyEntryKey(term))].slice(0, LIMIT));
  }, [update]);
  const addProfile = useCallback((account, query) => {
    const profile = profileEntry(account);
    if (!profile) return;
    const replaced = new Set([historyEntryKey(profile), historyEntryKey(query), historyEntryKey(profile.name)]);
    update('accounts', entries => [profile, ...entries.filter(item => !replaced.has(historyEntryKey(item)))].slice(0, LIMIT));
  }, [update]);
  const remove = useCallback((category, entry) =>
    update(category, entries => entries.filter(item => historyEntryKey(item) !== historyEntryKey(entry))),
  [update]);
  const clear = useCallback(category => update(category, () => []), [update]);
  return { history: stored.key === key ? stored.value : emptyHistory(), add, addProfile, remove, clear };
}
