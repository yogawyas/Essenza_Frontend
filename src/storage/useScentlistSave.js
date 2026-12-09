import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { getScentlistSaved, setScentlistSaved } from '../../backend/client/scentlistSocial';

export function useScentlistSave(ownerId, listId, enabled) {
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('idle');
  const [attempt, setAttempt] = useState(0);
  const pending = useRef(false);
  useEffect(() => {
    let active = true;
    setSaved(null);
    if (enabled && ownerId && listId) {
      setStatus('loading');
      getScentlistSaved(ownerId, listId)
        .then(value => { if (active) { setSaved(value); setStatus('ready'); } })
        .catch(() => { if (active) setStatus('error'); });
    }
    return () => { active = false; };
  }, [ownerId, listId, enabled, attempt]);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  const toggle = async () => {
    if (saved === null || pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      setSaved(await setScentlistSaved(ownerId, listId, !saved));
    } catch {
      Alert.alert('Could not update saved scentlist', 'Check your connection and try again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return { saved, busy, toggle, status, retry };
}
