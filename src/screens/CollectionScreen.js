import React, { useEffect, useRef, useState } from 'react';
import { Image, Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRoute } from '@react-navigation/native';
import LinearGradient from 'react-native-linear-gradient';
import { CURATORS, fragranceById } from '../domain/catalog';
import { makeId } from '../domain/models';
import { matchesQuery } from '../domain/search';
import { visibleLists } from '../domain/state';
import { useAppNavigation } from '../navigation/types';
import { formatCount } from '../ui/formatText';
import { useApp } from '../storage/AppProvider';
import { useSession } from '../storage/SessionContext';
import { useScentlistSocial } from '../storage/useScentlistSocial';
import { useScentlistSave } from '../storage/useScentlistSave';
import { ScentlistComments } from '../ui/ScentlistComments';
import { CollectionArtwork } from '../ui/CollectionRow';
import { AddToCollection } from '../ui/AddToCollection';
import { AddPerfumeSheet } from '../ui/AddPerfumeSheet';
import { OptionSheet, SortSheet } from '../ui/OptionSheet';
import { ScentlistMenu } from '../ui/ScentlistMenu';
import { figma } from '../ui/figmaAssets';
import { Button, Empty, FragranceRow, IconButton } from '../ui/components';
import { Feedback } from '../ui/Feedback';
import {
  Avatar,
  DesignAction,
  DesignIcon,
  DesignScreen,
  PageHeader,
  SearchField,
  designStyles,
} from '../ui/design';
import { colors, s, sans, sansBold, serif } from '../ui/theme';

export function CollectionScreen() {
  const { params } = useRoute();
  if (params?.publicCollection) {
    return <PublicCollection list={params.publicCollection} author={params.publicAuthor} />;
  }
  return <LocalCollectionScreen />;
}

function useCommentKeyboard() {
  const scrollRef = useRef(null);
  const commentFocused = useRef(false);
  const [keyboardInset, setKeyboardInset] = useState(0);

  const revealComment = () => {
    if (commentFocused.current) {
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
    }
  };

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', event => {
      if (!commentFocused.current) return;
      if (Platform.OS === 'android') setKeyboardInset(event.endCoordinates.height);
      revealComment();
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardInset(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  return {
    scrollRef,
    keyboardInset,
    onContentSizeChange: revealComment,
    onFocus: () => {
      commentFocused.current = true;
      const keyboard = Keyboard.metrics();
      if (Platform.OS === 'android' && keyboard) setKeyboardInset(keyboard.height);
      revealComment();
    },
    onBlur: () => {
      commentFocused.current = false;
      setKeyboardInset(0);
    },
  };
}

function useCloudUserId() {
  const { session } = useSession();
  return session?.mode === 'supabase' ? session.userId : null;
}

function LikeControl({ activity }) {
  const { social } = activity;
  if (!social) {
    return null;
  }
  const likes = formatCount(social.likes, 'like');
  return (
    <View style={styles.likeRow}>
      {social.canInteract ? (
        <IconButton
          name="heart"
          label={social.liked ? 'Unlike scentlist' : 'Like scentlist'}
          active={social.liked}
          onPress={activity.toggleLike}
        />
      ) : null}
      <Text style={designStyles.caption}>{likes}</Text>
    </View>
  );
}

function PublicCollection({ list, author }) {
  const commentKeyboard = useCommentKeyboard();
  const nav = useAppNavigation();
  const userId = useCloudUserId();
  const activity = useScentlistSocial(userId && author?.id, list.id);
  const save = useScentlistSave(author?.id, list.id, Boolean(userId && author?.id && userId !== author.id));
  const perfumes = list.items.map(item => ({ item, fragrance: fragranceById(item.fragranceId) }))
    .filter(entry => entry.fragrance);
  const hasArtwork = Boolean(list.cover || perfumes.some(({ fragrance }) => fragrance.photo));
  const openAuthor = () => {
    if (author?.id) {
      nav.navigate('OtherProfile', { id: author.id, searchProfile: author });
    }
  };
  return (
    <DesignScreen
      paper
      scrollRef={commentKeyboard.scrollRef}
      automaticallyAdjustKeyboardInsets
      keyboardBottomInset={commentKeyboard.keyboardInset}
      onContentSizeChange={commentKeyboard.onContentSizeChange}
      contentStyle={styles.publicContent}
      header={<PageHeader title="Collection" onBack={nav.goBack} bordered={false} />}
    >
      <LinearGradient colors={['#DDE7DC', '#F8F8F1']} style={styles.publicHero}>
        {hasArtwork ? (
          <CollectionArtwork list={list} style={styles.publicCover} />
        ) : (
          <View style={[styles.publicCover, styles.publicPlaceholder, { backgroundColor: list.color || colors.green }]}>
            <View style={styles.coverOutline} />
            <Text style={styles.coverEyebrow}>ESSENZA</Text>
            <View style={styles.coverRule} />
            <Text style={styles.coverTitle} numberOfLines={3}>{list.title}</Text>
            <Text style={styles.coverFooter}>A PERSONAL SCENTLIST</Text>
          </View>
        )}
      </LinearGradient>
      <View style={styles.publicDetails}>
        <Text style={styles.publicEyebrow}>SCENTLIST</Text>
        <Text style={styles.publicTitle}>{list.title}</Text>
        {list.description ? <Text style={styles.publicDescription}>{list.description}</Text> : null}
        {author?.name ? (
          <Pressable accessibilityRole="button" accessibilityLabel={'View profile: ' + author.name} onPress={openAuthor} style={styles.publicAuthor}>
            <Avatar photoUri={author.photoUri} other size={34} />
            <View style={s.flex}>
              <Text style={styles.authorCaption}>CREATED BY</Text>
              <Text style={styles.authorName}>{author.name}</Text>
            </View>
            <DesignIcon name="chevron" />
          </Pressable>
        ) : null}
        <LikeControl activity={activity} />
        {save.saved !== null ? (
          <Button
            label={save.saved ? 'Remove from Saved' : 'Save Scentlist'}
            variant={save.saved ? 'secondary' : 'primary'}
            loading={save.busy}
            onPress={save.toggle}
          />
        ) : null}
        {save.status === 'error' ? (
          <Button label="Retry Saved Status" variant="secondary" onPress={save.retry} />
        ) : null}
      </View>
      <View style={styles.publicList}>
        <View style={styles.publicListHeader}>
          <Text style={styles.publicSectionTitle}>The collection</Text>
          <Text style={styles.publicCount}>{formatCount(list.items.length, 'perfume')}</Text>
        </View>
        {perfumes.map(({ item, fragrance }) => (
          <View key={item.fragranceId} style={styles.publicPerfume}>
            <FragranceRow fragrance={fragrance} onPress={() => nav.navigate('Fragrance', { id: fragrance.id })} />
            {item.note ? <Text style={styles.publicNote}>{item.note}</Text> : null}
          </View>
        ))}
        {!list.items.length ? (
          <View style={styles.publicEmpty}>
            <Text style={styles.publicEmptyTitle}>A little room for inspiration.</Text>
            <Text style={styles.publicEmptyBody}>There are no perfumes in this scentlist yet.</Text>
          </View>
        ) : null}
        {list.items.length > perfumes.length ? (
          <Text style={styles.publicUnavailable}>Some perfumes are not available in this version of the catalog.</Text>
        ) : null}
      </View>
      <View style={styles.publicComments}>
        <ScentlistComments activity={activity} onFocus={commentKeyboard.onFocus} onBlur={commentKeyboard.onBlur} />
      </View>
    </DesignScreen>
  );
}

function LocalCollectionScreen() {
  const commentKeyboard = useCommentKeyboard();
  const { params } = useRoute();
  const { state, dispatch } = useApp();
  const nav = useAppNavigation();
  const [query, setQuery] = useState('');
  const [alphabetical, setAlphabetical] = useState(false);
  const [panel, setPanel] = useState(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [menuPerfume, setMenuPerfume] = useState(null);
  const list = visibleLists(state).find(item => item.id === params?.id);
  const own = list?.authorId === state.profile.id;
  const userId = useCloudUserId();
  const activity = useScentlistSocial(own ? userId : null, list?.id);
  const author = own
    ? state.profile
    : CURATORS.find(item => item.id === list?.authorId);
  const saved = state.savedListIds.includes(list?.id);
  const liked = state.likedListIds.includes(list?.id);
  const visibleItems = list?.items.filter(item => own || !item.private) || [];
  const matches = visibleItems
    .map(item => ({ item, fragrance: fragranceById(item.fragranceId) }))
    .filter(
      ({ fragrance, item }) =>
        fragrance &&
        matchesQuery(query, fragrance.name, fragrance.brand, item.note),
    );
  if (alphabetical) {
    matches.sort((a, b) => a.fragrance.name.localeCompare(b.fragrance.name));
  }
  const edit = () => nav.navigate('EditList', { id: list.id });
  const closePanel = () => setPanel(null);
  const commitPanel = async action => {
    if (pending.current) {
      return;
    }
    pending.current = true;
    setBusy(true);
    const committed = await dispatch(action);
    setBusy(false);
    pending.current = false;
    if (committed) {
      closePanel();
      if (action.type === 'block') {
        nav.goBack();
      }
    }
  };
  const itemOptions = fragrance => {
    setMenuPerfume(fragrance);
    setPanel('perfume');
  };
  return (
    <DesignScreen
      scrollRef={commentKeyboard.scrollRef}
      automaticallyAdjustKeyboardInsets
      keyboardBottomInset={commentKeyboard.keyboardInset}
      onContentSizeChange={commentKeyboard.onContentSizeChange}
      header={<PageHeader title="Collection" onBack={nav.goBack} />}
    >
      {list ? (
        <>
          <View style={styles.intro}>
            <LinearGradient
              colors={[
                visibleItems.length || list.cover ? '#252B30' : '#AEACA2',
                colors.ivory,
              ]}
              style={styles.hero}
            >
              <SearchField
                value={query}
                onChangeText={setQuery}
                placeholder="Search this collection"
              />
              <View style={styles.coverRow}>
                <CollectionArtwork list={list} style={styles.cover} />
                <DesignAction
                  name="collectionMenu"
                  label="Scentlist options"
                  onPress={() => setPanel(own ? 'list' : 'publicList')}
                  style={styles.coverMenu}
                />
              </View>
            </LinearGradient>
            <View style={styles.heading}>
              <Text style={styles.title}>{list.title}</Text>
              {own ? (
                <Text style={designStyles.caption}>
                  {formatCount(visibleItems.length, 'perfume')}
                  {activity.social
                    ? ' · ' + formatCount(activity.social.likes, 'like')
                    : ''}
                </Text>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    nav.navigate('OtherProfile', { id: list.authorId })
                  }
                >
                  <Text style={designStyles.strong}>{author?.name}</Text>
                </Pressable>
              )}
              {list.description ? (
                <Text style={s.body}>{list.description}</Text>
              ) : null}
            </View>
          </View>
          {own ? (
            <View style={s.wrap}>
              <Pressable
                style={styles.control}
                accessibilityRole="button"
                onPress={() => setPanel('sort')}
              >
                <DesignIcon name="collectionSort" />
                <Text style={designStyles.caption}>Sort</Text>
              </Pressable>
              <Pressable
                style={styles.control}
                accessibilityRole="button"
                onPress={edit}
              >
                <DesignIcon name="collectionEdit" />
                <Text style={designStyles.caption}>Edit</Text>
              </Pressable>
              <Pressable
                style={styles.control}
                accessibilityRole="button"
                onPress={() => setPanel('add')}
              >
                <DesignIcon name="menuPlus" />
                <Text style={designStyles.caption}>Add</Text>
              </Pressable>
            </View>
          ) : (
            <View style={s.row}>
              <Pressable
                style={styles.control}
                accessibilityRole="button"
                onPress={() => dispatch({ type: 'bookmark', id: list.id })}
              >
                <DesignIcon name={saved ? 'bookmarkFill' : 'bookmark'} />
                <Text style={designStyles.caption}>
                  {saved ? 'Scentlist saved' : 'Save Scentlist'}
                </Text>
              </Pressable>
              <IconButton
                name="heart"
                label={liked ? 'Unlike scentlist' : 'Like scentlist'}
                active={liked}
                onPress={() => dispatch({ type: 'likeList', id: list.id })}
              />
              <Text style={designStyles.caption}>
                {liked ? '1 like' : '0 likes'}
              </Text>
            </View>
          )}
          {matches.map(({ fragrance, item }) => (
            <FragranceRow
              key={item.fragranceId}
              fragrance={fragrance}
              subtitle={
                item.private ? 'Private' : fragrance.accords.join(' · ')
              }
              onPress={() => nav.navigate('Fragrance', { id: fragrance.id })}
              right={
                own ? (
                  <DesignAction
                    name="darkMenu"
                    label={fragrance.name + ' options'}
                    onPress={() => itemOptions(fragrance)}
                    style={styles.menu}
                  />
                ) : undefined
              }
            />
          ))}
          {!visibleItems.length && own ? (
            <View style={styles.empty}>
              <Image
                source={figma.emptyCollection}
                style={styles.emptyImage}
                resizeMode="contain"
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => setPanel('add')}
                style={styles.addEmpty}
              >
                <Text style={styles.addEmptyText}>+ Add to This Scentlist</Text>
              </Pressable>
            </View>
          ) : !matches.length ? (
            <Empty
              title="No perfumes found"
              body={query ? 'Try another search.' : undefined}
            />
          ) : null}
          {own ? (
            <ScentlistComments activity={activity} onFocus={commentKeyboard.onFocus} onBlur={commentKeyboard.onBlur} />
          ) : (
            <Feedback kind="scentlist" target={list.id} />
          )}
          {panel === 'sort' ? (
            <SortSheet
              alphabetical={alphabetical}
              onChange={setAlphabetical}
              onClose={closePanel}
            />
          ) : null}
          {panel === 'list' ? (
            <ScentlistMenu
              list={list}
              onClose={closePanel}
              onEdit={edit}
              onDelete={nav.goBack}
            />
          ) : null}
          {panel === 'publicList' ? (
            <OptionSheet
              onClose={closePanel}
              busy={busy}
              busyLabel="Hide Creator"
              rows={[
                { label: 'Report', onPress: () => setPanel('report') },
                {
                  label: 'Hide Creator',
                  onPress: () =>
                    commitPanel({ type: 'block', authorId: list.authorId }),
                },
              ]}
            />
          ) : null}
          {panel === 'report' ? (
            <OptionSheet
              title="Save a report on this device?"
              onClose={closePanel}
              busy={busy}
              busyLabel="Save Report"
              rows={[
                { label: 'Cancel', onPress: closePanel },
                {
                  label: 'Save Report',
                  onPress: () =>
                    commitPanel({
                      type: 'report',
                      report: {
                        id: makeId('report'),
                        listId: list.id,
                        reason: 'Inappropriate content',
                        createdAt: new Date().toISOString(),
                      },
                    }),
                },
              ]}
            />
          ) : null}
          {panel === 'add' ? (
            <AddPerfumeSheet list={list} onClose={closePanel} />
          ) : null}
          {panel === 'perfume' && menuPerfume ? (
            <OptionSheet
              onClose={closePanel}
              rows={[
                {
                  label: 'Add to Another Scentlist',
                  icon: 'menuPlus',
                  onPress: () => setPanel('copy'),
                },
                {
                  label: 'Delete Perfume',
                  icon: 'listDelete',
                  onPress: () => setPanel('remove'),
                },
              ]}
            />
          ) : null}
          {panel === 'remove' && menuPerfume ? (
            <OptionSheet
              title="Delete this perfume?"
              onClose={closePanel}
              busy={busy}
              busyLabel="Delete Perfume"
              rows={[
                { label: 'Cancel', onPress: closePanel },
                {
                  label: 'Delete Perfume',
                  icon: 'listDelete',
                  onPress: () =>
                    commitPanel({
                      type: 'removeListPerfume',
                      id: list.id,
                      fragranceId: menuPerfume.id,
                      updatedAt: new Date().toISOString(),
                    }),
                },
              ]}
            />
          ) : null}
          {panel === 'copy' && menuPerfume ? (
            <AddToCollection
              fragrance={menuPerfume}
              excludeId={list.id}
              onClose={closePanel}
              onCreate={() => {
                closePanel();
                nav.navigate('EditList', { fragranceId: menuPerfume.id });
              }}
            />
          ) : null}
        </>
      ) : (
        <Empty
          title="Scentlist unavailable"
          body="This scentlist may have been removed or hidden."
        />
      )}
    </DesignScreen>
  );
}

const styles = StyleSheet.create({
  publicContent: { paddingTop: 0, gap: 0 },
  publicHero: {
    marginHorizontal: -16,
    alignItems: 'center',
    paddingTop: 28,
    paddingBottom: 32,
  },
  publicCover: {
    width: '58%',
    maxWidth: 226,
    aspectRatio: 1,
    height: undefined,
    borderRadius: 8,
    elevation: 5,
  },
  publicPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
    overflow: 'hidden',
  },
  coverOutline: {
    position: 'absolute',
    top: 9, bottom: 9, left: 9, right: 9,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.32)',
    borderRadius: 3,
  },
  coverEyebrow: { color: '#F7F2E7', fontFamily: sansBold, fontSize: 9, letterSpacing: 3 },
  coverRule: { width: 28, height: 1, backgroundColor: 'rgba(255,255,255,0.65)', marginVertical: 13 },
  coverTitle: { color: '#FFF9ED', fontFamily: serif, fontSize: 22, lineHeight: 27, textAlign: 'center' },
  coverFooter: { position: 'absolute', bottom: 20, color: '#F3EEDF', fontFamily: sans, fontSize: 7, letterSpacing: 1.2 },
  publicDetails: { gap: 8, paddingTop: 22, paddingBottom: 24 },
  publicEyebrow: { fontFamily: sansBold, fontSize: 10, letterSpacing: 2, color: colors.muted },
  publicTitle: { fontFamily: serif, fontSize: 32, lineHeight: 38, color: colors.green },
  publicDescription: { fontFamily: sans, fontSize: 14, lineHeight: 21, color: colors.muted },
  publicAuthor: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12, paddingVertical: 6, alignSelf: 'flex-start', minWidth: 150 },
  authorCaption: { fontFamily: sansBold, color: colors.muted, fontSize: 9, letterSpacing: 1.1 },
  authorName: { fontFamily: sansBold, color: colors.green, fontSize: 14, marginTop: 2 },
  publicList: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 22, gap: 12 },
  publicListHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  publicSectionTitle: { fontFamily: serif, fontSize: 24, lineHeight: 31, color: colors.green, flexShrink: 1 },
  publicCount: { fontFamily: sans, fontSize: 12, color: colors.muted },
  publicPerfume: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  publicNote: { ...s.body, paddingLeft: 58, paddingTop: 5 },
  publicEmpty: { paddingVertical: 24, paddingHorizontal: 18, borderRadius: 14, backgroundColor: '#F4F7F0', gap: 6 },
  publicEmptyTitle: { fontFamily: serif, fontSize: 19, color: colors.green },
  publicEmptyBody: { fontFamily: sans, fontSize: 13, lineHeight: 19, color: colors.muted },
  publicUnavailable: { ...s.small, paddingVertical: 8 },
  publicComments: { paddingTop: 28, paddingBottom: 12 },
  likeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4, minHeight: 44 },
  intro: { gap: 6 },
  hero: {
    marginHorizontal: -16,
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 6,
    gap: 14,
  },
  coverRow: { alignItems: 'center' },
  cover: {
    width: '70%',
    maxWidth: 270,
    aspectRatio: 1,
    height: undefined,
    elevation: 3,
  },
  coverMenu: {
    position: 'absolute',
    right: 0,
    top: 0,
    backgroundColor: 'rgba(255,255,255,0.6)',
    borderRadius: 22,
  },
  heading: { alignItems: 'center', gap: 3 },
  title: {
    fontFamily: sansBold,
    color: colors.ink,
    fontSize: 24,
    lineHeight: 29,
    textAlign: 'center',
  },
  menu: { transform: [{ rotate: '90deg' }] },
  empty: { paddingTop: 14, gap: 20, alignItems: 'center' },
  emptyImage: { width: 86, height: 86 },
  addEmpty: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 41,
    borderRadius: 22,
    backgroundColor: colors.green,
  },
  addEmptyText: { fontFamily: sans, color: colors.white, fontSize: 12 },
  control: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.muted,
    borderRadius: 18,
    backgroundColor: colors.white,
    minHeight: 25,
  },
});
