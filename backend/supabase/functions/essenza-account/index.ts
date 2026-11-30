import { snapshotHandler } from './snapshot.js';

const projectUrl = Deno.env.get('SUPABASE_URL');
const publishableKey = Deno.env.get('SUPABASE_ANON_KEY');

if (!projectUrl || !publishableKey) {
  throw new Error('Supabase URL and public API key must be configured.');
}

Deno.serve(snapshotHandler({ projectUrl, publishableKey }));
