import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { getFollowSummary, setFollow } from '../../backend/client/profileConnections';

export function useFollowSummary(userId, addListener) {
  const [summary, setSummary] = useState(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const revision = useRef(0);
  const pending = useRef(false);

  const refresh = useCallback(async () => {
    if (!userId || pending.current) {
      return;
    }
    const request = ++revision.current;
    setFailed(false);
    try {
      const data = await getFollowSummary(userId);
      if (revision.current === request) {
        setSummary(data);
      }
    } catch {
      if (revision.current === request) {
        setFailed(true);
      }
    }
  }, [userId]);

  useEffect(() => {
    refresh();
    const remove = addListener?.('focus', refresh);
    return () => {
      revision.current += 1;
      remove?.();
    };
  }, [addListener, refresh]);

  const toggle = async () => {
    if (pending.current || !summary) {
      return;
    }
    pending.current = true;
    const request = ++revision.current;
    setSaving(true);
    try {
      const data = await setFollow(userId, !summary.isFollowing);
      if (revision.current === request) {
        setSummary(data);
      }
    } catch {
      if (revision.current === request) {
        Alert.alert('Could not update follow', 'Check your connection and try again.');
      }
    } finally {
      pending.current = false;
      if (revision.current === request) {
        setSaving(false);
      }
    }
  };

  return { summary, failed, saving, refresh, toggle };
}
