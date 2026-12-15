const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const MESSAGING_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const encoder = new TextEncoder();

function base64Url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function encodeJson(value) {
  return base64Url(encoder.encode(JSON.stringify(value)));
}

export function createFirebaseSender({ project_id: projectId, client_email: email, private_key: pem }) {
  if (!projectId || !email || !pem?.includes('-----BEGIN PRIVATE KEY-----')) {
    throw new Error('Incomplete Firebase service account configuration');
  }
  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`;
  let cachedToken;
  let refreshingToken;

  async function exchangeToken() {
    const key = await crypto.subtle.importKey(
      'pkcs8',
      Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, '')), char => char.charCodeAt(0)),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const now = Math.floor(Date.now() / 1000);
    const claims = encodeJson({ iss: email, scope: MESSAGING_SCOPE, aud: TOKEN_ENDPOINT, iat: now, exp: now + 3600 });
    const unsigned = `${encodeJson({ alg: 'RS256', typ: 'JWT' })}.${claims}`;
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(unsigned));
    const response = await fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${base64Url(new Uint8Array(signature))}`,
      }),
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error(`Firebase OAuth failed (${response.status})`);
    const { access_token: value, expires_in: expiresIn } = await response.json();
    if (!value || !Number.isFinite(expiresIn)) throw new Error('Invalid Firebase OAuth response');
    cachedToken = { value, expiresAt: now + expiresIn };
    return value;
  }

  async function getToken() {
    if (cachedToken && cachedToken.expiresAt > Date.now() / 1000 + 60) return cachedToken.value;
    if (!refreshingToken) {
      refreshingToken = exchangeToken().finally(() => { refreshingToken = undefined; });
    }
    return refreshingToken;
  }

  return async (token, data) => {
    const accessToken = await getToken();
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: { token, data, android: { priority: 'HIGH', ttl: '3600s' } },
      }),
      signal: AbortSignal.timeout(4000),
    });
    if (response.ok) {
      await response.body?.cancel();
      return 'sent';
    }
    const result = await response.json().catch(() => ({}));
    if (result.error?.details?.some(detail =>
      detail['@type'] === 'type.googleapis.com/google.firebase.fcm.v1.FcmError' &&
      detail.errorCode === 'UNREGISTERED',
    )) return 'unregistered';
    throw new Error(`FCM delivery failed (${response.status})`);
  };
}
