import { createSessionStorage } from './authStorage';
import { createHttpFetch, createSessionRecovery } from './http';
import publicConfig from './publicConfig';
import { createSnapshotReader } from './snapshot';

export { createAuthStorage } from './authStorage';

let client;
let sessionStorage;
let snapshotReader;

export function getSupabaseSessionStorage(supabase) {
  return supabase === client ? sessionStorage : undefined;
}

export function getAccountSnapshotReader(supabase) {
  return supabase === client ? snapshotReader : undefined;
}

export function getSupabase() {
  if (publicConfig.error) {
    throw new Error(publicConfig.error);
  }
  if (publicConfig.developmentDefault && !__DEV__) {
    throw new Error('Configure an explicit Supabase project for this build.');
  }
  if (!publicConfig.url) {
    if (__DEV__) {
      return null;
    }
    throw new Error('Supabase configuration is required for this build.');
  }
  if (publicConfig.localHttp && !__DEV__) {
    throw new Error('Use an HTTPS Supabase project URL for this build.');
  }
  if (client) {
    return client;
  }

  require('react-native-url-polyfill/auto');
  const { createClient } = require('@supabase/supabase-js');
  const storageKey = 'supabase.' + publicConfig.url;
  sessionStorage = createSessionStorage(storageKey);
  const request = createHttpFetch({
    baseUrl: publicConfig.url,
    recoverUnauthorized: createSessionRecovery(() => client.auth),
  });
  client = createClient(publicConfig.url, publicConfig.publishableKey, {
    db: { retry: false },
    global: { fetch: request, headers: { 'cache-control': 'no-store' } },
    auth: {
      storage: sessionStorage.storage,
      storageKey,
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  if (publicConfig.snapshotHttp) {
    snapshotReader = createSnapshotReader(client, publicConfig, request);
  }
  return client;
}
