import React from 'react';
import { StyleSheet, View } from 'react-native';
import { isChristmasSeason } from '../domain/seasonalEvents';
import { Avatar } from './design';
import { useNow } from './useNow';

const avatarSize = 84;
const hatWidth = 50;

export function SeasonalProfileAvatar({ photoUri }) {
  const date = useNow();
  const avatar = <Avatar photoUri={photoUri} size={avatarSize} />;
  if (!isChristmasSeason(date)) return avatar;

  return (
    <View style={styles.avatarWithHat}>
      {avatar}
      <View
        testID="santa-hat"
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.hat}
      >
        <View style={styles.crown} />
        <View style={styles.brim} />
        <View style={styles.pom} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  avatarWithHat: { paddingTop: 23 },
  hat: {
    position: 'absolute',
    top: 0,
    left: (avatarSize - hatWidth) / 2,
    width: hatWidth,
    height: 32,
    transform: [{ rotate: '-7deg' }],
  },
  crown: {
    position: 'absolute',
    left: 4,
    bottom: 6,
    borderLeftWidth: 28,
    borderRightWidth: 14,
    borderBottomWidth: 23,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#AE302C',
  },
  brim: {
    position: 'absolute',
    bottom: 2,
    left: 1,
    width: 48,
    height: 9,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8DCD0',
    backgroundColor: '#FFFAF3',
  },
  pom: {
    position: 'absolute',
    top: 0,
    left: 28,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8DCD0',
    backgroundColor: '#FFFAF3',
  },
});
