export function createSnapshotReader(client, config, request) {
  return async ({ userId, etag, signal }) => {
    const { data, error } = await client.auth.getSession();
    const session = data?.session;
    if (error || session?.user?.id !== userId || !session?.access_token) {
      throw new Error('Account session does not match the read request.');
    }
    const headers = {
      apikey: config.publishableKey,
      authorization: `Bearer ${session.access_token}`,
      'cache-control': 'no-store',
    };
    if (etag) {
      headers['if-none-match'] = etag;
    }
    const response = await request(
      config.url + '/functions/v1/essenza-account',
      {
        headers,
        signal,
      },
    );
    const responseTag = response.headers.get('etag');
    if (response.status === 304 && etag && responseTag === etag) {
      return { notModified: true };
    }
    if (!response.ok || !responseTag) {
      throw new Error('Could not read the account snapshot.');
    }
    return { data: await response.json(), etag: responseTag };
  };
}
