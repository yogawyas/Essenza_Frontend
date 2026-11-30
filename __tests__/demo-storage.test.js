import { randomFillSync } from 'node:crypto';
import { TextDecoder, TextEncoder } from 'node:util';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fromByteArray, toByteArray } from 'base64-js';
import * as Keychain from 'react-native-keychain';
import { createInitialState } from '../src/domain/models';
import {
  AUTH_SESSION_KEY,
  AuthRepository,
  INTRO_SEEN_KEY,
} from '../src/storage/auth';
import { createEncryptedDemoStorage } from '../src/storage/demoStorage';
import { LocalRepository } from '../src/storage/repository';

jest.unmock('../src/storage/demoStorage');
jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'unlocked-device-only' },
  getGenericPassword: jest.fn(),
  setGenericPassword: jest.fn(),
}));

const COLLECTION_KEY = '@essenza/b2c-v1';
const PREFIX = 'essenza:aes-gcm:v1:';
const ERROR = 'Could not access secure local data. Try again.';
const identity = {
  mode: 'dummy',
  email: 'tester@example.invalid',
  name: 'Uji 🌿',
};
const profilePhoto = 'data:image/png;base64,aW1hZ2U=';

let stored;
let keys;
let previousGlobals;

beforeEach(() => {
  stored = new Map();
  keys = new Map();
  jest.clearAllMocks();
  AsyncStorage.getItem.mockImplementation(async key => stored.get(key) ?? null);
  AsyncStorage.setItem.mockImplementation(async (key, value) => {
    stored.set(key, value);
  });
  AsyncStorage.removeItem.mockImplementation(async key => {
    stored.delete(key);
  });
  Keychain.getGenericPassword.mockImplementation(
    async ({ service }) => keys.get(service) ?? false,
  );
  Keychain.setGenericPassword.mockImplementation(
    async (username, password, { service }) => {
      keys.set(service, { username, password });
      return true;
    },
  );
  const overrides = {
    crypto: { getRandomValues: randomFillSync },
    TextEncoder,
    TextDecoder,
  };
  previousGlobals = Object.keys(overrides).map(name => [
    name,
    Object.getOwnPropertyDescriptor(global, name),
  ]);
  Object.entries(overrides).forEach(([name, value]) => {
    Object.defineProperty(global, name, { configurable: true, value });
  });
});

afterEach(() => {
  previousGlobals.forEach(([name, descriptor]) => {
    if (descriptor) {
      Object.defineProperty(global, name, descriptor);
    } else {
      delete global[name];
    }
  });
});

test('the production demo repositories migrate the old identity and profile without losing photos or Unicode', async () => {
  const state = createInitialState();
  state.onboarded = true;
  state.profile.name = identity.name;
  state.profile.photoUri = profilePhoto;
  stored.set(COLLECTION_KEY, JSON.stringify(state));
  stored.set(AUTH_SESSION_KEY, JSON.stringify(identity));
  stored.set(INTRO_SEEN_KEY, 'true');

  await expect(new AuthRepository().load()).resolves.toEqual({
    introSeen: true,
    session: identity,
  });
  await expect(new LocalRepository().load()).resolves.toMatchObject({
    profile: { name: identity.name, photoUri: profilePhoto },
  });
  expect(stored.get(INTRO_SEEN_KEY)).toBe('true');
  expect(stored.get(COLLECTION_KEY)).toMatch(new RegExp('^' + PREFIX));
  expect(stored.get(COLLECTION_KEY)).not.toContain(profilePhoto);
  expect(stored.get(AUTH_SESSION_KEY)).toMatch(new RegExp('^' + PREFIX));
  expect(stored.get(AUTH_SESSION_KEY)).not.toContain(identity.email);
  expect(keys.size).toBe(2);
  for (const [, key, options] of Keychain.setGenericPassword.mock.calls) {
    expect(toByteArray(key)).toHaveLength(32);
    expect(options.accessible).toBe('unlocked-device-only');
  }

  const restarted = createEncryptedDemoStorage(AsyncStorage);
  expect(
    JSON.parse(await restarted.getItem(COLLECTION_KEY)).profile.photoUri,
  ).toBe(profilePhoto);
  expect(JSON.parse(await restarted.getItem(AUTH_SESSION_KEY))).toEqual(
    identity,
  );
  await new AuthRepository().signOut();
  await expect(restarted.getItem(AUTH_SESSION_KEY)).resolves.toBeNull();
  expect(stored.has(COLLECTION_KEY)).toBe(true);
});

test('rewrites with a fresh nonce and rejects tampered or malformed ciphertext', async () => {
  const storage = createEncryptedDemoStorage(AsyncStorage);
  const plaintext = JSON.stringify(identity);
  await storage.setItem(AUTH_SESSION_KEY, plaintext);
  const first = stored.get(AUTH_SESSION_KEY);
  await storage.setItem(AUTH_SESSION_KEY, plaintext);
  const second = stored.get(AUTH_SESSION_KEY);
  expect(second).not.toBe(first);
  await expect(storage.getItem(AUTH_SESSION_KEY)).resolves.toBe(plaintext);

  const bytes = toByteArray(second.slice(PREFIX.length));
  bytes[bytes.length - 1] = (bytes[bytes.length - 1] + 1) % 256;
  for (const damaged of [
    PREFIX + fromByteArray(bytes),
    PREFIX + '!',
    'essenza:aes-gcm:v2:unreadable',
  ]) {
    stored.set(AUTH_SESSION_KEY, damaged);
    await expect(storage.getItem(AUTH_SESSION_KEY)).rejects.toThrow(ERROR);
    expect(stored.get(AUTH_SESSION_KEY)).toBe(damaged);
  }
});

test('does not replace a legacy record when Keychain or disk writes fail', async () => {
  const storage = createEncryptedDemoStorage(AsyncStorage);
  const legacy = JSON.stringify(identity);
  stored.set(AUTH_SESSION_KEY, legacy);
  Keychain.setGenericPassword.mockRejectedValueOnce(new Error('native detail'));
  await expect(storage.getItem(AUTH_SESSION_KEY)).rejects.toThrow(ERROR);
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  expect(stored.get(AUTH_SESSION_KEY)).toBe(legacy);

  AsyncStorage.setItem.mockRejectedValueOnce(new Error('disk failure'));
  await expect(storage.getItem(AUTH_SESSION_KEY)).rejects.toThrow(ERROR);
  expect(stored.get(AUTH_SESSION_KEY)).toBe(legacy);
  await expect(storage.getItem(AUTH_SESSION_KEY)).resolves.toBe(legacy);
  expect(stored.get(AUTH_SESSION_KEY)).not.toBe(legacy);
});

test('cannot regenerate a missing key on read or expose new plaintext on failed secure writes', async () => {
  const storage = createEncryptedDemoStorage(AsyncStorage);
  await storage.setItem(AUTH_SESSION_KEY, JSON.stringify(identity));
  const ciphertext = stored.get(AUTH_SESSION_KEY);
  keys.clear();
  Keychain.setGenericPassword.mockClear();
  await expect(storage.getItem(AUTH_SESSION_KEY)).rejects.toThrow(ERROR);
  expect(Keychain.setGenericPassword).not.toHaveBeenCalled();

  Keychain.setGenericPassword.mockResolvedValueOnce(false);
  await expect(
    storage.setItem(AUTH_SESSION_KEY, JSON.stringify(identity)),
  ).rejects.toThrow(ERROR);
  expect(stored.get(AUTH_SESSION_KEY)).toBe(ciphertext);
});
