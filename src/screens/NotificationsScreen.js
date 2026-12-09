import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  listNotifications,
  markNotificationsSeen,
  NOTIFICATION_PAGE_SIZE,
} from '../../backend/client/scentlistSocial';
import { useAppNavigation } from '../navigation/types';
import { useSession } from '../storage/SessionContext';
import { Button, Empty } from '../ui/components';
import { Avatar, DesignScreen, PageHeader, designStyles } from '../ui/design';
import { timeAgo } from '../ui/ScentlistComments';
import { colors, s, sans, sansBold } from '../ui/theme';

export function describeNotification(item) {
  const list = item.listTitle ? '“' + item.listTitle + '”' : 'your scentlist';
  if (item.kind === 'follow') return 'started following you';
  if (item.kind === 'save') return 'saved ' + list;
  if (item.kind === 'like') return 'liked ' + list;
  return 'commented on ' + list;
}

export function NotificationsScreen() {
  const nav = useAppNavigation();
  const { session } = useSession();
  const cloud = session?.mode === 'supabase';
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState(cloud ? 'loading' : 'local');
  const [more, setMore] = useState(false);
  const [seenBefore, setSeenBefore] = useState(null);
  const revision = useRef(0);

  // Mark everything read once per visit; keep the previous visit time so the
  // rows that arrived since then stay highlighted while the screen is open.
  useEffect(() => {
    if (!cloud) return;
    let active = true;
    markNotificationsSeen()
      .then(previous => {
        const time = Date.parse(previous);
        if (active) setSeenBefore(Number.isNaN(time) ? -Infinity : time);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [cloud]);

  const load = useCallback(
    async offset => {
      if (!cloud) return;
      const request = ++revision.current;
      if (!offset) setStatus(current => (current === 'ready' ? current : 'loading'));
      try {
        const page = (await listNotifications(offset)) ?? [];
        if (revision.current !== request) return;
        setItems(current => (offset ? [...current, ...page] : page));
        setMore(page.length === NOTIFICATION_PAGE_SIZE);
        setStatus('ready');
      } catch {
        if (revision.current === request) setStatus('error');
      }
    },
    [cloud],
  );

  useEffect(() => {
    load(0);
    const remove = nav.addListener?.('focus', () => load(0));
    return () => {
      revision.current += 1;
      remove?.();
    };
  }, [load, nav]);

  const open = item => {
    if (item.kind === 'follow') {
      nav.navigate('OtherProfile', { id: item.actorId });
    } else {
      nav.navigate('List', { id: item.listId });
    }
  };

  return (
    <DesignScreen
      paper
      header={<PageHeader title="Notifications" onBack={nav.goBack} />}
    >
      {status === 'local' ? (
        <Empty
          title="No notifications"
          body="Sign in with an Essenza account to see follows, likes and comments."
        />
      ) : null}
      {status === 'loading' ? (
        <Text style={designStyles.caption}>Loading notifications…</Text>
      ) : null}
      {status === 'error' ? (
        <Empty
          title="Notifications unavailable"
          body="Check your connection and try again."
          action="Try Again"
          onAction={() => load(0)}
        />
      ) : null}
      {status === 'ready' && !items.length ? (
        <Empty title="No notifications" body="You’re all caught up." />
      ) : null}
      {items.map(item => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          onPress={() => open(item)}
          style={[
            styles.row,
            seenBefore !== null &&
              Date.parse(item.createdAt) > seenBefore &&
              styles.unread,
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'View profile: ' + item.actorName}
            onPress={() => nav.navigate('OtherProfile', { id: item.actorId })}
          >
            <Avatar photoUri={item.photoUri} size={42} />
          </Pressable>
          <View style={s.flex}>
            <Text style={styles.text}>
              <Text style={styles.name}>{item.actorName || 'Essenza member'}</Text>
              {' ' + describeNotification(item)}
              <Text style={styles.time}>{'  ' + timeAgo(item.createdAt)}</Text>
            </Text>
            {item.body ? (
              <Text style={styles.quote} numberOfLines={2}>
                {item.body}
              </Text>
            ) : null}
          </View>
        </Pressable>
      ))}
      {status === 'ready' && more ? (
        <Button
          label="Load More"
          variant="secondary"
          onPress={() => load(items.length)}
        />
      ) : null}
    </DesignScreen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  unread: {
    backgroundColor: '#EEF3EA',
    marginHorizontal: -16,
    paddingHorizontal: 16,
  },
  text: { fontFamily: sans, fontSize: 14, lineHeight: 20, color: colors.ink },
  name: { fontFamily: sansBold, color: colors.green },
  time: { fontFamily: sans, fontSize: 12, color: colors.muted },
  quote: { ...s.body, marginTop: 4, color: colors.muted },
});
