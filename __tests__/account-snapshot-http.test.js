/** @jest-environment node */
/* global Request, Response */
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { AccountRepository } from '../backend/client/AccountRepository';
import { createSnapshotReader } from '../backend/client/snapshot';
import { snapshotHandler } from '../backend/supabase/functions/essenza-account/snapshot';
import { createInitialState } from '../src/domain/models';

const projectUrl = 'https://essenza.example';
const publishableKey = 'fixture-public-key';
const firstUser = 'ed454dbe-ffc6-4003-af82-625507a2bbb1';
const secondUser = '0af8e9d6-feae-4727-b9df-98710bb1f9d8';
const route = projectUrl + '/functions/v1/essenza-account';
const digest = value => createHash('sha256').update(value).digest();

function setup() {
  const state = createInitialState();
  state.profile.bio = 'private fixture '.repeat(350);
  const row = { state, revision: 1, updated_at: '2026-11-26T08:00:00Z' };
  const db = jest.fn(async (url, { headers }) => {
    const target = new URL(url);
    const id = headers.authorization.endsWith('one') ? firstUser : secondUser;
    if (target.pathname === '/auth/v1/user') {
      return headers.authorization.endsWith('invalid')
        ? new Response(null, { status: 401 })
        : Response.json({ id });
    }
    expect(target.searchParams.get('user_id')).toBe('eq.' + id);
    expect(headers.apikey).toBe(publishableKey);
    if (id === secondUser) {
      return Response.json([]);
    }
    const fields = target.searchParams.get('select');
    return Response.json(
      fields.startsWith('state')
        ? [row]
        : [{ revision: row.revision, updated_at: row.updated_at }],
    );
  });
  const handler = snapshotHandler({
    projectUrl,
    publishableKey,
    fetchImpl: db,
    digest,
  });
  const request = (token, headers) =>
    handler(
      new Request(route, {
        headers: { authorization: `Bearer ${token}`, ...headers },
      }),
    );
  return { row, db, request, handler };
}

test('requires valid credentials before reading a snapshot', async () => {
  const { handler, request, db } = setup();
  expect((await handler(new Request(route))).status).toBe(401);
  expect((await request('invalid')).status).toBe(401);
  expect(db).toHaveBeenCalledTimes(1);
  expect((await handler(new Request(route, { method: 'POST' }))).status).toBe(
    405,
  );
});

test('returns 304 without fetching account state and cannot reuse a tag across accounts', async () => {
  const { db, request, row } = setup();
  const first = await request('one');
  const tag = first.headers.get('etag');
  expect(tag).toMatch(/^W\/"[0-9a-f]{64}"$/);
  expect(first.headers.get('cache-control')).toBe('private, no-store');
  const unchanged = await request('one', { 'if-none-match': tag });
  expect(unchanged.status).toBe(304);
  expect(await unchanged.text()).toBe('');
  expect(db.mock.calls[3][0].searchParams.get('select')).toBe(
    'revision,updated_at',
  );

  const second = await request('two', { 'if-none-match': tag });
  expect(second.status).toBe(200);
  expect(second.headers.get('etag')).not.toBe(tag);
  expect(await second.json()).toBeNull();

  row.revision += 1;
  const updated = await request('one', { 'if-none-match': tag });
  expect(updated.status).toBe(200);
  expect((await updated.json()).revision).toBe(2);
});

test('uses gzip for negotiated JSON and keeps the same version tag', async () => {
  const { request } = setup();
  const plain = await request('one', { 'accept-encoding': 'gzip;q=0' });
  const zipped = await request('one', { 'accept-encoding': 'gzip, br' });
  expect(plain.headers.get('content-encoding')).toBeNull();
  expect(zipped.headers.get('content-encoding')).toBe('gzip');
  expect(zipped.headers.get('etag')).toBe(plain.headers.get('etag'));
  const bytes = Buffer.from(await zipped.arrayBuffer());
  const original = await plain.text();
  expect(gunzipSync(bytes).toString()).toBe(original);
  expect(bytes.length).toBeLessThan(Buffer.byteLength(original) * 0.4);
});

test('reuses the account cache on 304 and refreshes the tag after a write', async () => {
  const { handler, row } = setup();
  const fetchImpl = jest.fn((url, init) => handler(new Request(url, init)));
  const client = {
    auth: {
      getSession: jest.fn().mockResolvedValue({
        data: {
          session: {
            user: { id: firstUser },
            access_token: 'one',
          },
        },
      }),
    },
    rpc: jest.fn().mockImplementation(async (_name, args) => {
      row.state = args.p_state;
      return { data: ++row.revision };
    }),
  };
  const read = createSnapshotReader(
    client,
    { url: projectUrl, publishableKey },
    fetchImpl,
  );
  const repo = new AccountRepository(
    client,
    { userId: firstUser, name: 'A' },
    read,
  );
  const original = await repo.load();
  await expect(repo.load()).resolves.toBe(original);
  expect(fetchImpl.mock.calls[1][1].headers['if-none-match']).toMatch(/^W\//);
  await repo.dispatch({ type: 'privacy', section: 'shelf', value: true });
  expect((await repo.load()).privacy.shelf).toBe(true);
  expect(fetchImpl.mock.calls[2][1].headers['if-none-match']).toBeUndefined();
  await expect(read({ userId: secondUser })).rejects.toThrow('does not match');
});
