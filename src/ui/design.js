import React, { useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import Svg, { Circle, ClipPath, Defs, Path, SvgXml } from 'react-native-svg';
import { figma } from './figmaAssets';
import { useUnreadNotifications } from '../storage/useUnreadNotifications';
import { colors, s, sans, sansBold } from './theme';

export function DesignIcon({ name, style }) {
  return (
    <View
      style={[style, name === 'back' && styles.backIcon]}
      pointerEvents="none"
      importantForAccessibility="no"
    >
      <SvgXml xml={figma[name]} />
    </View>
  );
}

export function DesignAction({
  name,
  label,
  onPress,
  style,
  disabled,
  hitSlop,
  children,
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={hitSlop}
      accessibilityState={{ disabled: Boolean(disabled) }}
      onPress={onPress}
      style={[styles.action, style]}
    >
      <DesignIcon name={name} />
      {children}
    </Pressable>
  );
}

export function DesignScreen({
  children,
  header,
  paper,
  contentStyle,
  scrollRef,
  style,
  background,
  onScroll,
  list,
  automaticallyAdjustKeyboardInsets,
  keyboardBottomInset = 0,
  onContentSizeChange,
}) {
  const { bottom } = useSafeAreaInsets();
  const contentContainerStyle = [
    styles.content,
    contentStyle,
    { paddingBottom: bottom + 16 + keyboardBottomInset },
  ];
  return (
    <SafeAreaView
      style={[styles.screen, paper && styles.paper, style]}
      edges={['top', 'left', 'right']}
    >
      {background}
      {header}
      {list ? (
        <FlatList
          windowSize={5}
          maxToRenderPerBatch={10}
          removeClippedSubviews={Platform.OS === 'android'}
          onScroll={onScroll}
          scrollEventThrottle={onScroll ? 100 : undefined}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={contentContainerStyle}
          ListHeaderComponent={children}
          {...list}
        />
      ) : (
        <ScrollView
          ref={scrollRef}
          automaticallyAdjustKeyboardInsets={automaticallyAdjustKeyboardInsets}
          onContentSizeChange={onContentSizeChange}
          onScroll={onScroll}
          scrollEventThrottle={onScroll ? 100 : undefined}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={contentContainerStyle}
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

export function BrandBar({ navigation }) {
  const unread = useUnreadNotifications(navigation);
  return (
    <View style={styles.bar}>
      <View style={styles.brand}>
        <DesignIcon name="brand" />
        <Text style={styles.brandName}>Essenza</Text>
      </View>
      <View style={styles.actions}>
        <DesignAction
          name="history"
          label="History"
          onPress={() => navigation.navigate('History')}
        />
        <View>
          <DesignAction
            name="bell"
            label={
              unread
                ? 'Notifications, ' + (unread >= 100 ? '99+' : unread) + ' new'
                : 'Notifications'
            }
            onPress={() => navigation.navigate('Notifications')}
          />
          {unread ? (
            <View style={styles.badge} pointerEvents="none">
              <Text style={styles.badgeText}>
                {unread >= 100 ? '99+' : unread}
              </Text>
            </View>
          ) : null}
        </View>
        <DesignAction
          name="settings"
          label="Settings"
          onPress={() => navigation.navigate('Settings')}
        />
      </View>
    </View>
  );
}

export function PageHeader({
  title,
  onBack,
  children,
  bordered = true,
  style,
}) {
  return (
    <View style={[styles.bar, bordered && styles.divider, style]}>
      <View style={styles.heading}>
        {onBack ? (
          <DesignAction
            name="back"
            label="Back"
            onPress={onBack}
            style={styles.back}
            hitSlop={styles.backHitSlop}
          />
        ) : null}
        <Text style={[s.h2, styles.title]} numberOfLines={1}>
          {title}
        </Text>
      </View>
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

export function SearchField({
  value,
  onChangeText,
  onFocus,
  onBlur,
  onSubmitEditing,
  placeholder,
  compact = false,
  style,
}) {
  const input = useRef(null);
  return (
    <Pressable
      accessible={false}
      onPress={() => input.current?.focus()}
      hitSlop={compact ? styles.searchHitSlop : undefined}
      style={[styles.search, compact && styles.searchCompact, style]}
    >
      <DesignIcon
        name={compact ? 'journalSearch' : 'search'}
        style={!compact && styles.searchIcon}
      />
      <TextInput
        ref={input}
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        onBlur={onBlur}
        onSubmitEditing={onSubmitEditing}
        autoCorrect={false}
        returnKeyType="search"
        style={[styles.searchInput, compact && styles.compactInput]}
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={8}
          onPress={() => onChangeText('')}
        >
          <Text style={styles.close}>×</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

export function Segmented({ options, value, onChange, stacked, style }) {
  return (
    <View style={[styles.segments, stacked && styles.stackedSegments, style]}>
      {options.map(option => (
        <Pressable
          key={option.value}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === option.value }}
          onPress={() => onChange(option.value)}
          style={[
            styles.segment,
            stacked && styles.stackedSegment,
            value === option.value &&
              (stacked ? styles.stackedActive : styles.segmentActive),
          ]}
        >
          {option.icon ? (
            <DesignIcon
              name={option.icon}
              style={value !== option.value && styles.segmentInactiveIcon}
            />
          ) : null}
          <Text
            style={[
              styles.segmentText,
              stacked && styles.stackedText,
              value === option.value && styles.segmentTextActive,
            ]}
          >
            {option.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Avatar({ photoUri, size = 52, style }) {
  const [failedUri, setFailedUri] = useState(null);
  const frame = { width: size, height: size, borderRadius: size / 2 };
  if (photoUri && photoUri !== failedUri) {
    return (
      <Image
        source={{ uri: photoUri }}
        resizeMode="cover"
        onError={() => setFailedUri(photoUri)}
        style={[frame, style]}
      />
    );
  }
  return (
    <View style={[frame, style]}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100">
        <Defs>
          <ClipPath id="avatarCircle">
            <Circle cx="50" cy="50" r="50" />
          </ClipPath>
        </Defs>
        <Circle cx="50" cy="50" r="50" fill="#E9E9E9" />
        <Circle cx="50" cy="37" r="18" fill="#989E9E" />
        <Path
          d="M10 82 Q50 42 90 82 L100 100 L0 100 Z"
          fill="#989E9E"
          clipPath="url(#avatarCircle)"
        />
      </Svg>
    </View>
  );
}

export const designStyles = StyleSheet.create({
  stack: { gap: 12 },
  inset: { paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: colors.green },
  caption: { fontFamily: sans, fontSize: 12, color: colors.muted },
  text: { fontFamily: sans, fontSize: 14, color: colors.green },
  strong: { fontFamily: sansBold, fontSize: 16, color: colors.green },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  paper: { backgroundColor: colors.white },
  content: { paddingHorizontal: 16, gap: 16, flexGrow: 1 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 64,
    paddingHorizontal: 16,
  },
  divider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.muted,
  },
  brand: { flexDirection: 'row', alignItems: 'center' },
  brandName: { fontFamily: sans, color: colors.green, fontSize: 20 },
  heading: { flex: 1, flexDirection: 'row', alignItems: 'center', marginRight: 8 },
  title: { flexShrink: 1, color: colors.green, fontSize: 24, lineHeight: 32 },
  back: { minWidth: 29, alignItems: 'flex-start' },
  backIcon: { transform: [{ rotate: '180deg' }] },
  backHitSlop: { left: 8, right: 8 },
  actions: { flexDirection: 'row', alignItems: 'center' },
  badge: {
    position: 'absolute',
    top: 6,
    right: 4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: colors.canvas,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: sansBold, fontSize: 10, lineHeight: 12, color: colors.white },
  action: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    minHeight: 40,
    borderRadius: 24,
    backgroundColor: '#E5E5E5',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchCompact: {
    minHeight: 24,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: colors.white,
    borderColor: '#B5B5B5',
    paddingHorizontal: 8,
    gap: 6,
  },
  searchHitSlop: { top: 10, bottom: 10 },
  searchIcon: { opacity: 0.78 },
  searchInput: {
    flex: 1,
    fontFamily: sansBold,
    fontSize: 13,
    paddingVertical: 0,
    color: colors.green,
    minHeight: 38,
  },
  compactInput: { minHeight: 22, fontFamily: sans, fontSize: 12 },
  close: { fontSize: 22, color: colors.green, paddingHorizontal: 4 },
  segments: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.muted,
  },
  segment: {
    flex: 1,
    minHeight: 47,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  segmentActive: { borderBottomColor: colors.green },
  segmentInactiveIcon: { opacity: 0.48 },
  stackedSegments: { borderBottomWidth: 0, gap: 2 },
  stackedSegment: {
    minHeight: 62,
    gap: 3,
    borderBottomWidth: 2,
    paddingBottom: 8,
  },
  stackedActive: { borderBottomColor: '#8BA097' },
  stackedText: { fontFamily: sans, fontSize: 12, color: '#8BA097' },
  segmentText: { fontFamily: sansBold, fontSize: 15, color: colors.muted },
  segmentTextActive: { color: colors.green },
});
