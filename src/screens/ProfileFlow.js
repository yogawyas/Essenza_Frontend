import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { getSupabase } from '../../backend/client/supabase';
import { CURATORS, fragranceById } from '../domain/catalog';
import { ACCORDS, SCENT_FAMILIES, scentLabel } from '../domain/models';
import { getNoteArtwork } from '../domain/noteArtwork';
import { visibleLists } from '../domain/state';
import { shareProfile } from '../navigation/profileLinks';
import { useFollowSummary } from '../storage/useFollowSummary';
import { useSavedScentlists } from '../storage/useSavedScentlists';
import { openScentlist } from '../storage/usePublicScentlists';
import { ProfileConnectionsScreen } from './ProfileConnectionsScreen';
import { useAppNavigation } from '../navigation/types';
import { useApp } from '../storage/AppProvider';
import { useSession } from '../storage/SessionContext';
import { CollectionRow } from '../ui/CollectionRow';
import { ConfirmLogoutDialog } from '../ui/ConfirmLogoutDialog';
import { ScentlistMenu } from '../ui/ScentlistMenu';
import { SeasonalProfileAvatar } from '../ui/SeasonalProfileAvatar';
import { OptionSheet } from '../ui/OptionSheet';
import { pickLibraryPhoto } from '../ui/photoLibrary';
import { Button, Empty, FragranceRow, Icon } from '../ui/components';
import {
  Avatar,
  DesignAction,
  DesignIcon,
  DesignScreen,
  PageHeader,
  Segmented,
  designStyles,
} from '../ui/design';
import { colors, s, sans, sansBold } from '../ui/theme';

const tabs = [
  { value: 'shelf', label: 'My Shelf', icon: 'shelfSelected' },
  { value: 'saved', label: 'Saved', icon: 'bookmarkFill' },
];

function profileActivity(state, authorId, lists) {
  const own = !authorId;
  const curators = CURATORS.filter(
    account => !state.blocked.includes(account.id),
  );
  const profile = own
    ? state.profile
    : curators.find(account => account.id === authorId);
  const follows = !own && state.following.includes(authorId);
  return {
    profile,
    follows,
    collections:
      profile && (own || !profile.privacy?.shelf)
        ? lists.filter(list => list.authorId === profile.id)
        : [],
    followers: profile && follows ? [state.profile] : [],
    following: own
      ? curators.filter(account => state.following.includes(account.id))
      : [],
  };
}

export function UserProfileScreen() {
  return <ProfileView />;
}

export function OtherProfileScreen() {
  const { params } = useRoute();
  const { session } = useSession();
  if (params?.id && params.id === session?.userId) {
    return <ProfileView />;
  }
  if (params?.id && (params.searchProfile?.id === params.id ||
    (session?.mode === 'supabase' && !CURATORS.some(account => account.id === params.id)))) {
    return <PublicProfile key={params.id} profile={params.searchProfile ?? { id: params.id }} />;
  }
  return <ProfileView authorId={params?.id} />;
}

function PublicProfile({ profile }) {
  const nav = useAppNavigation();
  const { session } = useSession();
  const social = useFollowSummary(session?.mode === 'supabase' ? profile.id : null, nav.addListener);
  const [result, setResult] = useState({ status: 'loading' });
  useEffect(() => {
    let active = true;
    setResult({ status: 'loading' });
    (async () => {
      try {
        const { data, error } = await getSupabase().rpc('get_essenza_public_profile', {
          p_user_id: profile.id,
        });
        if (error || !data) throw error || new Error('Profile unavailable');
        if (active) setResult({ status: 'ready', data });
      } catch {
        if (active) setResult({ status: 'error' });
      }
    })();
    return () => { active = false; };
  }, [profile.id]);
  const data = result.data;
  const photoUri = social.summary ? social.summary.photoUri : profile.photoUri;
  const openConnections = section => nav.navigate('ProfileDirectory', {
    authorId: profile.id, name: data.name, section,
  });
  return (
    <DesignScreen
      paper
      contentStyle={styles.profileContent}
      header={<PageHeader title="Profile" onBack={nav.goBack} bordered={false} />}
      background={<LinearGradient pointerEvents="none" colors={['#A6E2EF', colors.white]} locations={[0, 0.52]} start={{ x: 0, y: 0 }} end={{ x: 0.14, y: 1 }} style={styles.profileGradient} />}
    >
      <View style={styles.profileHero}>
        <View style={styles.identity}>
          <SeasonalProfileAvatar photoUri={photoUri} />
          <View style={s.flex}>
            <Text style={styles.profileName}>{data?.name || profile.name || 'Profile'}</Text>
            {data?.bio ? <Text style={designStyles.caption}>{data.bio}</Text> : null}
            {data && (
              <View style={styles.counts}>
                {!data.shelfPrivate && (
                  <Count value={data.collections.length} label="Collections" />
                )}
                <Count
                  value={social.summary?.followers}
                  label="Followers"
                  onPress={social.summary ? () => openConnections('followers') : undefined}
                />
                <Count
                  value={social.summary?.following}
                  label="Following"
                  onPress={social.summary ? () => openConnections('following') : undefined}
                />
              </View>
            )}
          </View>
        </View>
        {data && social.summary && (
          <Button
            label={social.summary.isFollowing ? 'Unfollow' : 'Follow'}
            variant={social.summary.isFollowing ? 'secondary' : 'primary'}
            loading={social.saving}
            onPress={social.toggle}
          />
        )}
        {data && social.failed && <FollowLoadError onRetry={social.refresh} />}
      </View>
      <Text style={designStyles.strong}>My Shelf</Text>
      {result.status === 'loading' ? <Text style={designStyles.caption}>Loading profile…</Text> : null}
      {result.status === 'error' ? <Empty title="Profile unavailable" body="Could not load this profile. Please try again later." /> : null}
      {data?.shelfPrivate ? <Empty title="Private" body="This user's shelf is private." /> : null}
      {data && !data.shelfPrivate && data.collections.length === 0 ? <Empty title="No public collections" body="Public scentlists will appear here." /> : null}
      {data && !data.shelfPrivate ? data.collections.map(list => (
        <CollectionRow key={list.id} list={list} onPress={() => nav.navigate('List', {
          id: list.id,
          publicCollection: list,
          publicAuthor: { id: profile.id, name: data.name, photoUri },
        })} />
      )) : null}
    </DesignScreen>
  );
}

function ProfileView({ authorId }) {
  const { state, dispatch } = useApp();
  const nav = useAppNavigation();
  const [tab, setTab] = useState('shelf');
  const [menuId, setMenuId] = useState(null);
  const own = !authorId;
  const { session } = useSession();
  const cloudId = own && session?.mode === 'supabase' ? session.userId : null;
  const social = useFollowSummary(cloudId, nav.addListener);
  const cloudSaved = useSavedScentlists(cloudId, own && tab === 'saved', nav);
  const lists = visibleLists(state);
  const { profile, follows, collections, followers, following } =
    profileActivity(state, authorId, lists);
  const entries =
    tab === 'shelf'
      ? collections
      : own
      ? lists.filter(list => state.savedListIds.includes(list.id))
      : [];
  const perfumes =
    tab === 'saved' && own
      ? state.favorites.map(fragranceById).filter(Boolean)
      : [];
  const hidden = !own && profile?.privacy?.[tab] === true;
  const openDirectory = section =>
    nav.navigate('ProfileDirectory', { authorId, section });

  const share = async () => {
    try {
      await shareProfile(profile.name || session.name || 'Profile', cloudId);
    } catch {
      Alert.alert('Could not share profile', 'Please try again.');
    }
  };
  const selectedList = lists.find(list => list.id === menuId);
  const closeMenu = () => setMenuId(null);
  return (
    <DesignScreen
      paper
      contentStyle={styles.profileContent}
      header={
        own ? undefined : (
          <PageHeader title="Profile" onBack={nav.goBack} bordered={false} />
        )
      }
      background={
        <LinearGradient
          pointerEvents="none"
          colors={[profile?.color || '#A6E2EF', colors.white]}
          locations={[0, 0.52]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.14, y: 1 }}
          style={styles.profileGradient}
        />
      }
    >
      {profile ? (
        <>
          <View style={styles.profileHero}>
            {own ? (
              <View style={styles.heroActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Perfume stats"
                  onPress={() => nav.navigate('Stats')}
                  style={styles.statsAction}
                >
                  <View style={styles.statsIcon} pointerEvents="none">
                    <View style={[styles.statBar, styles.statLeft]} />
                    <View style={[styles.statBar, styles.statMiddle]} />
                    <View style={[styles.statBar, styles.statRight]} />
                  </View>
                </Pressable>
                {cloudId && (
                  <DesignAction name="share" label="Share profile" onPress={share} />
                )}
              </View>
            ) : null}
            <View style={styles.identity}>
              <View style={styles.avatarGroup}>
                <SeasonalProfileAvatar photoUri={profile.photoUri} />
                {own ? (
                  <Pressable
                    accessibilityRole="button"
                    style={styles.edit}
                    onPress={() => nav.navigate('EditProfile')}
                  >
                    <Text style={styles.editText}>Edit Profile</Text>
                  </Pressable>
                ) : null}
              </View>
              <View style={s.flex}>
                <Text style={styles.profileName} numberOfLines={1}>
                  {profile.name}
                </Text>
                {profile.bio ? (
                  <Text numberOfLines={3} style={designStyles.caption}>
                    {profile.bio}
                  </Text>
                ) : null}
                <View style={styles.counts}>
                  <Count
                    value={collections.length}
                    label="Collections"
                    onPress={() => openDirectory('collections')}
                  />
                  <Count
                    value={cloudId ? social.summary?.followers : followers.length}
                    label="Followers"
                    onPress={cloudId && !social.summary ? undefined : () => openDirectory('followers')}
                  />
                  <Count
                    value={cloudId ? social.summary?.following : following.length}
                    label="Following"
                    onPress={cloudId && !social.summary ? undefined : () => openDirectory('following')}
                  />
                </View>
              </View>
            </View>
            {cloudId && social.failed && <FollowLoadError onRetry={social.refresh} />}
            {!own ? (
              <Button
                label={follows ? 'Unfollow' : 'Follow'}
                variant={follows ? 'secondary' : 'primary'}
                onPress={() => dispatch({ type: 'follow', authorId })}
              />
            ) : null}
          </View>
          {own ? (
            <Pressable
              accessibilityRole="button"
              style={styles.journal}
              onPress={() => nav.navigate('Journal')}
            >
              <DesignIcon name="journal" />
              <Text style={styles.editText}>See Journal</Text>
            </Pressable>
          ) : null}
          <Segmented options={tabs} value={tab} onChange={setTab} stacked />
          {!hidden
            ? entries.map(list => (
                <CollectionRow
                  key={list.id}
                  list={list}
                  onPress={() => nav.navigate('List', { id: list.id })}
                  trailing={
                    <DesignAction
                      name="darkMenu"
                      label={list.title + ' options'}
                      onPress={() => setMenuId(list.id)}
                      style={styles.verticalMenu}
                    />
                  }
                />
              ))
            : null}
          {!hidden && tab === 'saved' ? cloudSaved.lists.map(list => (
            <CollectionRow
              key={list.entryId}
              list={list}
              subtitle={list.publicAuthor.name}
              onPress={() => openScentlist(nav, list)}
            />
          )) : null}
          {tab === 'saved' && cloudSaved.status === 'loading' ? (
            <Text style={designStyles.caption}>Loading saved scentlists…</Text>
          ) : null}
          {tab === 'saved' && cloudSaved.status === 'error' ? (
            <Button label="Retry Saved Scentlists" variant="secondary" onPress={cloudSaved.refresh} />
          ) : null}
          {perfumes.map(fragrance => (
            <FragranceRow
              key={fragrance.id}
              fragrance={fragrance}
              onPress={() => nav.navigate('Fragrance', { id: fragrance.id })}
            />
          ))}
          {selectedList && selectedList.authorId === state.profile.id ? (
            <ScentlistMenu
              list={selectedList}
              onClose={closeMenu}
              onEdit={() => nav.navigate('EditList', { id: selectedList.id })}
            />
          ) : selectedList ? (
            <OptionSheet
              onClose={closeMenu}
              rows={[
                {
                  label: state.savedListIds.includes(selectedList.id)
                    ? 'Unsave Scentlist'
                    : 'Save Scentlist',
                  icon: 'bookmarkFill',
                  onPress: async () => {
                    if (
                      await dispatch({ type: 'bookmark', id: selectedList.id })
                    ) {
                      closeMenu();
                    }
                  },
                },
              ]}
            />
          ) : null}
          {hidden ? (
            <Empty
              title="Private"
              body="This part of the profile is private."
            />
          ) : !entries.length && !perfumes.length && (tab !== 'saved' || (!cloudSaved.lists.length && cloudSaved.status !== 'loading' && cloudSaved.status !== 'error')) ? (
            <Empty
              title={
                tab === 'saved' ? 'Nothing saved yet' : 'No collections yet'
              }
              body={
                tab === 'saved'
                  ? 'Saved perfumes and scentlists appear here.'
                  : 'Scentlists appear here once created.'
              }
            />
          ) : null}
        </>
      ) : (
        <Empty
          title="Profile unavailable"
          body="This profile could not be found."
        />
      )}
    </DesignScreen>
  );
}

export function ProfileDirectoryScreen() {
  const { params } = useRoute();
  const { session } = useSession();
  const { state } = useApp();
  if (session?.mode === 'supabase' && params?.section !== 'collections' &&
      !CURATORS.some(account => account.id === params?.authorId)) {
    return (
      <ProfileConnectionsScreen
        key={(params?.authorId || session.userId) + ':' + params?.section}
        userId={params?.authorId || session.userId}
        name={params?.name || state.profile.name}
        section={params?.section}
      />
    );
  }
  return <LocalProfileDirectory params={params} />;
}

function LocalProfileDirectory({ params }) {
  const { state } = useApp();
  const nav = useAppNavigation();
  const { authorId, section } = params ?? {};
  const showCollections = section === 'collections';
  const [tab, setTab] = useState(
    section === 'following' ? 'following' : 'followers',
  );
  const { profile, collections, followers, following } = profileActivity(
    state,
    authorId,
    visibleLists(state),
  );
  const accounts = tab === 'followers' ? followers : following;
  const openProfile = id => {
    if (id === state.profile.id) {
      nav.popTo('Home', {
        screen: 'Profile',
        params: { screen: 'ProfileHome', pop: true },
      });
    } else {
      nav.navigate('OtherProfile', { id });
    }
  };

  return (
    <DesignScreen
      paper
      contentStyle={showCollections && styles.collectionsContent}
      header={
        <PageHeader
          title={showCollections ? 'Collections' : profile?.name || 'Profile'}
          onBack={nav.goBack}
        />
      }
    >
      {!profile ? (
        <Text style={designStyles.caption}>
          This profile could not be found.
        </Text>
      ) : showCollections ? (
        authorId && profile.privacy?.shelf ? (
          <Text style={designStyles.caption}>
            These collections are private.
          </Text>
        ) : collections.length ? (
          collections.map(list => (
            <CollectionRow
              key={list.id}
              list={list}
              onPress={() => nav.navigate('List', { id: list.id })}
            />
          ))
        ) : (
          <Text style={designStyles.caption}>No collections to show.</Text>
        )
      ) : (
        <>
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: 'followers', label: followers.length + ' Followers' },
              { value: 'following', label: following.length + ' Following' },
            ]}
          />
          {accounts.length ? (
            accounts.map(account => (
              <Pressable
                key={account.id}
                accessibilityRole="button"
                accessibilityLabel={'View profile: ' + account.name}
                onPress={() => openProfile(account.id)}
                style={styles.accountRow}
              >
                <Avatar
                  photoUri={account.photoUri}
                  size={44}
                />
                <View style={s.flex}>
                  <Text numberOfLines={1} style={designStyles.strong}>
                    {account.name}
                  </Text>
                  {account.bio ? (
                    <Text numberOfLines={2} style={designStyles.caption}>
                      {account.bio}
                    </Text>
                  ) : null}
                </View>
                <DesignIcon name="chevron" />
              </Pressable>
            ))
          ) : (
            <Text style={designStyles.caption}>
              {tab === 'followers'
                ? 'No followers to show.'
                : 'No accounts to show.'}
            </Text>
          )}
        </>
      )}
    </DesignScreen>
  );
}

function FollowLoadError({ onRetry }) {
  return (
    <Pressable accessibilityRole="button" onPress={onRetry} style={styles.followRetry}>
      <Text style={designStyles.caption}>Could not load followers. Try again</Text>
    </Pressable>
  );
}

function Count({ value, label, onPress }) {
  const display = value ?? '–';
  const Container = onPress ? Pressable : View;
  return (
    <Container
      accessible
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={value != null ? display + ' ' + label : label + ' count unavailable'}
      onPress={onPress}
      style={styles.count}
    >
      <Text style={designStyles.text}>{display}</Text>
      <Text style={designStyles.caption}>{label}</Text>
    </Container>
  );
}

export function SettingsScreen() {
  const { state, dispatch, isCloud } = useApp();
  const { session, signOut } = useSession();
  const nav = useAppNavigation();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const rows = [
    ['preference', 'Scent Preference', () => nav.navigate('Preference')],
    ['help', 'Help and About', () => nav.navigate('Help')],
    ['privacy', 'Privacy', () => nav.navigate('Privacy')],
    [
      'logout',
      'Log Out',
      () => setConfirmLogout(true),
    ],
  ];
  return (
    <DesignScreen
      paper
      header={<PageHeader title="Settings" onBack={nav.goBack} />}
      contentStyle={styles.settingsContent}
    >
      <Pressable
        style={styles.profileCard}
        accessibilityRole="button"
        onPress={() => nav.popTo('Home', { screen: 'Profile' })}
      >
        <Avatar photoUri={state.profile.photoUri} size={60} />
        <View style={styles.profileCardText}>
          <Text numberOfLines={1} style={designStyles.strong}>
            {state.profile.name}
          </Text>
          <Text numberOfLines={1} style={s.small}>
            {session?.email}
          </Text>
        </View>
        <DesignIcon name="chevron" />
      </Pressable>
      <Text style={[s.h2, styles.settingsHeading]}>General Settings</Text>
      {rows.map(([icon, label, action]) => (
        <Pressable
          style={styles.settingsRow}
          key={icon}
          accessibilityRole="button"
          onPress={action}
        >
          <DesignIcon name={icon} />
          <Text
            style={[designStyles.text, s.flex, icon === 'logout' && s.error]}
          >
            {label}
          </Text>
          {icon !== 'logout' ? <DesignIcon name="chevron" /> : null}
        </Pressable>
      ))}
      <View style={styles.reset}>
        <Button
          variant="danger"
          label={isCloud ? 'Reset account data' : 'Delete all local data'}
          onPress={() =>
            Alert.alert(
              isCloud ? 'Reset account data?' : 'Delete all local data?',
              isCloud
                ? 'This removes your profile, collections and wear history across devices. You can still sign in.'
                : 'Your collections, saved items and wear history will be removed from this device.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: async () => {
                    if (await dispatch({ type: 'reset' })) {
                      await signOut?.();
                    }
                  },
                },
              ],
            )
          }
        />
      </View>
      <ConfirmLogoutDialog
        visible={confirmLogout}
        isCloud={isCloud}
        onCancel={() => setConfirmLogout(false)}
        onConfirm={() => {
          setConfirmLogout(false);
          signOut?.();
        }}
      />
    </DesignScreen>
  );
}

export function EditProfileScreen() {
  const { state, dispatch } = useApp();
  const { session } = useSession();
  const nav = useAppNavigation();
  const [name, setName] = useState(state.profile.name);
  const [bio, setBio] = useState(state.profile.bio);
  const [photoUri, setPhotoUri] = useState(state.profile.photoUri);
  const [busy, setBusy] = useState(false);
  const canSave =
    Boolean(name.trim()) &&
    (name === state.profile.name || name.trim().length <= 20) &&
    (bio === state.profile.bio || bio.length <= 50);
  const pickingPhoto = useRef(false);
  const choosePhoto = async () => {
    if (busy || pickingPhoto.current) {
      return;
    }
    pickingPhoto.current = true;
    try {
      // Keep the photo small in the private account snapshot.
      const photo = await pickLibraryPhoto({
        size: 256,
        maxEncodedLength: 96000,
      });
      if (photo) {
        setPhotoUri(photo);
      }
    } catch (error) {
      Alert.alert('Could Not Open Photo', error.message);
    } finally {
      pickingPhoto.current = false;
    }
  };

  const save = async () => {
    if (!canSave || busy || pickingPhoto.current) {
      return;
    }
    setBusy(true);
    const saved = await dispatch({
      type: 'profile',
      profile: {
        ...state.profile,
        name,
        bio,
        ...(photoUri ? { photoUri } : {}),
      },
    });
    setBusy(false);
    if (saved) {
      nav.goBack();
    }
  };
  return (
    <DesignScreen
      paper
      header={
        <PageHeader title="Edit Profile" onBack={nav.goBack} bordered={false} />
      }
    >
      <View style={styles.editHero}>
        <DesignIcon name="profileWave" style={styles.wave} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change Photo"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={choosePhoto}
          style={styles.photoAction}
        >
          <Avatar photoUri={photoUri} size={105} />
          <Text style={designStyles.text}>Change Photo</Text>
        </Pressable>
      </View>
      <ProfileField
        label="Username"
        value={name}
        onChangeText={setName}
        limit={20}
      />
      <ProfileField label="Email" value={session?.email || ''} />
      <ProfileField
        label="Bio"
        value={bio}
        onChangeText={setBio}
        limit={50}
        multiline
      />
      <Button
        label="Save Changes"
        loading={busy}
        disabled={!canSave}
        onPress={save}
      />
    </DesignScreen>
  );
}

function ProfileField({ label, value, onChangeText, limit, multiline }) {
  return (
    <View style={styles.field}>
      <Text style={designStyles.caption}>{label}</Text>
      <View style={styles.inputBox}>
        <TextInput
          accessibilityLabel={label}
          value={value}
          editable={Boolean(onChangeText)}
          onChangeText={onChangeText}
          maxLength={limit}
          multiline={multiline}
          style={[styles.input, multiline && styles.bio]}
        />
        {limit ? (
          <Text style={styles.limit}>
            {value.length}/{limit}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function ScentTile({ scent, status, onPress, last }) {
  const [failedSource, setFailedSource] = useState(null);
  const label = scentLabel(scent);
  const accent = status === 'avoid' ? colors.danger : colors.green;
  const artwork = getNoteArtwork(
    scent,
    ACCORDS.includes(scent) ? scent : undefined,
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        status ? `${label}, ${status === 'like' ? 'liked' : 'avoided'}` : label
      }
      accessibilityState={{ selected: Boolean(status) }}
      onPress={onPress}
      style={[styles.scentTile, last && styles.scentTileLast]}
    >
      <View style={[styles.scentFrame, status && { borderColor: accent }]}>
        {artwork.source && artwork.source !== failedSource ? (
          <Image
            source={artwork.source}
            style={[styles.scentImage, !status && styles.scentIdle]}
            resizeMode="cover"
            onError={() => setFailedSource(artwork.source)}
          />
        ) : (
          <View style={styles.scentPlaceholder}>
            <Icon name="drop" color={colors.muted} size={24} />
          </View>
        )}
        {status ? (
          <View style={[styles.scentBadge, { backgroundColor: accent }]}>
            <Text style={styles.scentBadgeText}>
              {status === 'avoid' ? '✕' : '✓'}
            </Text>
          </View>
        ) : null}
      </View>
      <Text
        numberOfLines={2}
        style={[
          styles.scentLabel,
          status && { color: accent, fontFamily: sansBold },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function PreferenceScreen() {
  const { state, dispatch } = useApp();
  const nav = useAppNavigation();
  const { bottom } = useSafeAreaInsets();
  const [likes, setLikes] = useState(state.profile.likes);
  const [avoids, setAvoids] = useState(state.profile.avoids);
  const [mode, setMode] = useState('like');
  const [busy, setBusy] = useState(false);
  const toggle = scent => {
    const update = items =>
      items.includes(scent)
        ? items.filter(item => item !== scent)
        : [...items, scent];
    const clear = items => items.filter(item => item !== scent);
    setLikes(mode === 'like' ? update : clear);
    setAvoids(mode === 'like' ? clear : update);
  };
  const statusOf = scent =>
    likes.includes(scent) ? 'like' : avoids.includes(scent) ? 'avoid' : null;
  return (
    <View style={styles.preferencePage}>
      <DesignScreen
        paper
        header={
          <View style={styles.preferenceHeader}>
            <PageHeader
              title="Scent Preference"
              onBack={nav.goBack}
              bordered={false}
            />
            <View style={styles.modeBar}>
              <Segmented
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'like', label: `Like · ${likes.length}` },
                  { value: 'avoid', label: `Avoid · ${avoids.length}` },
                ]}
              />
              <Text style={designStyles.caption}>
                {mode === 'like'
                  ? 'Tap the scents you enjoy.'
                  : 'Tap the scents you want to stay away from.'}
              </Text>
            </View>
          </View>
        }
        contentStyle={styles.preferenceContent}
      >
        {SCENT_FAMILIES.map(family => (
          <View key={family.label} style={designStyles.stack}>
            <Text style={designStyles.strong}>{family.label}</Text>
            <View style={styles.scentGrid}>
              {family.scents.map((scent, index) => (
                <ScentTile
                  key={scent}
                  scent={scent}
                  status={statusOf(scent)}
                  last={index % 4 === 3}
                  onPress={() => toggle(scent)}
                />
              ))}
            </View>
          </View>
        ))}
      </DesignScreen>
      <View style={[styles.preferenceFooter, { paddingBottom: bottom + 12 }]}>
        <Button
          label="Save Preferences"
          loading={busy}
          onPress={async () => {
            setBusy(true);
            const saved = await dispatch({
              type: 'profile',
              profile: { ...state.profile, likes, avoids },
            });
            setBusy(false);
            if (saved) {
              nav.goBack();
            }
          }}
        />
      </View>
    </View>
  );
}

export function PrivacyScreen() {
  const { state, dispatch, isCloud } = useApp();
  const nav = useAppNavigation();
  return (
    <DesignScreen
      paper
      header={<PageHeader title="Privacy" onBack={nav.goBack} />}
    >
      <Text style={s.body}>
        {isCloud
          ? 'Your wear journal and private scentlists are visible only to you. Signed-in users can see your profile and public scentlists.'
          : 'Your wear journal is private. Set your preferences for when your profile is shared.'}
      </Text>
      {!isCloud && [
        ['shelf', 'Private My Shelf'],
        ['saved', 'Private Saved'],
      ].map(([section, label]) => (
        <View style={s.between} key={section}>
          <Text style={designStyles.text}>{label}</Text>
          <Switch
            accessibilityLabel={label}
            value={state.privacy[section]}
            onValueChange={value =>
              dispatch({ type: 'privacy', section, value })
            }
          />
        </View>
      ))}
    </DesignScreen>
  );
}

export function HelpScreen() {
  const nav = useAppNavigation();
  return (
    <DesignScreen
      paper
      header={<PageHeader title="Help and About" onBack={nav.goBack} />}
    >
      <Text style={s.h2}>About Essenza</Text>
      <Text style={s.body}>
        Essenza helps you discover fragrance notes, organize perfumes into
        scentlists, and keep a personal wear journal.
      </Text>
      <Text style={s.h3}>How do I record a wear?</Text>
      <Text style={s.body}>
        Open a fragrance, select Log wear, and save the date, occasion, and any
        notes you want to keep.
      </Text>
      <Text style={s.h3}>Where do I find wear statistics?</Text>
      <Text style={s.body}>
        Open Profile and select Perfume Stats to see how often you have worn
        each fragrance.
      </Text>
    </DesignScreen>
  );
}

export { NotificationsScreen } from './NotificationsScreen';

const styles = StyleSheet.create({
  profileGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 170,
  },
  profileHero: {
    paddingHorizontal: 4,
    paddingTop: 12,
    gap: 4,
    justifyContent: 'center',
  },
  wave: { position: 'absolute', left: -44, top: -8 },
  heroActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginRight: -14,
  },
  statsAction: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsIcon: { width: 29, height: 40 },
  statBar: {
    position: 'absolute',
    bottom: '16.67%',
    borderWidth: 2,
    borderRadius: 1,
    borderColor: colors.green,
    width: '16.67%',
  },
  statLeft: { left: '8.33%', top: '37.5%' },
  statMiddle: { left: '41.67%', top: '54.17%' },
  statRight: { left: '75%', top: '29.17%' },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
    paddingBottom: 6,
  },
  profileContent: { gap: 14 },
  avatarGroup: { alignItems: 'center', gap: 8 },
  profileName: { fontFamily: sansBold, fontSize: 26, color: colors.green },
  counts: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 4,
    marginTop: 10,
  },
  count: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 44,
    flexShrink: 1,
  },
  followRetry: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  collectionsContent: { paddingTop: 16 },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    gap: 12,
  },
  edit: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: colors.green,
    borderRadius: 20,
  },
  editText: { color: colors.white, fontFamily: sansBold, fontSize: 12 },
  journal: {
    minHeight: 30,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.green,
    gap: 6,
    borderRadius: 8,
  },
  verticalMenu: { transform: [{ rotate: '90deg' }] },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 42,
  },
  settingsContent: { paddingTop: 20, paddingHorizontal: 20 },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.canvas,
  },
  profileCardText: { flex: 1, gap: 2 },
  settingsHeading: { marginTop: 12 },
  reset: {
    marginTop: 'auto',
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  editHero: {
    alignItems: 'center',
    paddingTop: 34,
    paddingBottom: 28,
    minHeight: 170,
  },
  photoAction: { alignItems: 'center', gap: 8 },
  field: { gap: 4 },
  inputBox: { borderWidth: 1, borderColor: '#BFBFBF', borderRadius: 8 },
  input: {
    paddingHorizontal: 12,
    minHeight: 42,
    fontFamily: sans,
    color: colors.ink,
    fontSize: 16,
  },
  bio: { minHeight: 72, textAlignVertical: 'top' },
  limit: {
    color: colors.muted,
    fontSize: 11,
    textAlign: 'right',
    paddingRight: 8,
    paddingBottom: 5,
  },
  preferencePage: { flex: 1, backgroundColor: colors.white },
  preferenceHeader: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.muted,
  },
  modeBar: { paddingHorizontal: 20, paddingBottom: 14, gap: 8 },
  preferenceContent: { paddingTop: 20, paddingHorizontal: 20, gap: 28 },
  scentGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  scentTile: {
    width: '23.5%',
    marginRight: '2%',
    alignItems: 'center',
    gap: 6,
  },
  scentTileLast: { marginRight: 0 },
  scentFrame: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.line,
    overflow: 'hidden',
    backgroundColor: colors.canvas,
  },
  scentImage: { width: '100%', height: '100%' },
  scentPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scentIdle: { opacity: 0.55 },
  scentBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scentBadgeText: { color: colors.white, fontSize: 11, fontFamily: sansBold },
  scentLabel: {
    fontFamily: sans,
    fontSize: 12,
    lineHeight: 15,
    color: colors.muted,
    textAlign: 'center',
  },
  preferenceFooter: {
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
});
