import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Share, Text, TextInput } from 'react-native';
import { DesignScreen } from '../src/ui/design';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppProvider } from '../src/storage/AppProvider';
import { SessionContext } from '../src/storage/SessionContext';
import { SearchScreen } from '../src/screens/SearchScreen';
import { OtherProfileScreen } from '../src/screens/ProfileFlow';
import { CollectionRow } from '../src/ui/CollectionRow';
import { profileIdFromUrl, shareProfile } from '../src/navigation/profileLinks';
import { Button } from '../src/ui/components';

const mockRpc = jest.fn();
const mockNavigate = jest.fn();
let mockRouteParams = { category: 'accounts' };
jest.mock('../backend/client/supabase', () => ({ getSupabase: () => ({ rpc: mockRpc }) }));
jest.mock('../machinelearning_Huggingface/usePerfumeSearch', () => ({
  usePerfumeSearch: () => ({ results: [] }),
}));
jest.mock('../src/ui/useNow', () => ({
  useNow: () => new Date(2026, 3, 10),
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, setParams: jest.fn() }),
  useRoute: () => ({ params: mockRouteParams }),
}));

beforeEach(() => {
  jest.useFakeTimers();
  AsyncStorage.getItem.mockResolvedValue(null);
  mockRpc.mockReset();
  mockNavigate.mockReset();
  mockRouteParams = { category: 'accounts' };
});

test('opens another user profile and its public scentlist', async () => {
  mockRouteParams = { id: 'other', searchProfile: { id: 'other', name: 'Alice' } };
  mockRpc.mockResolvedValue({ data: {
    name: 'Alice', bio: 'My favorite scents', shelfPrivate: false,
    collections: [{ id: 'list-1', title: 'Fresh', items: [], visibility: 'public' }],
  }, error: null });
  let renderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(<AppProvider><OtherProfileScreen /></AppProvider>);
  });
  expect(mockRpc).toHaveBeenCalledWith('get_essenza_public_profile', { p_user_id: 'other' });
  expect(renderer.root.findAllByType(Text).some(node => node.props.children === 'My favorite scents')).toBe(true);
  const row = renderer.root.findByType(CollectionRow);
  await act(async () => row.props.onPress());
  expect(mockNavigate).toHaveBeenCalledWith('List', expect.objectContaining({
    id: 'list-1', publicCollection: expect.objectContaining({ title: 'Fresh' }),
  }));
  await act(async () => renderer.unmount());
});
test('loads and persists a follow change on a real account profile', async () => {
  mockRouteParams = { id: 'other' };
  mockRpc.mockImplementation(async (method, params) => {
    if (method === 'get_essenza_public_profile') {
      return { data: { name: 'Alice', collections: [] } };
    }
    const following = method === 'set_essenza_follow' && params.p_follow;
    return { data: { followers: following ? 1 : 0, following: 0, isFollowing: following } };
  });
  let renderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <SessionContext.Provider value={{ session: { mode: 'supabase', userId: 'self' } }}>
        <AppProvider><OtherProfileScreen /></AppProvider>
      </SessionContext.Provider>,
    );
  });
  const button = () => renderer.root.findByType(Button);
  expect(button().props.label).toBe('Follow');
  expect(renderer.root.findAllByProps({ accessibilityLabel: '0 Followers' }).length).toBeGreaterThan(0);
  expect(renderer.root.findAllByProps({ accessibilityLabel: '0 Following' }).length).toBeGreaterThan(0);
  await act(async () => button().props.onPress());
  expect(mockRpc).toHaveBeenLastCalledWith('set_essenza_follow', {
    p_user_id: 'other', p_follow: true,
  });
  expect(button().props.label).toBe('Unfollow');
  await act(async () => button().props.onPress());
  expect(mockRpc).toHaveBeenLastCalledWith('set_essenza_follow', {
    p_user_id: 'other', p_follow: false,
  });
  expect(button().props.label).toBe('Follow');
  await act(async () => renderer.unmount());
});

test('keeps the follower counters visible without inventing zeros if Supabase cannot load them', async () => {
  mockRouteParams = { id: 'other' };
  mockRpc.mockImplementation(async method =>
    method === 'get_essenza_public_profile'
      ? { data: { name: 'Alice', collections: [] } }
      : { error: { code: 'PGRST202' } },
  );
  let renderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <SessionContext.Provider value={{ session: { mode: 'supabase', userId: 'self' } }}>
        <AppProvider><OtherProfileScreen /></AppProvider>
      </SessionContext.Provider>,
    );
  });
  expect(renderer.root.findAllByProps({ accessibilityLabel: 'Followers count unavailable' }).length).toBeGreaterThan(0);
  expect(renderer.root.findAllByProps({ accessibilityLabel: 'Following count unavailable' }).length).toBeGreaterThan(0);
  expect(renderer.root.findAllByType(Button)).toHaveLength(0);
  expect(renderer.root.findAllByType(Text).some(node =>
    node.props.children === 'Could not load followers. Try again',
  )).toBe(true);
  await act(async () => renderer.unmount());
});

test('shares a link that resolves to the intended account', async () => {
  const id = '00000000-0000-0000-0000-000000000082';
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });
  try {
    await shareProfile('Alice', id);
    const link = share.mock.calls[0][0].message.split('\n').pop();
    expect(profileIdFromUrl(link)).toBe(id);
    expect(profileIdFromUrl(link + '?extra=1')).toBeNull();
    expect(profileIdFromUrl('com.essenza.app://auth/callback')).toBeNull();
  } finally {
    share.mockRestore();
  }
});

afterEach(() => jest.useRealTimers());

async function mount() {
  let renderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <SessionContext.Provider value={{ session: { mode: 'supabase', userId: 'own' } }}>
        <AppProvider><SearchScreen /></AppProvider>
      </SessionContext.Provider>,
    );
  });
  return renderer;
}

test('searches backend usernames and opens the result', async () => {
  mockRpc.mockResolvedValue({ data: [{ user_id: 'other', username: 'Alice', photo_uri: 'data:image/png;base64,YWJj' }], error: null });
  const renderer = await mount();
  await act(async () => renderer.root.findByType(TextInput).props.onChangeText('ali'));
  await act(async () => { jest.advanceTimersByTime(300); });
  expect(mockRpc).toHaveBeenCalledWith('search_essenza_users', { p_query: 'ali' });
  const list = renderer.root.findByType(DesignScreen).props.list;
  expect(list.data).toEqual([{ id: 'other', name: 'Alice', photoUri: 'data:image/png;base64,YWJj' }]);
  const row = list.renderItem({ item: list.data[0] });
  await act(async () => row.props.onPress());
  expect(mockNavigate).toHaveBeenCalledWith('OtherProfile', {
    id: 'other', searchProfile: { id: 'other', name: 'Alice', photoUri: 'data:image/png;base64,YWJj' },
  });
  await act(async () => renderer.unmount());
});

test('reports backend failures rather than displaying no results', async () => {
  mockRpc.mockResolvedValue({ error: { message: 'unavailable' } });
  const renderer = await mount();
  await act(async () => renderer.root.findByType(TextInput).props.onChangeText('ali'));
  await act(async () => { jest.advanceTimersByTime(300); });
  expect(renderer.root.findAllByType(Text).some(node =>
    node.props.children === 'Could not search accounts. Check your connection and try again.',
  )).toBe(true);
  await act(async () => renderer.unmount());
});

