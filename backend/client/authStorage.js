const INVALID_REFRESH_CODES = new Set([
  'refresh_token_already_used',
  'refresh_token_not_found',
  'session_expired',
  'session_not_found',
  'user_not_found',
]);

export function createAuthStorage() {
  const keychain = require('react-native-keychain');
  const options = key => ({
    service: 'com.essenza.app.' + key,
    accessible: keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return {
    async getItem(key) {
      const credentials = await keychain.getGenericPassword(options(key));
      return credentials ? credentials.password : null;
    },
    async setItem(key, value) {
      const saved = await keychain.setGenericPassword(
        'supabase-session',
        value,
        options(key),
      );
      if (!saved) {
        throw new Error('Could not save the session securely on this device.');
      }
    },
    async removeItem(key) {
      if (!(await keychain.resetGenericPassword(options(key)))) {
        throw new Error('Could not clear the saved session.');
      }
    },
  };
}

function parseRefreshToken(raw) {
  try {
    const token = JSON.parse(raw)?.refresh_token;
    return typeof token === 'string' && token.trim() ? token : null;
  } catch {
    return null;
  }
}

export function createSessionStorage(sessionKey, secure = createAuthStorage()) {
  const refreshKey = sessionKey + '.refresh-token-v1';
  const memory = new Map();
  let writes = Promise.resolve();
  let generation = 0;
  let restoring = false;

  const enqueue = operation => {
    const next = writes.then(operation, operation);
    writes = next;
    return next;
  };
  const isVerifier = key =>
    key.startsWith(sessionKey) &&
    /^-(?:flows-|flow-[A-Za-z0-9_-]{8,64}-)?code-verifier$/.test(
      key.slice(sessionKey.length),
    );

  async function erase(key) {
    try {
      await secure.removeItem(key);
    } catch {
      // An empty record also invalidates any previous token if deletion fails.
      await secure.setItem(key, 'null');
    }
  }

  async function eraseRefreshToken() {
    await erase(sessionKey);
    await erase(refreshKey);
  }

  async function readRefreshToken() {
    const current = await secure.getItem(refreshKey);
    const legacy = await secure.getItem(sessionKey);
    const newToken = parseRefreshToken(current);
    const oldToken = parseRefreshToken(legacy);
    if (!newToken && oldToken) {
      // iOS Keychain writes replace entries with delete + add. Commit to a
      // different slot before removing the only restorable copy of a session.
      await secure.setItem(
        refreshKey,
        JSON.stringify({ refresh_token: oldToken }),
      );
    }
    if (legacy) {
      await erase(sessionKey);
    }
    if (current && !newToken && !oldToken) {
      await erase(refreshKey);
    }
    return newToken ?? oldToken;
  }

  const storage = {
    async getItem(key) {
      return isVerifier(key) ? secure.getItem(key) : memory.get(key) ?? null;
    },
    async setItem(key, value) {
      if (isVerifier(key)) {
        return secure.setItem(key, value);
      }
      if (key !== sessionKey) {
        memory.set(key, value);
        return;
      }
      const token = parseRefreshToken(value);
      if (!token) {
        throw new Error('Could not save the session securely on this device.');
      }
      const startedAt = generation;
      return enqueue(async () => {
        if (startedAt !== generation) {
          return;
        }
        await secure.setItem(
          refreshKey,
          JSON.stringify({ refresh_token: token }),
        );
        if (startedAt === generation) {
          memory.set(key, value);
        }
      });
    },
    async removeItem(key) {
      if (isVerifier(key)) {
        return secure.removeItem(key);
      }
      memory.delete(key);
      if (key === sessionKey) {
        generation += 1;
        if (!restoring) {
          await enqueue(eraseRefreshToken);
        }
      }
    },
  };

  async function restoreSession(auth) {
    const token = await enqueue(readRefreshToken);
    if (!token) {
      return null;
    }
    // During a cold refresh only the app can decide whether the saved token
    // was rejected permanently. The SDK clears its session on some other 4xxs.
    restoring = true;
    try {
      const { data, error } = await auth.refreshSession({
        refresh_token: token,
      });
      if (!error && data?.session) {
        return data.session;
      }
      if (
        error?.name === 'AuthSessionMissingError' ||
        INVALID_REFRESH_CODES.has(error?.code)
      ) {
        await enqueue(eraseRefreshToken);
        return null;
      }
      throw new Error('Could not restore the saved session.');
    } finally {
      restoring = false;
    }
  }

  return { storage, restoreSession };
}
