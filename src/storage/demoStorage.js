import AsyncStorage from '@react-native-async-storage/async-storage';
import { gcm } from '@noble/ciphers/aes.js';
import { fromByteArray, toByteArray } from 'base64-js';
import { createAuthStorage } from '../../backend/client/authStorage';
import { ensureSecureRandom } from '../../backend/client/pkceCrypto';

const ENVELOPE_PREFIX = 'essenza:aes-gcm:';
const ENVELOPE = ENVELOPE_PREFIX + 'v1:';
const KEY_SIZE = 32;
const NONCE_SIZE = 12;

function randomBytes(size) {
  ensureSecureRandom();
  return global.crypto.getRandomValues(new Uint8Array(size));
}

function textBytes(text) {
  if (typeof global.TextEncoder !== 'function') {
    require('fast-text-encoding');
  }
  return new global.TextEncoder().encode(text);
}

function bytesText(bytes) {
  if (typeof global.TextDecoder !== 'function') {
    require('fast-text-encoding');
  }
  return new global.TextDecoder().decode(bytes);
}

export function createEncryptedDemoStorage(storage, secure) {
  let queue = Promise.resolve();

  function enqueue(operation) {
    const next = queue.then(async () => {
      try {
        return await operation();
      } catch {
        throw new Error('Could not access secure local data. Try again.');
      }
    });
    queue = next.catch(() => {});
    return next;
  }

  async function cipherKey(key, createIfMissing) {
    const keychain = secure ?? createAuthStorage();
    const keyId = 'demo-key-v1.' + key;
    const storedKey = await keychain.getItem(keyId);
    if (storedKey) {
      const decoded = toByteArray(storedKey);
      if (decoded.length !== KEY_SIZE || fromByteArray(decoded) !== storedKey) {
        throw new Error('Invalid local encryption key.');
      }
      return decoded;
    }
    if (!createIfMissing) {
      throw new Error('Missing local encryption key.');
    }
    const created = randomBytes(KEY_SIZE);
    await keychain.setItem(keyId, fromByteArray(created));
    return created;
  }

  async function save(key, value) {
    const secret = await cipherKey(key, true);
    const nonce = randomBytes(NONCE_SIZE);
    const cipher = gcm(secret, nonce, textBytes(ENVELOPE + key));
    const ciphertext = cipher.encrypt(textBytes(value));
    const envelope = new Uint8Array(nonce.length + ciphertext.length);
    envelope.set(nonce);
    envelope.set(ciphertext, nonce.length);
    await storage.setItem(key, ENVELOPE + fromByteArray(envelope));
  }

  return {
    getItem(key) {
      return enqueue(async () => {
        const value = await storage.getItem(key);
        if (value === null) {
          return null;
        }
        if (!value.startsWith(ENVELOPE)) {
          if (value.startsWith(ENVELOPE_PREFIX)) {
            throw new Error('Unsupported local encryption version.');
          }
          // Upgrade in place after encryption succeeds, preserving data on failure.
          await save(key, value);
          return value;
        }
        const envelope = toByteArray(value.slice(ENVELOPE.length));
        const secret = await cipherKey(key, false);
        const nonce = envelope.subarray(0, NONCE_SIZE);
        const cipher = gcm(secret, nonce, textBytes(ENVELOPE + key));
        return bytesText(cipher.decrypt(envelope.subarray(NONCE_SIZE)));
      });
    },
    setItem(key, value) {
      return enqueue(() => save(key, value));
    },
    removeItem(key) {
      return enqueue(() => storage.removeItem(key));
    },
  };
}

export const demoStorage = createEncryptedDemoStorage(AsyncStorage);
