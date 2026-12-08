import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { TextInput } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppProvider } from '../src/storage/AppProvider';
import { SessionContext } from '../src/storage/SessionContext';
import { SearchScreen } from '../src/screens/SearchScreen';
import { Segmented } from '../src/ui/design';

let mockCategory = 'accounts';
const mockRpc = jest.fn();
jest.mock('../backend/client/supabase', () => ({ getSupabase: () => ({ rpc: mockRpc }) }));
jest.mock('../machinelearning_Huggingface/usePerfumeSearch', () => ({
  usePerfumeSearch: () => ({ results: [] }),
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), setParams: jest.fn() }),
  useRoute: () => ({ params: { category: mockCategory } }),
}));
let memory;
let tree;
async function mount(userId = 'owner') {
  await act(async () => {
    tree = ReactTestRenderer.create(
      <SessionContext.Provider value={{ session: { mode: 'supabase', userId } }}>
        <AppProvider><SearchScreen /></AppProvider>
      </SessionContext.Provider>,
    );
  });
}
const search = () => tree.root.findByType(TextInput);
const button = label => tree.root.findAll(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0];

beforeEach(() => {
  jest.useFakeTimers();
  mockCategory = 'accounts';
  memory = {};
  mockRpc.mockResolvedValue({ data: [], error: null });
  AsyncStorage.getItem.mockImplementation(async key => memory[key] || null);
  AsyncStorage.setItem.mockImplementation(async (key, value) => { memory[key] = value; });
});
afterEach(async () => {
  if (tree) await act(async () => tree.unmount());
  tree = null;
  jest.useRealTimers();
});

test('remembers account and perfume searches separately and restores them', async () => {
  await mount();
  await act(async () => search().props.onChangeText('Omi'));
  await act(async () => { jest.advanceTimersByTime(300); });
  await act(async () => search().props.onChangeText(''));
  expect(button('Search again: Omi')).toBeDefined();
  await act(async () => tree.root.findByType(Segmented).props.onChange('perfumes'));
  expect(button('Search again: Omi')).toBeUndefined();
  await act(async () => search().props.onChangeText('Dylan Blue'));
  await act(async () => search().props.onChangeText(''));
  expect(button('Search again: Dylan Blue')).toBeUndefined();
  await act(async () => search().props.onFocus());
  expect(button('Search again: Dylan Blue')).toBeDefined();
  await act(async () => tree.unmount());
  mockCategory = 'accounts';
  await mount();
  expect(button('Search again: Omi')).toBeDefined();
  await act(async () => button('Search again: Omi').props.onPress());
  expect(search().props.value).toBe('Omi');
});

test('removes one query or all history without affecting another account', async () => {
  await mount();
  for (const term of ['Omi', 'Yoga']) {
    await act(async () => search().props.onChangeText(term));
    await act(async () => search().props.onChangeText(''));
  }
  await act(async () => button('Remove search: Omi').props.onPress());
  expect(button('Search again: Omi')).toBeUndefined();
  expect(button('Search again: Yoga')).toBeDefined();
  await act(async () => tree.unmount());
  await mount('another-user');
  expect(button('Search again: Yoga')).toBeUndefined();
  await act(async () => tree.unmount());
  await mount();
  await act(async () => button('Clear search history').props.onPress());
  expect(button('Search again: Yoga')).toBeUndefined();
});
