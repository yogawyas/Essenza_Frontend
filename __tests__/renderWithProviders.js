import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { renderAsync } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider } from '../src/storage/AppProvider';

export function renderWithProviders(
  screen,
  { accountRepository, onSignOut } = {},
) {
  return renderAsync(
    <SafeAreaProvider>
      <NavigationContainer>
        <AppProvider
          accountRepository={accountRepository}
          onSignOut={onSignOut}
        >
          {screen}
        </AppProvider>
      </NavigationContainer>
    </SafeAreaProvider>,
  );
}
