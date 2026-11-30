import { createHttpFetch, createSessionRecovery } from '../backend/client/http';

const baseUrl = 'https://essenza.example';
const rest = baseUrl + '/rest/v1/essenza_account_state';
const response = status => ({ status });

test('retries network and server errors with one deadline without retrying mutations', async () => {
  const fetchImpl = jest
    .fn()
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(response(502))
    .mockResolvedValueOnce(response(200))
    .mockResolvedValueOnce(response(503));
  const request = createHttpFetch({ baseUrl, fetchImpl, backoff: [0, 0] });

  await expect(request(rest)).resolves.toEqual(response(200));
  expect(fetchImpl).toHaveBeenCalledTimes(3);
  expect(fetchImpl.mock.calls[0][1].signal).toBe(
    fetchImpl.mock.calls[2][1].signal,
  );
  await expect(request(rest, { method: 'POST' })).resolves.toEqual(
    response(503),
  );
  expect(fetchImpl).toHaveBeenCalledTimes(4);
});

test('backs off by one, two, and four seconds after a slow network drops', async () => {
  jest.useFakeTimers();
  try {
    const start = Date.now();
    const attempts = [];
    const fetchImpl = jest.fn(() => {
      attempts.push(Date.now() - start);
      return new Promise((resolve, reject) => {
        setTimeout(() => {
          if (attempts.length < 4) {
            reject(new TypeError('network disconnected'));
          } else {
            resolve(response(200));
          }
        }, 350);
      });
    });
    const request = createHttpFetch({ baseUrl, fetchImpl });
    const completed = expect(request(rest)).resolves.toEqual(response(200));
    await jest.advanceTimersByTimeAsync(8400);
    await completed;
    expect(attempts).toEqual([0, 1350, 3700, 8050]);
  } finally {
    jest.useRealTimers();
  }
});

test('replays an authorized Data API request once after a 401 and keeps API key', async () => {
  const fetchImpl = jest.fn().mockResolvedValue(response(401));
  const recoverUnauthorized = jest.fn().mockResolvedValue('refreshed');
  const request = createHttpFetch({ baseUrl, fetchImpl, recoverUnauthorized });
  const headers = { Authorization: 'Bearer original', apikey: 'publishable' };

  await expect(request(rest, { method: 'POST', headers })).resolves.toEqual(
    response(401),
  );
  expect(recoverUnauthorized).toHaveBeenCalledTimes(1);
  expect(recoverUnauthorized).toHaveBeenCalledWith('original');
  expect(fetchImpl).toHaveBeenCalledTimes(2);
  expect(fetchImpl.mock.calls[1][1].headers.get('authorization')).toBe(
    'Bearer refreshed',
  );
  expect(fetchImpl.mock.calls[1][1].headers.get('apikey')).toBe('publishable');

  await request(baseUrl + '/auth/v1/token', { method: 'POST', headers });
  expect(recoverUnauthorized).toHaveBeenCalledTimes(1);
  await expect(request('https://elsewhere.example')).rejects.toThrow(
    'Unexpected API origin',
  );
});

test('honors request cancellation during backoff and times out stalled network calls', async () => {
  const external = new AbortController();
  const fetchImpl = jest.fn().mockResolvedValue(response(503));
  const request = createHttpFetch({ baseUrl, fetchImpl });
  const backoff = request(rest, { signal: external.signal });
  const canceled = expect(backoff).rejects.toMatchObject({
    name: 'AbortError',
  });
  await Promise.resolve();
  external.abort();
  await canceled;
  expect(fetchImpl).toHaveBeenCalledTimes(1);

  fetchImpl.mockImplementation(
    (_input, { signal }) =>
      new Promise((_, reject) => {
        signal.addEventListener('abort', () =>
          reject(new Error('network canceled')),
        );
      }),
  );
  const quickTimeout = createHttpFetch({ baseUrl, fetchImpl, timeoutMs: 5 });
  await expect(quickTimeout(rest)).rejects.toMatchObject({
    name: 'AbortError',
  });
});

test('shares refresh between 401s and never replays with another account token', async () => {
  const session = { access_token: 'original', user: { id: 'first' } };
  const auth = {
    getSession: jest.fn().mockResolvedValue({ data: { session } }),
    refreshSession: jest.fn().mockResolvedValue({
      data: { session: { ...session, access_token: 'refreshed' } },
    }),
  };
  const recover = createSessionRecovery(() => auth);
  await expect(
    Promise.all([recover('original'), recover('original')]),
  ).resolves.toEqual(['refreshed', 'refreshed']);
  expect(auth.refreshSession).toHaveBeenCalledTimes(1);

  auth.getSession.mockResolvedValue({
    data: { session: { ...session, access_token: 'refreshed' } },
  });
  await expect(recover('original')).resolves.toBe('refreshed');
  expect(auth.refreshSession).toHaveBeenCalledTimes(1);
  await expect(recover('other-token')).resolves.toBeNull();
  auth.getSession.mockResolvedValue({
    data: { session: { access_token: 'refreshed', user: { id: 'second' } } },
  });
  await expect(recover('original')).resolves.toBeNull();
  auth.getSession.mockResolvedValue({ data: { session } });
  auth.refreshSession.mockResolvedValue({
    data: { session: { user: { id: 'second' }, access_token: 'other' } },
  });
  await expect(recover('original')).resolves.toBeNull();
});
