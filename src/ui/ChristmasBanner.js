import React, { useCallback, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { isChristmasSeason } from '../domain/seasonalEvents';
import { DesignAction } from './design';
import { figma } from './figmaAssets';
import { colors, sans, serif } from './theme';

const flakes = [
  { left: '5%', top: -54, size: 3, drift: 12 },
  { left: '18%', top: 20, size: 4, drift: -14 },
  { left: '28%', top: -84, size: 3, drift: 10 },
  { left: '40%', top: -45, size: 2, drift: -8 },
  { left: '52%', top: -19, size: 3, drift: 13 },
  { left: '65%', top: -73, size: 4, drift: 16 },
  { left: '75%', top: 31, size: 2, drift: -14 },
  { left: '84%', top: -34, size: 3, drift: -12 },
  { left: '92%', top: 4, size: 4, drift: -15 },
];

function FallingSnow() {
  const [progress] = useState(() => new Animated.Value(0));

  useFocusEffect(
    useCallback(() => {
      let focused = true;
      let appActive =
        AppState.currentState !== 'background' &&
        AppState.currentState !== 'inactive';
      let reduceMotion = true;
      let preferenceChanged = false;
      let running = false;
      const animation = Animated.loop(
        Animated.timing(progress, {
          toValue: 1,
          duration: 7200,
          easing: Easing.linear,
          isInteraction: false,
          useNativeDriver: true,
        }),
      );

      const stop = () => {
        if (!running) return;
        animation.stop();
        progress.setValue(0);
        running = false;
      };
      const update = () => {
        if (!focused) return;
        if (reduceMotion || !appActive) {
          stop();
        } else if (!running) {
          running = true;
          animation.reset();
          animation.start();
        }
      };
      const preferences = AccessibilityInfo.addEventListener(
        'reduceMotionChanged',
        enabled => {
          preferenceChanged = true;
          reduceMotion = enabled;
          update();
        },
      );
      AccessibilityInfo.isReduceMotionEnabled()
        .then(enabled => {
          if (focused && !preferenceChanged) {
            reduceMotion = enabled;
            update();
          }
        })
        .catch(() => {});
      const appState = AppState.addEventListener('change', status => {
        appActive = status === 'active';
        update();
      });
      return () => {
        focused = false;
        preferences.remove();
        appState.remove();
        stop();
      };
    }, [progress]),
  );

  const opacity = progress.interpolate({
    inputRange: [0, 0.18, 0.82, 1],
    outputRange: [0, 0.65, 0.65, 0],
  });
  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 185],
  });
  return (
    <View
      testID="christmas-snow"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
    >
      {flakes.map(({ left, top, size, drift }) => (
        <Animated.View
          key={left}
          style={[
            styles.flake,
            {
              left,
              top,
              width: size,
              height: size,
              opacity,
              transform: [
                { translateY },
                {
                  translateX: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, drift],
                  }),
                },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

function Snowman() {
  return (
    <View
      testID="christmas-snowman"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.snowman}
    >
      <View style={styles.snowmanBody} />
      <View style={styles.snowmanHead} />
      <View style={[styles.snowmanEye, { left: 16 }]} />
      <View style={[styles.snowmanEye, { left: 24 }]} />
      <View style={styles.snowmanNose} />
      <View style={styles.snowmanHat} />
      <View style={styles.snowmanBrim} />
      <View style={styles.scarfTail} />
      <View style={styles.scarf} />
    </View>
  );
}

export function ChristmasBanner({ date, onExplore }) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed || !isChristmasSeason(date)) {
    return null;
  }
  return (
    <View style={styles.banner}>
      <Image
        source={figma.christmasCover}
        style={styles.image}
        resizeMode="cover"
        accessible={false}
      />
      <View pointerEvents="none" style={styles.tint} />
      <FallingSnow />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Explore Christmas fragrances"
        onPress={onExplore}
        style={styles.link}
      >
        <Snowman />
        <View style={styles.copy}>
          <Text style={styles.title}>Christmas at Essenza</Text>
          <Text style={styles.action}>Explore fragrances ›</Text>
        </View>
      </Pressable>
      <DesignAction
        name="christmasClose"
        label="Close Christmas banner"
        onPress={() => setDismissed(true)}
        style={styles.close}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    minHeight: 92,
    borderRadius: 11,
    backgroundColor: colors.green,
    overflow: 'hidden',
    elevation: 4,
    justifyContent: 'center',
  },
  image: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  tint: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(10,32,24,0.55)',
  },
  flake: { position: 'absolute', borderRadius: 3, backgroundColor: '#F9FCF8' },
  link: {
    minHeight: 92,
    paddingVertical: 14,
    paddingLeft: 16,
    paddingRight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  copy: { flex: 1, gap: 4 },
  title: {
    color: colors.white,
    fontFamily: serif,
    fontSize: 21,
  },
  action: {
    color: '#E3EFE7',
    fontFamily: sans,
    fontSize: 12,
  },
  close: {
    position: 'absolute',
    top: 0,
    right: 0,
    minWidth: 44,
    minHeight: 44,
  },
  snowman: { width: 42, height: 56 },
  snowmanBody: {
    position: 'absolute',
    left: 4,
    bottom: 0,
    width: 34,
    height: 30,
    borderRadius: 17,
    backgroundColor: '#E0EEE9',
  },
  snowmanHead: {
    position: 'absolute',
    left: 9,
    top: 10,
    width: 25,
    height: 25,
    borderRadius: 13,
    backgroundColor: '#F5FAF5',
  },
  snowmanEye: {
    position: 'absolute',
    top: 19,
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#263D33',
  },
  snowmanNose: {
    position: 'absolute',
    left: 20,
    top: 24,
    borderLeftWidth: 8,
    borderTopWidth: 2,
    borderBottomWidth: 2,
    borderLeftColor: '#DB8951',
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
  },
  snowmanHat: {
    position: 'absolute',
    left: 13,
    top: 0,
    width: 17,
    height: 12,
    borderRadius: 3,
    backgroundColor: '#1D342B',
  },
  snowmanBrim: {
    position: 'absolute',
    left: 9,
    top: 9,
    width: 25,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#1D342B',
  },
  scarf: {
    position: 'absolute',
    left: 10,
    top: 33,
    width: 23,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#AD3934',
  },
  scarfTail: {
    position: 'absolute',
    left: 28,
    top: 34,
    width: 6,
    height: 12,
    borderRadius: 2,
    backgroundColor: '#AD3934',
    transform: [{ rotate: '-17deg' }],
  },
});
