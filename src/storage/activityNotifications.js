import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import { SupabaseAuthRepository } from '../../backend/client/auth';
import { getSupabase } from '../../backend/client/supabase';
import { listDeviceNotifications } from '../../backend/client/scentlistSocial';

const native = NativeModules.EssenzaNotifications;
let polling = null;

async function deliverActivity(userId) {
  const client = getSupabase();
  const before = await client.auth.getSession();
  if (before.error || before.data?.session?.user?.id !== userId) return;
  const events = await listDeviceNotifications();
  const after = await client.auth.getSession();
  if (after.error || after.data?.session?.user?.id !== userId) return;
  const items = events.filter(item => item.kind === 'follow' || item.kind === 'save').map(item => {
    const actor = item.actorName || 'Someone';
    return {
      id: item.id,
      createdAt: item.createdAt,
      message: item.kind === 'follow'
        ? `${actor} started following you`
        : `${actor} saved ${item.listTitle ? '“' + item.listTitle + '”' : 'your scentlist'}`,
    };
  });
  await native.deliver(userId, JSON.stringify(items));
}

export async function syncActivity(userId) {
  if (Platform.OS !== 'android' || !native || !userId) return;
  if (polling) return polling;
  polling = deliverActivity(userId).finally(() => { polling = null; });
  return polling;
}

export async function startActivityNotifications(userId) {
  if (Platform.OS !== 'android' || !native || !userId) return;
  if (Platform.Version >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  }
  const auth = new SupabaseAuthRepository(getSupabase());
  await auth.enqueueAuth(async () => {
    const current = await auth.auth.getSession();
    if (!current.error && current.data?.session?.user?.id === userId) {
      await native.schedule(userId);
    }
  });
  await syncActivity(userId);
}

export async function backgroundPoll({ userId }) {
  if (!userId || !native) return;
  try {
    const client = getSupabase();
    if (!client) return;
    const { session } = await new SupabaseAuthRepository(client).load();
    if (session?.userId === userId) await syncActivity(userId);
  } catch {
    // The next scheduled run retries transient network and session errors.
  }
}
