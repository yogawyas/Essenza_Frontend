import React, { memo, useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRoute } from '@react-navigation/native';
import { usePerfumeSearch } from '../../machinelearning_Huggingface/usePerfumeSearch';
import { getSupabase } from '../../backend/client/supabase';
import { CURATORS, fragranceById } from '../domain/catalog';
import { ACCORDS } from '../domain/models';
import { matchesQuery } from '../domain/search';
import { visibleLists } from '../domain/state';
import { useAppNavigation } from '../navigation/types';
import { useApp } from '../storage/AppProvider';
import { useSession } from '../storage/SessionContext';
import { historyEntryKey, useSearchHistory } from '../storage/useSearchHistory';
import { openScentlist, usePublicScentlists } from '../storage/usePublicScentlists';
import { formatCount } from '../ui/formatText';
import { Bottle, Chip } from '../ui/components';
import { CollectionRow } from '../ui/CollectionRow';
import {
  Avatar,
  BrandBar,
  DesignAction,
  DesignIcon,
  DesignScreen,
  SearchField,
  Segmented,
  designStyles,
} from '../ui/design';
import { SortSheet } from '../ui/OptionSheet';
import { LoadMoreFooter, useIncrementalList } from '../ui/useIncrementalList';
import { colors, s, serif } from '../ui/theme';

const categories = [
  { value: 'perfumes', label: 'Perfume' },
  { value: 'lists', label: 'My Shelf' },
  { value: 'accounts', label: 'Account' },
];
const isCategory = value =>
  categories.some(category => category.value === value);

const SearchPerfumeCard = memo(function SearchPerfumeCard({
  fragrance,
  similarity,
  saved,
  bottleSize,
  onOpen,
  onToggle,
}) {
  const [failedPhoto, setFailedPhoto] = useState(null);
  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'View ' + fragrance.name}
        onPress={() => onOpen(fragrance.id)}
        style={styles.cardLink}
      >
        <View style={styles.photo}>
          {fragrance.photo && fragrance.photo !== failedPhoto ? (
            <Image
              source={fragrance.photo}
              resizeMode="contain"
              resizeMethod="resize"
              onError={() => setFailedPhoto(fragrance.photo)}
              style={styles.productImage}
            />
          ) : (
            <Bottle fragrance={{ ...fragrance, photo: undefined }} size={bottleSize} />
          )}
        </View>
        <View style={styles.cardTitle}>
          <Text numberOfLines={1} style={styles.brandName}>
            {fragrance.brand}
          </Text>
          <Text numberOfLines={1} style={styles.name}>
            {fragrance.name}
          </Text>
          {similarity >= 0.3 && (
            <Text style={designStyles.caption}>
              {Math.round(similarity * 100)}% similarity
            </Text>
          )}
        </View>
      </Pressable>
      <DesignAction
        name={saved ? 'bookmarkFill' : 'bookmark'}
        label={'Toggle saved perfume ' + fragrance.name}
        style={styles.bookmark}
        onPress={() => onToggle(fragrance.id)}
      />
    </View>
  );
});

export function SearchScreen() {
  const nav = useAppNavigation();
  const { width } = useWindowDimensions();
  const illustratedBottleSize = Math.min(96, (width - 36) * 0.31);
  const route = useRoute();
  const { state, dispatch } = useApp();
  const { session } = useSession();
  const { history, add: addHistory, addProfile, remove: removeHistory, clear: clearHistory } = useSearchHistory(session);
  const requestedCategory = route.params?.category;
  const [category, setCategory] = useState(
    isCategory(requestedCategory) ? requestedCategory : 'perfumes',
  );
  const feed = usePublicScentlists(category === 'lists' && session?.mode === 'supabase' ? session.userId : null);
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [accord, setAccord] = useState(null);
  const [alphabetical, setAlphabetical] = useState(false);
  const [sorting, setSorting] = useState(false);
  const [remoteAccounts, setRemoteAccounts] = useState([]);
  const [accountSearchStatus, setAccountSearchStatus] = useState('idle');
  useEffect(() => {
    let active = true;
    const term = query.trim();
    setRemoteAccounts([]);
    setAccountSearchStatus('idle');
    if (category !== 'accounts' || session?.mode !== 'supabase' || !term) {
      return () => { active = false; };
    }
    setAccountSearchStatus('loading');
    const timer = setTimeout(async () => {
      try {
        const { data, error } = await getSupabase().rpc('search_essenza_users', {
          p_query: term,
        });
        if (error) throw error;
        if (active) {
          setRemoteAccounts((data || []).map(account => ({
            id: account.user_id,
            name: account.username,
            photoUri: account.photo_uri || undefined,
          })));
          setAccountSearchStatus('idle');
        }
      } catch {
        if (active) setAccountSearchStatus('error');
      }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [category, query, session?.mode, session?.userId]);
  useEffect(() => {
    if (isCategory(requestedCategory)) {
      setCategory(requestedCategory);
    }
  }, [requestedCategory]);

  const perfumeSearch = usePerfumeSearch({
    query,
    accord,
    active: category === 'perfumes',
    alphabetical,
  });
  useEffect(() => {
    if (!query.trim() || !['accounts', 'perfumes'].includes(category)) return;
    if (category === 'accounts' && session?.mode === 'supabase' && accountSearchStatus !== 'idle') return;
    const timer = setTimeout(() => addHistory(category, query), 1200);
    return () => clearTimeout(timer);
  }, [query, category, session?.mode, accountSearchStatus, addHistory]);
  const accounts = [
    state.profile,
    ...CURATORS.filter(author => !state.blocked.includes(author.id)),
  ];
  const lists = [...visibleLists(state), ...feed.lists].filter(list => {
    if (state.blocked.includes(list.authorId)) return false;
    const fragrances = list.items
      .map(item => fragranceById(item.fragranceId))
      .filter(Boolean);
    const author = accounts.find(account => account.id === list.authorId);
    return (
      (!accord || fragrances.some(item => item.accords.includes(accord))) &&
      matchesQuery(
        query,
        list.title,
        list.publicAuthor?.name ?? author?.name,
        list.description,
        ...fragrances.map(item => item.name),
      )
    );
  });
  const filteredAccounts = session?.mode === 'supabase'
    ? remoteAccounts.filter(account => !state.blocked.includes(account.id))
    : accounts.filter(account => matchesQuery(query, account.name));
  const items = category === 'lists' ? lists : filteredAccounts;
  if (alphabetical && category !== 'perfumes') {
    items.sort((a, b) => (a.name || a.title).localeCompare(b.name || b.title));
  }
  const changeCategory = value => {
    setCategory(value);
    nav.setParams({ category: value });
  };
  const openFragrance = useCallback(
    id => {
      addHistory('perfumes', query);
      nav.navigate('Fragrance', { id });
    },
    [nav, addHistory, query],
  );
  const toggleFavorite = useCallback(
    fragranceId => dispatch({ type: 'favorite', fragranceId }),
    [dispatch],
  );
  const paged = useIncrementalList(perfumeSearch.results, {
    resetKey: [query, accord, alphabetical].join('|'),
  });
  const rows =
    category === 'perfumes'
      ? paged.visible
          .filter((_, index) => index % 2 === 0)
          .map((item, index) => ({
            id: item.fragrance.id,
            perfumes: paged.visible.slice(index * 2, index * 2 + 2),
          }))
      : items;
  const showHistory = !query.trim() &&
    (category === 'accounts' || (category === 'perfumes' && searchFocused)) &&
    history[category].length > 0;
  const openAccount = account => {
    addProfile(account, query);
    setQuery('');
    if (account.id === state.profile.id || account.id === session?.userId) {
      nav.navigate('Home', { screen: 'Profile' });
    } else {
      nav.navigate('OtherProfile', session?.mode === 'supabase'
        ? { id: account.id, searchProfile: account }
        : { id: account.id });
    }
  };
  const renderResult = ({ item }) => {
    if (category === 'perfumes') {
      return (
        <View style={styles.grid}>
          {item.perfumes.map(({ fragrance, similarity }) => (
            <SearchPerfumeCard
              key={fragrance.id}
              fragrance={fragrance}
              similarity={similarity}
              bottleSize={illustratedBottleSize}
              saved={state.favorites.includes(fragrance.id)}
              onOpen={openFragrance}
              onToggle={toggleFavorite}
            />
          ))}
        </View>
      );
    }
    if (category === 'lists') {
      const author = accounts.find(account => account.id === item.authorId);
      const count = item.items.length;
      return (
        <View style={styles.result}>
          <CollectionRow
            list={item}
            subtitle={[
              formatCount(count, 'perfume'),
              item.publicAuthor?.name ?? author?.name,
            ]
              .filter(Boolean)
              .join(' · ')}
            onPress={() => openScentlist(nav, item)}
          />
        </View>
      );
    }
    return (
      <Pressable
        accessibilityRole="button"
        style={[s.row, styles.result]}
        onPress={() => openAccount(item)}
      >
        <Avatar photoUri={item.photoUri} />
        <Text style={designStyles.strong}>{item.name}</Text>
      </Pressable>
    );
  };

  return (
    <DesignScreen
      header={<BrandBar navigation={nav} />}
      contentStyle={styles.content}
      list={{
        data: showHistory && category === 'perfumes' ? [] : rows,
        keyExtractor: item => category + ':' + (item.entryId ?? item.id),
        renderItem: renderResult,
        onEndReached:
          category === 'perfumes' && !showHistory && paged.hasMore ? paged.loadMore : undefined,
        onEndReachedThreshold: 1,
        ListFooterComponent:
          category === 'perfumes' && !showHistory && paged.total > 0 ? (
            <LoadMoreFooter
              hasMore={paged.hasMore}
              total={paged.total}
              loadMore={paged.loadMore}
              noun="perfume"
            />
          ) : null,
        ListEmptyComponent:
          (category === 'perfumes' && perfumeSearch.searching) ||
          (category === 'accounts' && accountSearchStatus === 'loading') ||
          (category === 'lists' && ['loading', 'error'].includes(feed.status)) ||
          showHistory ? null : (
            <Text style={designStyles.caption}>
              {category === 'accounts' && accountSearchStatus === 'error'
                ? 'Could not search accounts. Check your connection and try again.'
                : category === 'accounts' && session?.mode === 'supabase' && !query.trim()
                ? 'Enter a username to search.'
                : 'No results found.'}
            </Text>
          ),
      }}
    >
      <>
        <SearchField
          value={query}
          onChangeText={value => {
            if (!value && query.trim() && accountSearchStatus !== 'error') {
              addHistory(category, query);
            }
            setQuery(value);
          }}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          placeholder="Perfume, My Shelf, Account, Brand"
        />
        <Segmented
          options={categories}
          value={category}
          onChange={changeCategory}
          style={styles.tabs}
        />
        <View style={styles.toolbar}>
          {category === 'accounts' ? (
            <Text style={designStyles.caption}>User Accounts</Text>
          ) : (
            <ScrollView
              horizontal
              style={s.flex}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
            >
              <Chip
                pill
                label="All"
                selected={!accord}
                onPress={() => setAccord(null)}
              />
              {ACCORDS.map(item => (
                <Chip
                  pill
                  key={item}
                  label={item[0].toUpperCase() + item.slice(1)}
                  selected={accord === item}
                  onPress={() => setAccord(item)}
                />
              ))}
            </ScrollView>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Filter and sort"
            style={styles.filter}
            onPress={() => setSorting(true)}
          >
            <Text style={designStyles.caption}>Filter</Text>
            <DesignIcon name="filter" />
          </Pressable>
        </View>
        {category === 'lists' && feed.status === 'loading' && <Text style={designStyles.caption}>Loading public scentlists…</Text>}
        {category === 'lists' && feed.status === 'error' && (
          <Pressable accessibilityRole="button" onPress={feed.retry}>
            <Text style={designStyles.caption}>Could not load public scentlists. Try again.</Text>
          </Pressable>
        )}
        {showHistory ? (
          <View style={styles.history}>
            <View style={styles.historyHeading}>
              <Text style={styles.historyTitle}>Recent searches</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Clear search history" onPress={() => clearHistory(category)} hitSlop={8}>
                <Text style={styles.historyClear}>Clear all</Text>
              </Pressable>
            </View>
            {history[category].map(entry => {
              const profile = typeof entry === 'string' ? null : entry;
              if (profile && state.blocked.includes(profile.id)) return null;
              const label = profile?.name ?? entry;
              return (
                <View key={historyEntryKey(entry)} style={styles.historyRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={(profile ? 'View profile: ' : 'Search again: ') + label}
                    onPress={() => profile ? openAccount(profile) : setQuery(entry)}
                    style={styles.historyLink}
                  >
                    {profile ? <Avatar size={32} photoUri={profile.photoUri} /> : <Text style={styles.historyClock}>◷</Text>}
                    <Text numberOfLines={1} style={styles.historyTerm}>{label}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={'Remove search: ' + label} onPress={() => removeHistory(category, entry)} hitSlop={8} style={styles.historyRemove}>
                    <Text style={styles.historyRemoveText}>×</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        ) : null}
        {category === 'perfumes' && query.trim() !== '' &&
          (perfumeSearch.status || perfumeSearch.searching) && (
            <SearchStatus search={perfumeSearch} />
          )}
        {sorting ? (
          <SortSheet
            alphabetical={alphabetical}
            onChange={setAlphabetical}
            onClose={() => setSorting(false)}
          />
        ) : null}
      </>
    </DesignScreen>
  );
}

function SearchStatus({ search }) {
  const preparing = search.status === 'preparing';
  const busy = preparing || search.searching;
  let label = 'Semantic search available offline';
  if (preparing) {
    label = 'Preparing offline search… ' + search.progress + '%';
  } else if (search.searching) {
    label = 'Searching by scent…';
  } else if (search.status === 'unavailable' || search.queryFailed) {
    label = 'Semantic search is unavailable. Showing keyword results.';
  }
  return (
    <View style={styles.searchStatus} accessibilityLiveRegion="polite">
      {busy && <ActivityIndicator size="small" color={colors.green} />}
      <Text style={designStyles.caption}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: 0, paddingTop: 4 },
  history: { paddingTop: 14, paddingBottom: 14, gap: 3 },
  historyHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 },
  historyTitle: { ...designStyles.strong, fontSize: 15 },
  historyClear: { ...designStyles.caption, color: colors.green },
  historyRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  historyLink: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  historyClock: { color: colors.muted, fontSize: 22, width: 24, textAlign: 'center' },
  historyTerm: { ...designStyles.text, flexShrink: 1 },
  historyRemove: { paddingHorizontal: 8, paddingVertical: 5 },
  historyRemoveText: { color: colors.muted, fontSize: 22 },
  tabs: { marginHorizontal: -16 },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    minHeight: 44,
  },
  filter: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 'auto',
  },
  chips: { alignItems: 'center', gap: 8 },
  searchStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  result: { marginTop: 12 },
  cardLink: { gap: 8 },
  cardTitle: { paddingRight: 28 },
  brandName: { ...designStyles.caption, fontSize: 10 },
  bookmark: {
    position: 'absolute',
    right: -9,
    bottom: -9,
    minWidth: 42,
    minHeight: 42,
  },
  productImage: { width: '88%', height: '88%' },
  grid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    columnGap: 12,
    paddingTop: 4,
    marginBottom: 14,
    paddingHorizontal: 2,
  },
  card: { width: '44%' },
  photo: {
    aspectRatio: 1,
    overflow: 'hidden',
    borderRadius: 8,
    borderColor: colors.green,
    borderWidth: 1,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
  },
  name: { fontFamily: serif, color: colors.green, fontSize: 16 },
});
