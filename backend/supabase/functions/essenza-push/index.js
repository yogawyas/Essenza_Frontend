import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { createFirebaseSender } from './firebase.js';

const messages = new Map([
  ['follow', 'started following you.'],
  ['like', 'liked your Scentlist.'],
  ['comment', 'commented on your Scentlist.'],
  ['save', 'saved your Scentlist.'],
]);

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();

async function isAuthorized(actual, expected) {
  if (!actual || !expected || actual.length > 512) return false;
  const [a, b] = await Promise.all([actual, expected].map(async value =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))),
  ));
  return a.reduce((difference, byte, index) => difference | (byte ^ b[index]), 0) === 0;
}

let send;
Deno.serve(async request => {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  const authorized = await isAuthorized(
    request.headers.get('X-Essenza-Push-Secret'),
    Deno.env.get('ESSENZA_PUSH_WEBHOOK_SECRET'),
  );
  if (!authorized) return new Response(null, { status: 401 });

  const payload = await request.json().catch(() => null);
  const { eventId, recipient, kind, actor } = payload ?? {};
  if (typeof eventId !== 'string' || !UUID.test(eventId) ||
      typeof recipient !== 'string' || !UUID.test(recipient) || !messages.has(kind)) {
    return new Response(null, { status: 400 });
  }

  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: devices, error } = await supabase
      .from('essenza_push_devices').select('installation_id,token')
      .eq('user_id', recipient).order('updated_at', { ascending: false }).limit(20);
    if (error) throw new Error('Could not load registered devices');
    if (!devices.length) return new Response(null, { status: 204 });

    send ??= createFirebaseSender(JSON.parse(Deno.env.get('ESSENZA_FCM_SERVICE_ACCOUNT') ?? '{}'));
    const name = typeof actor === 'string' ? actor.trim().slice(0, 60) : '';
    const body = `${name || 'Someone'} ${messages.get(kind)}`;
    const results = await Promise.allSettled(devices.map(async device => {
      const result = await send(device.token, { eventId, recipient, body });
      if (result === 'unregistered') {
        await supabase.from('essenza_push_devices').delete()
          .eq('installation_id', device.installation_id).eq('token', device.token);
      }
    }));
    const failures = results.filter(result => result.status === 'rejected');
    if (failures.length) {
      console.error('Essenza push delivery failed', failures.map(result => result.reason?.message));
      return new Response(null, { status: 502 });
    }
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error('Essenza push failed', error instanceof Error ? error.message : 'Unknown error');
    return new Response(null, { status: 500 });
  }
});
