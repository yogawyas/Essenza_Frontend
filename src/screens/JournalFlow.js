import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRoute } from '@react-navigation/native';
import { fragranceById } from '../domain/catalog';
import { groupWearLogs, journalPerfumes } from '../domain/journal';
import { OCCASION_LABELS } from '../domain/models';
import { matchesQuery } from '../domain/search';
import { useAppNavigation } from '../navigation/types';
import { useApp } from '../storage/AppProvider';
import { Bottle, Chip, Empty } from '../ui/components';
import {
  DesignAction,
  DesignIcon,
  DesignScreen,
  PageHeader,
  SearchField,
  designStyles,
} from '../ui/design';
import { colors, s } from '../ui/theme';
import { useNow } from '../ui/useNow';
import { FragranceTags } from '../ui/FragranceTags';
import { ShelfEditor } from '../ui/ShelfEditor';
import { OptionSheet } from '../ui/OptionSheet';

const shelfLabels = {
  have: 'Owned',
  had: 'Used to',
  want: 'Wishlist',
  unfiled: 'Other perfumes',
};

function wearLogRows(groups) {
  return groups.flatMap(({ title, items }) => [
    { id: 'heading:' + title, title },
    ...items.map(log => ({ id: 'wear:' + log.id, log })),
  ]);
}

function Tools({ query, setQuery, placeholder, onSort }) {
  return (
    <View style={styles.tools}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Sort"
        hitSlop={styles.verticalHitSlop}
        onPress={onSort}
        style={styles.sort}
      >
        <DesignIcon name="collectionSort" />
        <Text style={designStyles.caption}>Sort</Text>
      </Pressable>
      <View style={s.flex}>
        <SearchField
          compact
          value={query}
          onChangeText={setQuery}
          placeholder={placeholder}
        />
      </View>
    </View>
  );
}

function changeSort(title, first, second, setter) {
  Alert.alert(title, undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: first, onPress: () => setter(false) },
    { text: second, onPress: () => setter(true) },
  ]);
}

function RecordRow({ fragrance, subtitle, onPress, trailing }) {
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={styles.recordLink}
      >
        <Bottle fragrance={fragrance} size={54} />
        <View style={s.flex}>
          <Text style={s.body}>{fragrance.brand}</Text>
          <Text numberOfLines={1} style={s.h3}>
            {fragrance.name}
          </Text>
          {subtitle ? (
            <Text style={designStyles.caption}>{subtitle}</Text>
          ) : null}
        </View>
      </Pressable>
      {trailing || <DesignIcon name="chevron" />}
    </View>
  );
}

export function JournalScreen() {
  const { state } = useApp();
  const nav = useAppNavigation();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [alphabetical, setAlphabetical] = useState(false);
  const items = journalPerfumes(state).filter(({ fragrance }) =>
    matchesQuery(query, fragrance.name, fragrance.brand),
  );
  items.sort((a, b) =>
    alphabetical
      ? a.fragrance.name.localeCompare(b.fragrance.name)
      : (b.logs[0]?.wornAt || '').localeCompare(a.logs[0]?.wornAt || ''),
  );
  const groups = Object.entries(shelfLabels).filter(
    ([key]) => status === 'all' || status === key,
  );
  const open = id => nav.navigate('JournalDetail', { id });
  return (
    <DesignScreen
      paper
      header={<PageHeader title="Journal" onBack={nav.goBack} />}
      contentStyle={styles.journalContent}
    >
      <Tools
        query={query}
        setQuery={setQuery}
        placeholder="Search in Journal"
        onSort={() =>
          changeSort('Sort journal', 'Most recent', 'Name A–Z', setAlphabetical)
        }
      />
      <View style={styles.journalFilters}>
        {[['all', 'All'], ...Object.entries(shelfLabels).slice(0, 3)].map(
          ([key, label]) => (
            <Chip
              pill
              key={key}
              label={label}
              selected={status === key}
              onPress={() => setStatus(key)}
            />
          ),
        )}
      </View>
      {groups.map(([key, label]) => {
        const rows = items.filter(item => item.status === key);
        return rows.length ? (
          <View key={key}>
            <Text style={designStyles.caption}>{label}</Text>
            {rows.map(({ fragrance, logs }) => (
              <RecordRow
                key={fragrance.id}
                fragrance={fragrance}
                onPress={() => open(fragrance.id)}
                trailing={
                  <DesignAction
                    name="darkMenu"
                    label={fragrance.name + ' options'}
                    onPress={() =>
                      Alert.alert(fragrance.name, undefined, [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Open journal',
                          onPress: () => open(fragrance.id),
                        },
                        {
                          text: 'Log wear',
                          onPress: () =>
                            nav.navigate('Wear', { fragranceId: fragrance.id }),
                        },
                      ])
                    }
                    style={styles.menu}
                  />
                }
                subtitle={
                  logs.length + (logs.length === 1 ? ' wear' : ' wears')
                }
              />
            ))}
          </View>
        ) : null;
      })}
      {!items.some(item => status === 'all' || status === item.status) ? (
        <Empty
          title="No fragrances here"
          body="Log a wear or add a perfume to your shelf to get started."
        />
      ) : null}
    </DesignScreen>
  );
}

export function JournalDetailScreen() {
  const { params } = useRoute();
  const { state, dispatch } = useApp();
  const nav = useAppNavigation();
  const now = useNow();
  const [query, setQuery] = useState('');
  const [ascending, setAscending] = useState(false);
  const [editingStatus, setEditingStatus] = useState(false);
  const fragrance = fragranceById(params?.id);
  const groups = groupWearLogs(
    state.logs.filter(
      log =>
        log.fragranceId === params?.id &&
        matchesQuery(query, log.note, OCCASION_LABELS[log.occasion]),
    ),
    now,
    ascending,
  );
  const logOptions = log =>
    Alert.alert('Journal entry', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Edit',
        onPress: () =>
          nav.navigate('Wear', { fragranceId: log.fragranceId, logId: log.id }),
      },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          Alert.alert(
            'Delete this entry?',
            'This will also update your wear statistics.',
            [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => dispatch({ type: 'deleteWear', id: log.id }),
              },
            ],
          ),
      },
    ]);
  const entries = fragrance && {
    data: wearLogRows(groups),
    keyExtractor: item => item.id,
    renderItem: ({ item }) =>
      item.log ? (
        <View style={[styles.entry, styles.entrySpacing]}>
          <View style={s.between}>
            <Text style={styles.entryTitle}>
              {new Date(item.log.wornAt).toLocaleDateString('en-GB')} ·{' '}
              {OCCASION_LABELS[item.log.occasion]}
            </Text>
            <DesignAction
              name="menu"
              label="Journal entry options"
              onPress={() => logOptions(item.log)}
            />
          </View>
          {item.log.note ? (
            <Text style={styles.note}>{item.log.note}</Text>
          ) : null}
        </View>
      ) : (
        <Text style={designStyles.caption}>{item.title}</Text>
      ),
    ListEmptyComponent: (
      <Empty
        title="No entries found"
        body={
          query
            ? 'Try another search.'
            : 'Your notes for this fragrance will appear here.'
        }
      />
    ),
  };
  return (
    <DesignScreen
      paper
      list={entries}
      header={
        <PageHeader title="Journal" onBack={nav.goBack}>
          {fragrance ? (
            <DesignAction
              name="darkMenu"
              label="Change journal category"
              onPress={() => setEditingStatus(true)}
              style={styles.menu}
            />
          ) : null}
        </PageHeader>
      }
    >
      {fragrance ? (
        <>
          <View style={styles.bottle}>
            <Bottle fragrance={fragrance} size={170} />
          </View>
          <View>
            <Text style={s.body}>{fragrance.brand}</Text>
            <Text style={s.h1}>{fragrance.name}</Text>
            <Text style={s.small}>{fragrance.description}</Text>
          </View>
          <FragranceTags accords={fragrance.accords} />
          <Tools
            query={query}
            setQuery={setQuery}
            placeholder="Search journal entries"
            onSort={() =>
              changeSort(
                'Sort entries',
                'Newest first',
                'Oldest first',
                setAscending,
              )
            }
          />
          {editingStatus ? (
            <ShelfEditor
              fragrance={fragrance}
              item={state.shelf.find(item => item.fragranceId === fragrance.id)}
              onClose={() => setEditingStatus(false)}
              onView={() => setEditingStatus(false)}
              finishLabel="Done"
            />
          ) : null}
        </>
      ) : (
        <Empty
          title="Fragrance unavailable"
          body="Choose another fragrance from your journal."
        />
      )}
    </DesignScreen>
  );
}

export function HistoryScreen() {
  const { state } = useApp();
  const nav = useAppNavigation();
  const now = useNow();
  const [query, setQuery] = useState('');
  const [ascending, setAscending] = useState(false);
  const groups = groupWearLogs(
    state.logs.filter(log => {
      const fragrance = fragranceById(log.fragranceId);
      return matchesQuery(query, fragrance?.name, fragrance?.brand, log.note);
    }),
    now,
    ascending,
  );
  const renderHistory = ({ item }) => {
    if (!item.log) {
      return <Text style={s.h2}>{item.title}</Text>;
    }
    const fragrance = fragranceById(item.log.fragranceId);
    return fragrance ? (
      <RecordRow
        fragrance={fragrance}
        subtitle={new Date(item.log.wornAt).toLocaleString('en-GB')}
        onPress={() =>
          nav.navigate('Wear', {
            fragranceId: item.log.fragranceId,
            logId: item.log.id,
          })
        }
      />
    ) : null;
  };
  return (
    <DesignScreen
      paper
      header={<PageHeader title="History" onBack={nav.goBack} />}
      contentStyle={styles.journalContent}
      list={{
        data: wearLogRows(groups),
        keyExtractor: item => item.id,
        renderItem: renderHistory,
        ListEmptyComponent: (
          <Empty
            title="No wear history"
            body="Recorded wears will appear here."
          />
        ),
      }}
    >
      <Tools
        query={query}
        setQuery={setQuery}
        placeholder="Search in History"
        onSort={() =>
          changeSort(
            'Sort history',
            'Newest first',
            'Oldest first',
            setAscending,
          )
        }
      />
    </DesignScreen>
  );
}

export function StatsScreen() {
  const { state } = useApp();
  const nav = useAppNavigation();
  const [query, setQuery] = useState('');
  const [alphabetical, setAlphabetical] = useState(false);
  const [sorting, setSorting] = useState(false);
  const rows = journalPerfumes(state).filter(
    row =>
      row.logs.length &&
      matchesQuery(query, row.fragrance.name, row.fragrance.brand),
  );
  rows.sort((a, b) =>
    alphabetical
      ? a.fragrance.name.localeCompare(b.fragrance.name)
      : b.logs.length - a.logs.length,
  );
  return (
    <DesignScreen
      paper
      header={<PageHeader title="Perfume Stats" onBack={nav.goBack} />}
      contentStyle={styles.statsContent}
    >
      <Tools
        query={query}
        setQuery={setQuery}
        placeholder="Search in Stats"
        onSort={() => setSorting(true)}
      />
      {rows.map(({ fragrance, logs }) => (
        <RecordRow
          key={fragrance.id}
          fragrance={fragrance}
          subtitle={
            'Worn ' + logs.length + (logs.length === 1 ? ' time' : ' times')
          }
          onPress={() => nav.navigate('JournalDetail', { id: fragrance.id })}
        />
      ))}
      {!rows.length ? (
        <View style={styles.statsEmpty}>
          <Text style={styles.statsEmptyTitle}>
            {query.trim() ? 'No perfumes found' : 'No statistics yet'}
          </Text>
          <Text style={styles.statsEmptyText}>
            {query.trim()
              ? 'Try another search.'
              : 'Wear entries from your journal will appear here.'}
          </Text>
        </View>
      ) : null}
      {sorting ? (
        <OptionSheet
          title="Sort By"
          onClose={() => setSorting(false)}
          rows={['Most Worn', 'Name A-Z'].map((label, index) => ({
            label,
            selected: alphabetical === Boolean(index),
            onPress: () => {
              setAlphabetical(Boolean(index));
              setSorting(false);
            },
          }))}
        />
      ) : null}
    </DesignScreen>
  );
}

const styles = StyleSheet.create({
  entrySpacing: { marginVertical: 4 },
  statsContent: { paddingTop: 12, gap: 12 },
  journalContent: { paddingTop: 12, gap: 8 },
  tools: { flexDirection: 'row', alignItems: 'center', minHeight: 38, gap: 6 },
  verticalHitSlop: { top: 10, bottom: 10 },
  journalFilters: { ...s.wrap, minHeight: 38, alignItems: 'center' },
  statsEmpty: {
    paddingHorizontal: 16,
    paddingVertical: 18,
    gap: 6,
    alignItems: 'center',
  },
  statsEmptyTitle: { ...s.h3, textAlign: 'center', color: colors.green },
  statsEmptyText: { ...s.small, textAlign: 'center' },
  sort: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.muted,
    minHeight: 24,
    minWidth: 68,
    justifyContent: 'center',
    borderRadius: 16,
    paddingHorizontal: 6,
  },
  row: {
    minHeight: 83,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  recordLink: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 16 },
  bottle: { alignItems: 'center', paddingTop: 12 },
  entry: { backgroundColor: colors.green, borderRadius: 4, padding: 8 },
  entryTitle: { color: colors.white },
  note: {
    backgroundColor: colors.sage,
    color: colors.ink,
    borderRadius: 4,
    padding: 8,
  },
  menu: { transform: [{ rotate: '90deg' }] },
});
