import React from 'react';
import { AppState } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { act, renderHook } from '@testing-library/react-native';
import { useNow } from '../src/ui/useNow';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('refreshes the date on a focused screen and cleans up on unmount', () => {
  const start = new Date('2025-01-01T23:59:00Z');
  jest.useFakeTimers().setSystemTime(start);
  const removeAppListener = jest.fn();
  const appEvents = jest
    .spyOn(AppState, 'addEventListener')
    .mockReturnValue({ remove: removeAppListener });
  const removeNavigationListener = jest.fn();
  const navigation = {
    isFocused: () => true,
    addListener: jest.fn(() => removeNavigationListener),
  };
  const wrapper = ({ children }) => (
    <NavigationContext.Provider value={navigation}>
      {children}
    </NavigationContext.Provider>
  );
  const { result, unmount } = renderHook(useNow, { wrapper });
  expect(result.current).toEqual(start);

  act(() => jest.advanceTimersByTime(60000));
  expect(result.current.toISOString()).toBe('2025-01-02T00:00:00.000Z');
  jest.setSystemTime(new Date('2025-01-02T01:00:00Z'));
  const listener = appEvents.mock.calls[0][1];
  act(() => listener('active'));
  expect(result.current.toISOString()).toBe('2025-01-02T01:00:00.000Z');

  unmount();
  expect(removeAppListener).toHaveBeenCalledTimes(1);
  expect(removeNavigationListener).toHaveBeenCalledTimes(2);
  expect(jest.getTimerCount()).toBe(0);
});
