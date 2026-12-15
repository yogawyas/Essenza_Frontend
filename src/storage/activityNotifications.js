import { useEffect } from 'react';
import {
  AppState,
  DeviceEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
} from 'react-native';

export function useActivityNotifications(client, userId) {
  useEffect(() => {
    const native = NativeModules.EssenzaNotifications;
    if (Platform.OS !== 'android' || !native || !userId) return;

    let active = true;
    let pending = false;
    let retry = false;
    let registeredToken;

    const sync = async () => {
      if (!active) return;
      if (pending) {
        retry = true;
        return;
      }
      pending = true;
      try {
        const registration = await native.getRegistration(userId);
        if (!active) return;
        if (!registration) {
          registeredToken = undefined;
          return;
        }
        if (registration.token === registeredToken) return;
        const { data, error } = await client.auth.getSession();
        if (!active || error || data?.session?.user?.id !== userId) return;
        const result = await client.rpc('register_essenza_push_device', {
          p_user_id: userId,
          p_installation: registration.installationId,
          p_token: registration.token,
        });
        if (!result.error) registeredToken = registration.token;
      } catch {
        // A failure here must not block access to the account.
      } finally {
        pending = false;
        if (retry) {
          retry = false;
          sync();
        }
      }
    };

    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') sync();
    });
    const token = DeviceEventEmitter.addListener('essenzaPushRegistrationChanged', sync);
    const start = async () => {
      if (Platform.Version >= 33) {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      }
      sync();
    };
    start().catch(() => {});
    return () => {
      active = false;
      appState.remove();
      token.remove();
    };
  }, [client, userId]);
}
