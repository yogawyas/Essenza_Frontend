// QA: layar Perfume Stats serta logout & reset data di Settings.
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Alert, Text, TextInput } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppProvider } from '../src/storage/AppProvider';
import { SessionContext } from '../src/storage/SessionContext';
import { CATALOG } from '../src/domain/catalog';
import { createInitialState } from '../src/domain/models';
import { StatsScreen } from '../src/screens/JournalFlow';
import { SettingsScreen } from '../src/screens/ProfileFlow';
import { Button } from '../src/ui/components';

const mockNav = { navigate: jest.fn(), goBack: jest.fn(), setParams: jest.fn(), popTo: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNav,
  useRoute: () => ({ params: {} }),
}));

const STATE_KEY = '@essenza/b2c-v1';
const [A, B] = CATALOG;
const log = (id, fragranceId, wornAt) => ({ id, fragranceId, wornAt, occasion: 'Santai', note: '' });
let renderer;
let signOut;

function seed(state) {
  AsyncStorage.getItem.mockImplementation(async key =>
    key === STATE_KEY && state ? JSON.stringify(state) : null,
  );
}
async function mount(screen) {
  signOut = jest.fn(async () => undefined);
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <SessionContext.Provider value={{ session: { mode: 'dummy', email: 'essenza@test.com' }, signOut }}>
        <AppProvider>{screen}</AppProvider>
      </SessionContext.Provider>,
    );
  });
}
const texts = () =>
  renderer.root.findAllByType(Text).map(node => [].concat(node.props.children).join(''));
async function pressText(label) {
  let node = renderer.root.findAllByType(Text).find(n => n.props.children === label);
  while (node && typeof node.props.onPress !== 'function') {
    node = node.parent;
  }
  await act(async () => node.props.onPress());
}

beforeEach(() => {
  jest.clearAllMocks();
  AsyncStorage.setItem.mockResolvedValue(undefined);
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = undefined;
});

describe('Statistik pemakaian (layar Perfume Stats)', () => {
  test('UI-STAT-01 parfum diurutkan dari yang paling sering dipakai', async () => {
    seed({
      ...createInitialState(),
      logs: [
        log('1', B.id, '2025-04-09T08:00:00.000Z'),
        log('2', A.id, '2025-04-08T08:00:00.000Z'),
        log('3', A.id, '2025-04-07T08:00:00.000Z'),
      ],
    });
    await mount(<StatsScreen />);
    const worn = texts().filter(t => t.startsWith('Worn '));
    expect(worn).toEqual(['Worn 2 times', 'Worn 1 time']);
  });

  test('UI-STAT-02 tanpa log tampil "No statistics yet"', async () => {
    seed(null);
    await mount(<StatsScreen />);
    expect(texts()).toContain('No statistics yet');
  });

  test('UI-STAT-03 pencarian tanpa hasil tampil "No perfumes found"', async () => {
    seed({ ...createInitialState(), logs: [log('1', A.id, '2025-04-08T08:00:00.000Z')] });
    await mount(<StatsScreen />);
    await act(async () => renderer.root.findByType(TextInput).props.onChangeText('qwxzv'));
    expect(texts()).toContain('No perfumes found');
  });
});

describe('Logout dan reset (layar Settings)', () => {
  test('UI-OUT-01 Log Out meminta konfirmasi lalu memanggil signOut', async () => {
    seed(null);
    await mount(<SettingsScreen />);
    await pressText('Log Out');
    const [title, message, buttons] = Alert.alert.mock.calls[0];
    expect(title).toBe('Log out?');
    expect(message).toBe('Your data will stay on this device.');
    expect(signOut).not.toHaveBeenCalled();
    await act(async () => buttons.find(b => b.text === 'Log Out').onPress());
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  test('UI-RST-01 Delete all local data → konfirmasi, data dikosongkan, lalu logout', async () => {
    seed({ ...createInitialState(), favorites: [A.id] });
    await mount(<SettingsScreen />);
    const reset = renderer.root.findAllByType(Button).find(b => b.props.label === 'Delete all local data');
    await act(async () => reset.props.onPress());
    const [title, , buttons] = Alert.alert.mock.calls[0];
    expect(title).toBe('Delete all local data?');
    await act(async () => buttons.find(b => b.text === 'Delete').onPress());
    const written = AsyncStorage.setItem.mock.calls.find(([key]) => key === STATE_KEY);
    expect(JSON.parse(written[1])).toEqual(createInitialState());
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  test('UI-RST-02 Cancel pada konfirmasi reset tidak menghapus data', async () => {
    seed({ ...createInitialState(), favorites: [A.id] });
    await mount(<SettingsScreen />);
    const reset = renderer.root.findAllByType(Button).find(b => b.props.label === 'Delete all local data');
    await act(async () => reset.props.onPress());
    const buttons = Alert.alert.mock.calls[0][2];
    expect(buttons.find(b => b.text === 'Cancel').onPress).toBeUndefined();
    expect(AsyncStorage.setItem).not.toHaveBeenCalledWith(STATE_KEY, expect.anything());
    expect(signOut).not.toHaveBeenCalled();
  });

  test('UI-RST-03 bila reset gagal disimpan, logout tidak dijalankan', async () => {
    seed({ ...createInitialState(), favorites: [A.id] });
    await mount(<SettingsScreen />);
    AsyncStorage.setItem.mockRejectedValueOnce(new Error('Storage unavailable'));
    const reset = renderer.root.findAllByType(Button).find(b => b.props.label === 'Delete all local data');
    await act(async () => reset.props.onPress());
    await act(async () => Alert.alert.mock.calls[0][2].find(b => b.text === 'Delete').onPress());
    expect(Alert.alert).toHaveBeenLastCalledWith('Could Not Save', 'Storage unavailable');
    expect(signOut).not.toHaveBeenCalled();
  });
});
