import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Text, TextInput } from 'react-native';
import { DesignScreen } from '../src/ui/design';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppProvider } from '../src/storage/AppProvider';
import { SessionContext } from '../src/storage/SessionContext';
import { SearchScreen } from '../src/screens/SearchScreen';
import { OtherProfileScreen } from '../src/screens/ProfileFlow';
import { CollectionRow } from '../src/ui/CollectionRow';

const mockRpc = jest.fn();
const mockNavigate = jest.fn();
let mockRouteParams = { category: 'accounts' };
jest.mock('../backend/client/supabase', () => ({ getSupabase: () => ({ rpc: mockRpc }) }));
jest.mock('../machinelearning_Huggingface/usePerfumeSearch', () => ({
  usePerfumeSearch: () => ({ results: [] }),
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

