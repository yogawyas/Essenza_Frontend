import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { CollectionScreen } from '../src/screens/CollectionScreen';
import { FragranceRow } from '../src/ui/components';

const mockNavigate = jest.fn();
let mockParams;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ params: mockParams }),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

beforeEach(() => {
  mockNavigate.mockReset();
  mockParams = {
    publicAuthor: { id: 'author-1', name: 'Omi' },
    publicCollection: { id: 'list-1', title: 'My collection', color: '#5B351D', description: 'A scent story', items: [] },
  };
});

test('empty public collection displays its owner and navigates back to their profile', async () => {
  let tree;
  await act(async () => { tree = ReactTestRenderer.create(<CollectionScreen />); });
  expect(tree.root.findAllByType(Text).some(node => node.props.children === 'There are no perfumes in this scentlist yet.')).toBe(true);
  const author = tree.root.findAll(node => node.props.accessibilityLabel === 'View profile: Omi' && typeof node.props.onPress === 'function')[0];
  await act(async () => author.props.onPress());
  expect(mockNavigate).toHaveBeenCalledWith('OtherProfile', { id: 'author-1', searchProfile: mockParams.publicAuthor });
  await act(async () => tree.unmount());
});

test('public perfumes remain openable and unavailable ones are explained', async () => {
  mockParams.publicCollection.items = [
    { fragranceId: 'ck-one', note: 'Fresh and bright' },
    { fragranceId: 'missing', note: '' },
  ];
  let tree;
  await act(async () => { tree = ReactTestRenderer.create(<CollectionScreen />); });
  expect(tree.root.findAllByType(Text).some(node => node.props.children === 'Some perfumes are not available in this version of the catalog.')).toBe(true);
  const row = tree.root.findByType(FragranceRow);
  await act(async () => row.props.onPress());
  expect(mockNavigate).toHaveBeenCalledWith('Fragrance', { id: 'ck-one' });
  await act(async () => tree.unmount());
});
