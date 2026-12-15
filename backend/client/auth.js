import { AppState, NativeModules, Platform } from 'react-native';
import { createAuthStorage } from './authStorage';
import { GoogleOAuth } from './googleOAuth';
import { ensurePkceCrypto } from './pkceCrypto';
import publicConfig from './publicConfig';
import { getSupabaseSessionStorage } from './supabase';

export const EMAIL_CONFIRMATION_REDIRECT = 'com.essenza.app://auth/email-confirmed';
let authOperation = Promise.resolve();
let restoringSession = false;

function clearAndroidNotificationAccount() {
  if (Platform.OS === 'android') {
    NativeModules.EssenzaNotifications?.stop().catch(() => {});
  }
}

function accountSession(session) {
  const user = session?.user;
  if (!user?.id || !user.email) {
    return null;
  }
  const metadata = user.user_metadata;
  const name = [
    metadata?.display_name,
    metadata?.full_name,
    metadata?.name,
  ].find(value => typeof value === 'string' && value.trim());
  return {
    mode: 'supabase',
    userId: user.id,
    email: user.email,
    name:
      (typeof name === 'string' && name.trim().slice(0, 40)) ||
      user.email.split('@')[0].slice(0, 40) ||
      'Explorer',
  };
}

function authError(cause, message) {
  switch (cause?.code) {
    case 'invalid_credentials':
      return new Error('Incorrect email or password.');
    case 'email_not_confirmed':
      return new Error('Confirm your email before signing in.');
    case 'weak_password':
      return new Error('Choose a stronger password.');
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return new Error('Too many requests. Wait a moment and try again.');
    default:
      return new Error(message);
  }
}

async function request(operation, message) {
  try {
    const { data, error } = await operation();
    if (error) {
      throw error;
    }
    return data;
  } catch (cause) {
    throw authError(cause, message);
  }
}

export class SupabaseAuthRepository {
  constructor(
    client,
    storage = createAuthStorage(),
    config = publicConfig,
    sessionStorage = getSupabaseSessionStorage(client),
  ) {
    this.auth = client.auth;
    this.googleOAuth = new GoogleOAuth(this.auth, storage, config);
    this.sessionStorage = sessionStorage;
  }

  enqueueAuth(operation) {
    const next = authOperation.then(operation, operation);
    authOperation = next;
    return next;
  }

  load() {
    return this.enqueueAuth(async () => {
      restoringSession = true;
      try {
        const { session } = await request(async () => {
          const result = await this.auth.getSession();
          if (result.error || result.data?.session || !this.sessionStorage) {
            return result;
          }
          const restored = await this.sessionStorage.restoreSession(this.auth);
          return { data: { session: restored } };
        }, 'Could not restore your session. Check your connection and try again.');
        return { session: accountSession(session) };
      } finally {
        restoringSession = false;
      }
    });
  }

  finishIntro() {}

  signIn(email, password) {
    return this.enqueueAuth(async () => {
      await this.googleOAuth.cancel();
      const { session } = await request(
        () =>
          this.auth.signInWithPassword({
            email: email.trim().toLowerCase(),
            password,
          }),
        'Could not sign in. Check your connection and try again.',
      );
      const account = accountSession(session);
      if (!account) {
        throw new Error('Could not open your account. Please sign in again.');
      }
      return account;
    });
  }

  register(name, email, password, confirmation) {
    return this.enqueueAuth(async () => {
      await this.googleOAuth.cancel();
      return this.registerAccount(name, email, password, confirmation);
    });
  }

  async registerAccount(name, email, password, confirmation) {
    const displayName = name.trim();
    const address = email.trim().toLowerCase();
    if (!displayName || displayName.length > 40) {
      throw new Error('Enter a username between 1 and 40 characters.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      throw new Error('Enter a valid email address.');
    }
    if (password.length < 8) {
      throw new Error('Use at least 8 characters.');
    }
    if (password !== confirmation) {
      throw new Error('Passwords do not match.');
    }
    const { session } = await request(() => {
      ensurePkceCrypto();
      return this.auth.signUp({
        email: address,
        password,
        options: {
          data: { display_name: displayName },
          emailRedirectTo: EMAIL_CONFIRMATION_REDIRECT,
        },
      });
    }, 'Could not register. Check your connection and try again.');
    return accountSession(session);
  }

  // Supabase's storage adapter retains sessions in memory and saves the refresh token.
  saveSession() {}

  signOut() {
    return this.enqueueAuth(async () => {
      await this.googleOAuth.cancel();
      await request(
        () => this.auth.signOut({ scope: 'local' }),
        'Could not log out. Please try again.',
      );
    });
  }

  startGoogleSignIn() {
    return this.enqueueAuth(() => this.googleOAuth.start());
  }

  completeGoogleSignIn(url) {
    return this.enqueueAuth(async () =>
      accountSession(await this.googleOAuth.complete(url)),
    );
  }

  cancelGoogleSignIn() {
    return this.enqueueAuth(() => this.googleOAuth.cancel());
  }

  subscribe(onSignedOut) {
    const refreshForState = state => {
      const update =
        state === 'active' || !state
          ? this.auth.startAutoRefresh()
          : this.auth.stopAutoRefresh();
      update.catch(() => {});
    };
    const lifecycle = AppState.addEventListener('change', refreshForState);
    const {
      data: { subscription },
    } = this.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT' && !restoringSession) {
        clearAndroidNotificationAccount();
        onSignedOut();
      }
    });
    refreshForState(AppState.currentState);
    return () => {
      lifecycle.remove();
      subscription.unsubscribe();
      this.auth.stopAutoRefresh().catch(() => {});
    };
  }
}
