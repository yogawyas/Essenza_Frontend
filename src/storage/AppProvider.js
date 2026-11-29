import React, {
  useCallback,
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { ActivityIndicator, Alert, AppState, Text, View } from 'react-native';
import { createInitialState } from '../domain/models';
import { LocalRepository } from './repository';
const Context = createContext(null);
export function AppProvider({ children, accountRepository, onSignOut }) {
  const [localRepository] = useState(() =>
    accountRepository ? null : new LocalRepository(),
  );
  const repository = accountRepository || localRepository;
  const [state, setState] = useState(createInitialState);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const activeLoad = useRef(null);
  const load = useCallback(() => {
    activeLoad.current?.abort();
    const controller = new AbortController();
    activeLoad.current = controller;
    setError(false);
    repository
      .load({ signal: controller.signal })
      .then(value => {
        if (!controller.signal.aborted) {
          setState(value);
          setReady(true);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError(true);
        }
      });
  }, [repository]);
  useEffect(() => {
    load();
    return () => activeLoad.current?.abort();
  }, [load]);
  useEffect(() => {
    if (!ready || !accountRepository?.readSnapshot) {
      return;
    }
    const controller = new AbortController();
    let previous = AppState.currentState;
    let lastCheck = Date.now();
    const listener = AppState.addEventListener('change', next => {
      const resumed = next === 'active' && previous !== 'active';
      previous = next;
      if (resumed && Date.now() - lastCheck >= 30000) {
        lastCheck = Date.now();
        accountRepository
          .revalidate(controller.signal)
          .then(value => {
            if (!controller.signal.aborted) {
              setState(value);
            }
          })
          .catch(() => {});
      }
    });
    return () => {
      controller.abort();
      listener.remove();
    };
  }, [accountRepository, ready]);
  const dispatch = async action => {
    const signal = activeLoad.current?.signal;
    try {
      const value = await repository.dispatch(action);
      if (signal?.aborted) {
        return false;
      }
      setState(value);
      return true;
    } catch (cause) {
      if (signal?.aborted) {
        return false;
      }
      if (accountRepository) {
        setState(repository.state);
      }
      Alert.alert(
        'Could Not Save',
        cause instanceof Error
          ? cause.message
          : 'Local storage is unavailable. Try again.',
      );
      return false;
    }
  };
  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: '#F8F6EE',
          padding: 28,
          gap: 16,
        }}
      >
        {error ? (
          <>
            <Text>
              {accountRepository
                ? 'Could not open your account data. Check your connection.'
                : 'Could not open your local data. Your existing data is still saved.'}
            </Text>
            <Text accessibilityRole="button" onPress={load}>
              Try Again
            </Text>
            {accountRepository ? (
              <Text accessibilityRole="button" onPress={onSignOut}>
                Log Out
              </Text>
            ) : (
              <Text
                accessibilityRole="button"
                onPress={() =>
                  Alert.alert(
                    'Delete local data?',
                    'This removes your profile, collections, and entries from this device.',
                    [
                      {
                        text: 'Cancel',
                        style: 'cancel',
                      },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: async () => {
                          if (
                            await dispatch({
                              type: 'reset',
                            })
                          ) {
                            setReady(true);
                          }
                        },
                      },
                    ],
                  )
                }
              >
                Reset Local Data
              </Text>
            )}
          </>
        ) : (
          <>
            <ActivityIndicator color="#163B2C" />
            <Text>Opening your collection…</Text>
          </>
        )}
      </View>
    );
  }
  return (
    <Context.Provider
      value={{
        state,
        dispatch,
        isCloud: Boolean(accountRepository),
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useApp(optional = false) {
  const store = useContext(Context);
  if (!store && !optional) {
    throw new Error('AppProvider required');
  }
  return store;
}
