import { createClient } from '@supabase/supabase-js';
import { SupabaseAuthRepository } from '../backend/client/auth';
import { createSessionStorage } from '../backend/client/authStorage';

const config = {
  url: 'https://essenza.example',
  publishableKey: 'sb_publishable_test',
};
const storageKey = 'supabase.' + config.url;
const refreshKey = storageKey + '.refresh-token-v1';
const tokenRecord = refreshToken =>
  JSON.stringify({ refresh_token: refreshToken });
const account = {
  mode: 'supabase',
  userId: 'test-user',
  email: 'test@example.invalid',
  name: 'Explorer',
};
const initialSession = {
  access_token: 'initial-access',
  refresh_token: 'initial-refresh',
  provider_token: 'provider-token',
  provider_refresh_token: 'provider-refresh',
  expires_in: 3600,
  token_type: 'bearer',
  user: {
    id: account.userId,
    email: account.email,
    user_metadata: { display_name: account.name },
  },
};
const rotatedSession = {
  ...initialSession,
  access_token: 'rotated-access',
  refresh_token: 'rotated-refresh',
};

function secureFixture(records = new Map()) {
  return {
    records,
    secure: {
      getItem: jest.fn(async key => records.get(key) ?? null),
      setItem: jest.fn(async (key, value) => {
        records.set(key, value);
      }),
      removeItem: jest.fn(async key => {
        records.delete(key);
      }),
    },
  };
}

function response(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: key =>
        key.toLowerCase() === 'x-supabase-api-version' ? '2024-01-01' : null,
    },
    json: async () => data,
  };
}

function setup(secure, fetch) {
  const adapter = createSessionStorage(storageKey, secure);
  const client = createClient(config.url, config.publishableKey, {
    auth: {
      storage: adapter.storage,
      storageKey,
      flowType: 'pkce',
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: { fetch },
    realtime: { transport: jest.fn() },
  });
  return {
    client,
    adapter,
    repo: new SupabaseAuthRepository(client, secure, config, adapter),
  };
}

test('password login keeps access and provider tokens in memory; restart rotates the secure token and logout clears it', async () => {
  const { records, secure } = secureFixture();
  const fetch = jest
    .fn()
    .mockResolvedValueOnce(response(initialSession))
    .mockResolvedValueOnce(response(rotatedSession))
    .mockResolvedValueOnce(response(null, 204));
  const running = setup(secure, fetch);
  await expect(running.repo.signIn(account.email, 'password')).resolves.toEqual(
    account,
  );
  expect(records.get(refreshKey)).toBe(
    tokenRecord(initialSession.refresh_token),
  );
  expect(
    (await running.client.auth.getSession()).data.session.access_token,
  ).toBe('initial-access');

  const restarted = setup(secure, fetch);
  await expect(
    restarted.adapter.storage.getItem(storageKey),
  ).resolves.toBeNull();
  await expect(restarted.repo.load()).resolves.toEqual({ session: account });
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
    refresh_token: 'initial-refresh',
  });
  expect(records.get(refreshKey)).toBe(
    tokenRecord(rotatedSession.refresh_token),
  );
  expect(
    (await restarted.client.auth.getSession()).data.session.access_token,
  ).toBe('rotated-access');
  await restarted.repo.signOut();
  expect(records.has(refreshKey)).toBe(false);
  await expect(restarted.repo.load()).resolves.toEqual({ session: null });
  expect(fetch).toHaveBeenCalledTimes(3);
});

test('migrates a legacy full keychain record before fetching and keeps its refresh token through a rate limit', async () => {
  const { records, secure } = secureFixture(
    new Map([[storageKey, JSON.stringify(initialSession)]]),
  );
  const fetch = jest.fn(async () => {
    expect(records.has(storageKey)).toBe(false);
    expect(records.get(refreshKey)).toBe(
      tokenRecord(initialSession.refresh_token),
    );
    return response(
      { code: 'over_request_rate_limit', msg: 'sensitive raw message' },
      429,
    );
  });
  await expect(setup(secure, fetch).repo.load()).rejects.toThrow(
    'Could not restore your session. Check your connection and try again.',
  );
  expect(records.get(refreshKey)).toBe(
    tokenRecord(initialSession.refresh_token),
  );
  const recoveredFetch = jest.fn().mockResolvedValue(response(rotatedSession));
  await expect(setup(secure, recoveredFetch).repo.load()).resolves.toEqual({
    session: account,
  });
  expect(records.get(refreshKey)).toBe(
    tokenRecord(rotatedSession.refresh_token),
  );
});

test('keeps the original session if it cannot write the new refresh-only keychain slot', async () => {
  const legacy = JSON.stringify(initialSession);
  const { records, secure } = secureFixture(new Map([[storageKey, legacy]]));
  secure.setItem.mockRejectedValueOnce(new Error('Keychain unavailable'));
  const fetch = jest.fn();
  await expect(setup(secure, fetch).repo.load()).rejects.toThrow(
    'Could not restore your session.',
  );
  expect(records.get(storageKey)).toBe(legacy);
  expect(records.has(refreshKey)).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});

test('erases a definitively revoked refresh token and returns to login', async () => {
  const { records, secure } = secureFixture(
    new Map([[refreshKey, tokenRecord('revoked-test-token')]]),
  );
  const fetch = jest
    .fn()
    .mockResolvedValue(response({ code: 'refresh_token_not_found' }, 400));
  await expect(setup(secure, fetch).repo.load()).resolves.toEqual({
    session: null,
  });
  expect(records.has(refreshKey)).toBe(false);
});

test('keeps PKCE verifier slots secure through restart and any other SDK data in memory', async () => {
  const { records, secure } = secureFixture();
  const { storage } = createSessionStorage(storageKey, secure);
  const keys = [
    storageKey + '-code-verifier',
    storageKey + '-flows-code-verifier',
    storageKey + '-flow-example-flow-id-code-verifier',
  ];
  for (const key of keys) {
    await storage.setItem(key, 'test-verifier');
    await expect(
      createSessionStorage(storageKey, secure).storage.getItem(key),
    ).resolves.toBe('test-verifier');
  }
  const userKey = storageKey + '-user';
  await storage.setItem(userKey, 'test-user-metadata');
  expect(records.has(userKey)).toBe(false);
  await storage.removeItem(keys[0]);
  expect(records.has(keys[0])).toBe(false);
});

test('an in-flight keychain write cannot republish a session after logout', async () => {
  const { records, secure } = secureFixture();
  const { storage } = createSessionStorage(storageKey, secure);
  let finishWrite;
  let reportWriteStarted;
  const writeStarted = new Promise(resolve => {
    reportWriteStarted = resolve;
  });
  secure.setItem.mockImplementationOnce(
    (key, value) =>
      new Promise(resolve => {
        finishWrite = () => {
          records.set(key, value);
          resolve();
        };
        reportWriteStarted();
      }),
  );
  const write = storage.setItem(storageKey, JSON.stringify(initialSession));
  await writeStarted;
  const remove = storage.removeItem(storageKey);
  finishWrite();
  await Promise.all([write, remove]);
  await expect(storage.getItem(storageKey)).resolves.toBeNull();
  expect(records.has(refreshKey)).toBe(false);
});
