import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { countUnreadNotifications } from '../../backend/client/scentlistSocial';
import { useSession } from './SessionContext';
import { syncActivity } from './activityNotifications';

const REFRESH_MS = 60000;

// Unread notification count for the signed-in Supabase account. It refreshes
// when the screen gains focus, when the app returns to the foreground, and
// every minute while the screen is visible.
export function useUnreadNotifications(navigation) {
  const { session } = useSession();
  const cloud = session?.mode === 'supabase' ? session.userId : null;
  const [count, setCount] = useState(0);
  const revision = useRef(0);

  const refresh = useCallback(async () => {
    if (!cloud) return;
    const request = ++revision.current;
    try {
      const value = await countUnreadNotifications();
      if (revision.current === request) setCount(Number(value) || 0);
      await syncActivity(cloud);
    } catch {
      // Keep the last known count; the next refresh will try again.
    }
  }, [cloud]);

  useEffect(() => {
    setCount(0);
    if (!cloud) return;
    let timer = null;
    const start = () => {
      refresh();
      clearInterval(timer);
      timer = setInterval(refresh, REFRESH_MS);
    };
    const stop = () => {
      clearInterval(timer);
      timer = null;
    };
    const focused = navigation?.isFocused?.() ?? true;
    if (focused) start();
    const removeFocus = navigation?.addListener?.('focus', start);
    const removeBlur = navigation?.addListener?.('blur', stop);
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active' && (navigation?.isFocused?.() ?? true)) start();
      else if (state !== 'active') stop();
    });
    return () => {
      revision.current += 1;
      stop();
      removeFocus?.();
      removeBlur?.();
      appState.remove();
    };
  }, [cloud, navigation, refresh]);

  return count;
}
