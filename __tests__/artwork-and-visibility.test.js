import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Image, Switch } from 'react-native';
import { EditListScreen } from '../src/screens/EditListScreen';
import { getNoteArtwork } from '../src/domain/noteArtwork';
import { fragranceById } from '../src/domain/catalog';
import { Bottle } from '../src/ui/components';

const mockDispatch = jest.fn();
let mockList;
jest.mock('../src/storage/AppProvider', () => ({
  useApp: () => ({ state: { ...require('../src/domain/models').createInitialState(), lists: mockList ? [mockList] : [] }, dispatch: mockDispatch, isCloud: true }),
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ params: mockList ? { id: mockList.id } : {} }),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  usePreventRemove: jest.fn(),
}));

beforeEach(() => { mockList = null; });

test('cloud scentlists start private and can be made public', async () => {
  let tree;
  await act(async () => { tree = ReactTestRenderer.create(<EditListScreen />); });
  let toggle = tree.root.findByType(Switch);
  expect(toggle.props.value).toBe(true);
  await act(async () => toggle.props.onValueChange(false));
  toggle = tree.root.findByType(Switch);
  expect(toggle.props.value).toBe(false);
  await act(async () => tree.unmount());
});

test('editing a public cloud scentlist preserves its visibility', async () => {
  mockList = { id: 'list-1', title: 'Public list', description: '', visibility: 'public', color: '#163B2C', items: [] };
  let tree;
  await act(async () => { tree = ReactTestRenderer.create(<EditListScreen />); });
  expect(tree.root.findByType(Switch).props.value).toBe(false);
  await act(async () => tree.unmount());
});

test('new artwork covers screenshot notes and the user musky image', () => {
  for (const name of ['Aquatic Accord', 'Violet Leaf', 'Pepper', 'Papyrus', 'Ambroxan']) {
    expect(getNoteArtwork(name).source).toBeTruthy();
  }
  expect(getNoteArtwork('Musk').source).toBe(getNoteArtwork('musky', 'musky').source);
  expect(fragranceById('dylan-blue').photo.uri).toContain('versace.com');
  expect(fragranceById('gypsy-water').photo.uri).toContain('byredo.com');
  expect(fragranceById('sc-acqua-di-parma-buongiorno-dolce-far-niente').photo.uri).toContain('acquadiparma.com');
  for (const id of ['sc-issey-miyake-leau-dissey-pour-homme', 'scandal', 'sc-rabanne-fame']) {
    expect(fragranceById(id).photo).toBeTruthy();
  }
});

test('failed bottle photo falls back to an illustration', async () => {
  let tree;
  const fragrance = fragranceById('dylan-blue');
  await act(async () => { tree = ReactTestRenderer.create(<Bottle fragrance={fragrance} />); });
  await act(async () => tree.root.findByType(Image).props.onError());
  expect(tree.root.findAllByType(Image)).toHaveLength(0);
  await act(async () => tree.unmount());
});
