import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import {
  CONNECTION_PAGE_SIZE,
  listConnections,
} from '../../backend/client/profileConnections';
import { useAppNavigation } from '../navigation/types';
import { useSession } from '../storage/SessionContext';
import { Button } from '../ui/components';
import {
  Avatar, DesignIcon, DesignScreen, PageHeader, Segmented, designStyles,
} from '../ui/design';
import { s } from '../ui/theme';

export function ProfileConnectionsScreen({ userId, name, section }) {
  const nav = useAppNavigation();
  const { session } = useSession();
  const [tab, setTab] = useState(section === 'following' ? 'following' : 'followers');
  return (
    <DesignScreen
      paper
      contentStyle={styles.content}
      header={<PageHeader title={name || 'Profile'} onBack={nav.goBack} />}
    >
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'followers', label: 'Followers' },
          { value: 'following', label: 'Following' },
        ]}
      />
      <ConnectionsList
        key={userId + ':' + tab}
        userId={userId}
        section={tab}
        onOpen={id => {
          if (id === session?.userId) {
            nav.navigate('Home', { screen: 'Profile' });
          } else {
            nav.navigate('OtherProfile', { id });
          }
        }}
      />
    </DesignScreen>
  );
}

function ConnectionsList({ userId, section, onOpen }) {
  const [items, setItems] = useState([]);
  const [hasMore, setHasMore] = useState(true);
  const [status, setStatus] = useState('loading');
  const loading = useRef(false);
  const mounted = useRef(false);
  const requestId = useRef(0);

  const load = useCallback(async offset => {
    if (loading.current) {
      return;
    }
    loading.current = true;
    const request = ++requestId.current;
    setStatus('loading');
    try {
      const page = await listConnections(userId, section, offset);
      if (mounted.current && request === requestId.current) {
        setItems(current => [...current, ...page]);
        setHasMore(page.length === CONNECTION_PAGE_SIZE);
        setStatus('ready');
      }
    } catch {
      if (mounted.current && request === requestId.current) {
        setStatus('error');
      }
    } finally {
      if (request === requestId.current) {
        loading.current = false;
      }
    }
  }, [section, userId]);

  useEffect(() => {
    mounted.current = true;
    load(0);
    return () => {
      mounted.current = false;
      requestId.current += 1;
      loading.current = false;
    };
  }, [load]);

  return (
    <>
      {items.map(account => (
        <Pressable
          key={account.id}
          accessibilityRole="button"
          accessibilityLabel={'View profile: ' + account.name}
          style={[s.row, styles.accountRow]}
          onPress={() => onOpen(account.id)}
        >
          <Avatar size={44} photoUri={account.photoUri} />
          <Text style={[s.flex, designStyles.strong]}>{account.name}</Text>
          <DesignIcon name="chevron" />
        </Pressable>
      ))}
      {status === 'loading' && <Text style={designStyles.caption}>Loading…</Text>}
      {status === 'error' && (
        <Button label="Try Again" onPress={() => load(items.length)} />
      )}
      {status === 'ready' && !items.length && (
        <Text style={designStyles.caption}>
          {section === 'followers' ? 'No followers to show.' : 'No accounts to show.'}
        </Text>
      )}
      {status === 'ready' && items.length > 0 && hasMore && (
        <Button label="Load More" variant="secondary" onPress={() => load(items.length)} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 16 },
  accountRow: { minHeight: 48 },
});
