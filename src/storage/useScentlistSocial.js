import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import {
  addScentlistComment,
  deleteScentlistComment,
  getScentlistSocial,
  setScentlistLike,
} from '../../backend/client/scentlistSocial';

// Likes and comments of a scentlist stored in Supabase. Pass a null ownerId
// for scentlists that only exist on this device.
export function useScentlistSocial(ownerId, listId) {
  const enabled = Boolean(ownerId && listId);
  const [social, setSocial] = useState(null);
  const [status, setStatus] = useState(enabled ? 'loading' : 'idle');
  const [saving, setSaving] = useState(false);
  const revision = useRef(0);
  const pending = useRef(false);

  const refresh = useCallback(async () => {
    if (!enabled) {
      return;
    }
    const request = ++revision.current;
    setStatus(current => (current === 'ready' ? current : 'loading'));
    try {
      const data = await getScentlistSocial(ownerId, listId);
      if (revision.current === request) {
        setSocial(data);
        setStatus('ready');
      }
    } catch {
      if (revision.current === request) {
        setStatus('error');
      }
    }
  }, [enabled, ownerId, listId]);

  useEffect(() => {
    setSocial(null);
    setStatus(enabled ? 'loading' : 'idle');
    refresh();
    return () => {
      revision.current += 1;
    };
  }, [enabled, refresh]);

  const run = async (action, failureTitle) => {
    if (pending.current) {
      return false;
    }
    pending.current = true;
    const request = ++revision.current;
    setSaving(true);
    try {
      const data = await action();
      if (revision.current === request) {
        setSocial(data);
        setStatus('ready');
      }
      return true;
    } catch (error) {
      Alert.alert(
        failureTitle,
        error?.code === '54000'
          ? error.message
          : 'Check your connection and try again.',
      );
      return false;
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  return {
    enabled,
    social,
    status,
    saving,
    refresh,
    toggleLike: () =>
      social &&
      run(
        () => setScentlistLike(ownerId, listId, !social.liked),
        'Could not update like',
      ),
    addComment: body =>
      run(() => addScentlistComment(ownerId, listId, body), 'Could not post comment'),
    deleteComment: id =>
      run(() => deleteScentlistComment(id), 'Could not delete comment'),
  };
}
