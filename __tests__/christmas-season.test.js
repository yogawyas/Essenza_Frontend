import React from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Image,
  StyleSheet,
} from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { isChristmasSeason } from '../src/domain/seasonalEvents';
import { ChristmasBanner } from '../src/ui/ChristmasBanner';
import { Avatar } from '../src/ui/design';
import { SeasonalProfileAvatar } from '../src/ui/SeasonalProfileAvatar';

let mockDate;
jest.mock('../src/ui/useNow', () => ({ useNow: () => mockDate }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: effect => require('react').useEffect(effect, [effect]),
}));

afterEach(() => jest.restoreAllMocks());

test('Christmas repeats each year from December 1 through 25 in local time', () => {
  expect(isChristmasSeason(new Date(2026, 10, 30, 23, 59))).toBe(false);
  expect(isChristmasSeason(new Date(2026, 11, 1))).toBe(true);
  expect(isChristmasSeason(new Date(2026, 11, 25, 23, 59))).toBe(true);
  expect(isChristmasSeason(new Date(2026, 11, 26))).toBe(false);
  expect(isChristmasSeason(new Date(2027, 11, 1))).toBe(true);
});

test('adds the decoration to the existing profile photo only during Christmas', () => {
  mockDate = new Date(2026, 11, 15);
  const photoUri = 'file:///profile.jpg';
  const result = render(<SeasonalProfileAvatar photoUri={photoUri} />);
  expect(
    screen.getByTestId('santa-hat', { includeHiddenElements: true }),
  ).toBeTruthy();
  expect(screen.UNSAFE_getByType(Avatar).props.photoUri).toBe(photoUri);
  mockDate = new Date(2026, 11, 26);
  result.rerender(<SeasonalProfileAvatar photoUri={photoUri} />);
  expect(
    screen.queryByTestId('santa-hat', { includeHiddenElements: true }),
  ).toBeNull();
  expect(screen.UNSAFE_getByType(Avatar).props.photoUri).toBe(photoUri);
});

test('Christmas artwork fills the banner without taking up space in the Home layout', () => {
  render(
    <ChristmasBanner date={new Date(2026, 11, 15)} onExplore={jest.fn()} />,
  );
  const { style } = screen.UNSAFE_getByType(Image).props;
  expect(StyleSheet.flatten(style)).toMatchObject({
    position: 'absolute',
    left: 0,
    top: 0,
  });
});

test('keeps the snowman with reduced motion and pauses snow in the background or on dismissal', async () => {
  const animation = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() };
  jest.spyOn(Animated, 'loop').mockReturnValue(animation);
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(true);
  let changeMotion;
  const removeMotionListener = jest.fn();
  jest
    .spyOn(AccessibilityInfo, 'addEventListener')
    .mockImplementation((_, listener) => {
      changeMotion = listener;
      return { remove: removeMotionListener };
    });
  let changeAppState;
  const removeAppListener = jest.fn();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    changeAppState = listener;
    return { remove: removeAppListener };
  });
  const onExplore = jest.fn();
  render(
    <ChristmasBanner date={new Date(2026, 11, 15)} onExplore={onExplore} />,
  );
  await act(async () => {});
  expect(animation.start).not.toHaveBeenCalled();
  expect(
    screen.getByTestId('christmas-snowman', { includeHiddenElements: true }),
  ).toBeTruthy();
  fireEvent.press(
    screen.getByRole('button', { name: 'Explore Christmas fragrances' }),
  );
  expect(onExplore).toHaveBeenCalledTimes(1);

  act(() => changeAppState('active'));
  act(() => changeMotion(false));
  expect(animation.start).toHaveBeenCalledTimes(1);
  act(() => changeAppState('background'));
  expect(animation.stop).toHaveBeenCalledTimes(1);
  act(() => changeAppState('active'));
  expect(animation.start).toHaveBeenCalledTimes(2);
  fireEvent.press(
    screen.getByRole('button', { name: 'Close Christmas banner' }),
  );
  expect(animation.stop).toHaveBeenCalledTimes(2);
  expect(removeMotionListener).toHaveBeenCalled();
  expect(removeAppListener).toHaveBeenCalled();
  expect(
    screen.queryByTestId('christmas-snowman', { includeHiddenElements: true }),
  ).toBeNull();
});
