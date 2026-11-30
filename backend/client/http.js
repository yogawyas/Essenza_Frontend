const BACKOFF_MS = [1000, 2000, 4000];

function abortError() {
  const error = new Error('Request canceled or timed out.');
  error.name = 'AbortError';
  return error;
}

function aborted(signal) {
  if (signal.aborted) {
    throw abortError();
  }
}

function untilAbort(operation, signal) {
  return new Promise((resolve, reject) => {
    const cancel = () => reject(abortError());
    const complete = callback => value => {
      signal.removeEventListener('abort', cancel);
      callback(value);
    };
    Promise.resolve(operation).then(complete(resolve), complete(reject));
    if (signal.aborted) {
      cancel();
    } else {
      signal.addEventListener('abort', cancel, { once: true });
    }
  });
}

function wait(delay, signal) {
  aborted(signal);
  return new Promise((resolve, reject) => {
    const cancel = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, delay);
    signal.addEventListener('abort', cancel, { once: true });
  });
}

export function createHttpFetch({
  baseUrl,
  recoverUnauthorized,
  timeoutMs = 10000,
  backoff = BACKOFF_MS,
  fetchImpl = (...args) => fetch(...args),
}) {
  return async (input, init = {}) => {
    const method = (init.method || input?.method || 'GET').toUpperCase();
    const safe = method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
    const url = new URL(input?.url ?? input, baseUrl);
    if (baseUrl && url.origin !== new URL(baseUrl).origin) {
      throw new Error('Unexpected API origin.');
    }
    const parentSignal = init.signal ?? input?.signal;
    const controller = new AbortController();
    const signal = controller.signal;
    const cancel = () => controller.abort();
    if (parentSignal?.aborted) {
      cancel();
    } else {
      parentSignal?.addEventListener('abort', cancel, { once: true });
    }
    const timeout = setTimeout(cancel, timeoutMs);
    let retry = 0;
    let replayed = false;
    let headers = init.headers ?? input?.headers;
    try {
      while (true) {
        aborted(signal);
        let response;
        try {
          response = await untilAbort(
            fetchImpl(input, { ...init, headers, signal }),
            signal,
          );
        } catch (error) {
          aborted(signal);
          if (
            !safe ||
            retry === backoff.length ||
            error?.name !== 'TypeError'
          ) {
            throw error;
          }
          await wait(backoff[retry++], signal);
          continue;
        }
        aborted(signal);
        if (
          response.status === 401 &&
          !replayed &&
          recoverUnauthorized &&
          (url.pathname.startsWith('/rest/v1/') ||
            url.pathname.startsWith('/functions/v1/'))
        ) {
          const authHeaders = new Headers(headers);
          const failedBearer = authHeaders.get('authorization');
          const replacement = failedBearer?.startsWith('Bearer ')
            ? await untilAbort(
                recoverUnauthorized(failedBearer.slice(7)),
                signal,
              )
            : null;
          aborted(signal);
          if (replacement) {
            authHeaders.set('authorization', `Bearer ${replacement}`);
            headers = authHeaders;
            replayed = true;
            continue;
          }
        }
        if (!safe || response.status < 500 || retry === backoff.length) {
          return response;
        }
        await wait(backoff[retry++], signal);
      }
    } finally {
      clearTimeout(timeout);
      parentSignal?.removeEventListener('abort', cancel);
    }
  };
}

export function createSessionRecovery(getAuth) {
  const refreshing = new Map();
  let recent;
  return async rejectedToken => {
    if (!refreshing.has(rejectedToken)) {
      const operation = (async () => {
        const auth = getAuth();
        const current = (await auth.getSession()).data?.session;
        // A request started by a previous account must never cross sessions.
        const userId = current?.user?.id;
        if (!userId) {
          return null;
        }
        if (current.access_token !== rejectedToken) {
          // A late 401 can arrive after another request has rotated this token.
          return recent?.previous === rejectedToken &&
            recent.userId === userId &&
            recent.token === current.access_token &&
            recent.expiresAt > Date.now()
            ? recent.token
            : null;
        }
        const { data, error } = await auth.refreshSession();
        const session = data?.session;
        const token = session?.access_token;
        if (
          error ||
          session?.user?.id !== userId ||
          !token ||
          token === rejectedToken
        ) {
          return null;
        }
        recent = {
          previous: rejectedToken,
          token,
          userId,
          expiresAt: Date.now() + 30000,
        };
        return token;
      })()
        .catch(() => null)
        .finally(() => refreshing.delete(rejectedToken));
      refreshing.set(rejectedToken, operation);
    }
    return refreshing.get(rejectedToken);
  };
}
