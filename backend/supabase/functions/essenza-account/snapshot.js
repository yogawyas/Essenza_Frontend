/* global AbortSignal, CompressionStream, Response, TextEncoder, crypto */
const PRIVATE_HEADERS = {
  'cache-control': 'private, no-store',
  vary: 'Authorization, Accept-Encoding',
};

function failure(message, status) {
  return Response.json(
    { error: message },
    {
      status,
      headers: { 'cache-control': 'no-store' },
    },
  );
}

function acceptsGzip(request) {
  return (request.headers.get('accept-encoding') ?? '')
    .split(',')
    .some(value => {
      const [encoding, ...params] = value.trim().toLowerCase().split(';');
      const quality = params
        .map(item => item.trim())
        .find(item => item.startsWith('q='));
      return encoding === 'gzip' && (!quality || Number(quality.slice(2)) > 0);
    });
}

async function versionTag(userId, row, digest) {
  const material = new TextEncoder().encode(
    JSON.stringify([userId, row?.revision, row?.updated_at]),
  );
  const hash = await digest(material);
  return (
    'W/"' +
    Array.from(new Uint8Array(hash), byte =>
      byte.toString(16).padStart(2, '0'),
    ).join('') +
    '"'
  );
}

export function snapshotHandler({
  projectUrl,
  publishableKey,
  fetchImpl = fetch,
  digest = value => crypto.subtle.digest('SHA-256', value),
}) {
  return async request => {
    if (request.method !== 'GET') {
      return new Response(null, { status: 405, headers: { allow: 'GET' } });
    }
    const authorization = request.headers.get('authorization');
    if (!authorization?.startsWith('Bearer ')) {
      return failure('Sign-in required.', 401);
    }
    const headers = {
      authorization,
      apikey: publishableKey,
      'cache-control': 'no-store',
    };
    const signal = AbortSignal.timeout(8000);
    try {
      const auth = await fetchImpl(projectUrl + '/auth/v1/user', {
        headers,
        signal,
      });
      if (auth.status === 401 || auth.status === 403) {
        return failure('Sign-in required.', 401);
      }
      if (!auth.ok) {
        return failure('Could not check the session.', 502);
      }
      const { id } = await auth.json();
      if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) {
        return failure('Sign-in required.', 401);
      }

      const snapshotUrl = new URL('/rest/v1/essenza_account_state', projectUrl);
      snapshotUrl.searchParams.set('user_id', 'eq.' + id);
      snapshotUrl.searchParams.set('limit', '1');
      const read = async fields => {
        snapshotUrl.searchParams.set('select', fields);
        const result = await fetchImpl(snapshotUrl, { headers, signal });
        if (!result.ok) {
          throw new Error('Snapshot read failed.');
        }
        const rows = await result.json();
        return rows[0] ?? null;
      };
      const candidates = request.headers.get('if-none-match');
      if (candidates && candidates.length <= 1024) {
        const revision = await read('revision,updated_at');
        const tag = await versionTag(id, revision, digest);
        if (
          candidates
            .split(',')
            .some(
              value =>
                value.trim().replace(/^W\//, '') === tag.slice(2) ||
                value.trim() === '*',
            )
        ) {
          return new Response(null, {
            status: 304,
            headers: { ...PRIVATE_HEADERS, etag: tag },
          });
        }
      }

      const row = await read('state,revision,updated_at');
      const tag = await versionTag(id, row, digest);
      const payload = JSON.stringify(
        row && { state: row.state, revision: row.revision },
      );
      const responseHeaders = {
        ...PRIVATE_HEADERS,
        etag: tag,
        'content-type': 'application/json; charset=utf-8',
      };
      if (payload.length >= 512 && acceptsGzip(request)) {
        const stream = new Response(payload).body.pipeThrough(
          new CompressionStream('gzip'),
        );
        return new Response(stream, {
          headers: { ...responseHeaders, 'content-encoding': 'gzip' },
        });
      }
      return new Response(payload, { headers: responseHeaders });
    } catch {
      return failure('Could not load account data.', 502);
    }
  };
}
