import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { colors, sans, sansBold, serif } from './theme';

const skies = {
  warm: {
    gradient: ['#FFF7E5', '#FAD19A', '#EFB486'],
    text: '#312B22',
    cloud: '#FFF6E5',
    disc: '#FFF0B0',
    horizon: '#B96D5526',
  },
  clear: {
    gradient: ['#EFF8F1', '#CFE6EB', '#A8CADF'],
    text: '#1C3541',
    cloud: '#F4FAFC',
    disc: '#FFECB6',
    horizon: '#517B9F20',
  },
  cloud: {
    gradient: ['#F2F5EC', '#D7E3E6', '#ADBFCC'],
    text: '#25383E',
    cloud: '#F8FCFE',
    disc: '#F5E6B7',
    horizon: '#526F8624',
  },
  rain: {
    gradient: ['#EEF1EF', '#CADBE4', '#94AFCA'],
    text: '#223641',
    cloud: '#E8F1F6',
    disc: '#E4EDF3',
    horizon: '#48698828',
  },
  snow: {
    gradient: ['#F4FAFE', '#DEEAF6', '#B0CBE5'],
    text: '#253746',
    cloud: '#F8FCFF',
    disc: '#EFF8FE',
    horizon: '#547EA326',
  },
  night: {
    gradient: ['#172D36', '#263F56', '#47647A'],
    text: '#F5F5ED',
    cloud: '#ADC4D2',
    disc: '#F4E8C9',
    horizon: '#0F22364D',
  },
};

function getCondition(code) {
  if ([95, 96, 97, 99].includes(code)) return { kind: 'storm', label: 'Thunderstorms' };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { kind: 'snow', label: 'Snow' };
  if ([51, 53, 55, 56, 57].includes(code)) return { kind: 'rain', label: 'Drizzle' };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { kind: 'rain', label: 'Rain' };
  if (code === 45 || code === 48) return { kind: 'fog', label: 'Fog' };
  if (code === 3) return { kind: 'cloud', label: 'Overcast' };
  if (code === 2) return { kind: 'partlyCloudy', label: 'Partly cloudy' };
  if (code === 0 || code === 1) return { kind: 'clear', label: 'Clear skies' };
  return { kind: 'cloud', label: 'Current weather' };
}

const start = { x: 0, y: 0.1 };
const end = { x: 1, y: 1 };

export function WeatherSkyCard({ city, weather, children }) {
  const { kind, label } = getCondition(weather.code);
  const night = weather.isDay === false;
  const palette = night || kind === 'storm'
    ? skies.night
    : kind === 'clear' && weather.temperature >= 26
      ? skies.warm
      : skies[kind] ?? skies.cloud;
  const { text } = palette;

  return (
    <LinearGradient colors={palette.gradient} start={start} end={end} style={styles.card}>
      <View style={styles.sky}>
        <SkyArt kind={kind} night={night} palette={palette} />
        <View style={styles.readout}>
          <Text style={[styles.city, { color: text }]} numberOfLines={2}>{city}</Text>
          <Text style={[styles.temperature, { color: text }]}>
            {Math.round(weather.temperature)}<Text style={styles.unit}>°C</Text>
          </Text>
          <Text style={[styles.condition, { color: text }]}>{label}</Text>
          <Text style={[styles.humidity, { color: text }]}>{Math.round(weather.humidity)}% humidity</Text>
        </View>
      </View>
      {children?.({ text, muted: text + 'D9', divider: text + '2E' })}
    </LinearGradient>
  );
}

const stars = [[88, 28, 3], [135, 45, 4], [51, 57, 3], [132, 88, 3], [45, 95, 4]];
const drops = [[65, 103], [86, 111], [109, 101], [130, 111], [79, 133], [117, 134]];

function SkyArt({ kind, night, palette }) {
  const sunVisible = kind === 'clear' || kind === 'partlyCloudy';
  const precipitation = kind === 'rain' || kind === 'storm' || kind === 'snow';
  const snow = kind === 'snow';

  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.art}>
      <View style={[styles.orbit, { borderColor: palette.cloud + '70' }]} />
      {night && stars.map(([x, y, size]) => (
        <View key={x} style={[styles.star, { left: x, top: y, width: size, height: size, backgroundColor: palette.disc }]} />
      ))}
      {sunVisible && (
        <View style={[styles.halo, { backgroundColor: palette.disc + '30' }]}>
          <View style={[styles.disc, { backgroundColor: palette.disc }]}>
            {night && <View style={[styles.moonShadow, { backgroundColor: palette.gradient[1] }]} />}
          </View>
        </View>
      )}
      {kind !== 'clear' && (
        <View style={styles.cloud}>
          <View style={[styles.cloudBack, { backgroundColor: palette.cloud }]} />
          <View style={[styles.cloudPuff, { backgroundColor: palette.cloud }]} />
          <View style={[styles.cloudBase, { backgroundColor: palette.cloud }]} />
        </View>
      )}
      {kind === 'fog' && (
        <View style={styles.fog}>
          <View style={[styles.fogLong, { backgroundColor: palette.cloud }]} />
          <View style={[styles.fogShort, { backgroundColor: palette.cloud }]} />
        </View>
      )}
      {precipitation && drops.map(([x, y], index) => (
        <View
          key={x}
          style={[
            snow ? styles.flake : styles.drop,
            {
              left: x,
              top: y,
              backgroundColor: night || kind === 'storm' || snow ? palette.cloud : '#567A9F',
              opacity: index % 2 === 0 ? 0.85 : 0.55,
            },
          ]}
        />
      ))}
      {kind === 'storm' && <Text style={styles.lightning}>ϟ</Text>}
      <View style={[styles.hillBack, { backgroundColor: palette.horizon }]} />
      <View style={[styles.hillFront, { backgroundColor: palette.horizon }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 20, overflow: 'hidden' },
  sky: { minHeight: 174, padding: 18, overflow: 'hidden' },
  readout: { width: '62%', alignSelf: 'flex-start', gap: 2 },
  city: { fontFamily: sansBold, fontSize: 15, lineHeight: 20 },
  temperature: { fontFamily: serif, fontSize: 56, lineHeight: 63, letterSpacing: -2 },
  unit: { fontFamily: sansBold, fontSize: 22, letterSpacing: 0 },
  condition: { fontFamily: sansBold, fontSize: 14, lineHeight: 19 },
  humidity: { fontFamily: sans, fontSize: 12, lineHeight: 17, opacity: 0.9 },
  art: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 155 },
  orbit: { position: 'absolute', width: 154, height: 154, top: -1, right: -25, borderRadius: 80, borderWidth: 1 },
  star: { position: 'absolute', borderRadius: 8 },
  halo: { position: 'absolute', width: 90, height: 90, right: 20, top: 28, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
  disc: { width: 62, height: 62, borderRadius: 32, overflow: 'hidden' },
  moonShadow: { position: 'absolute', width: 55, height: 55, borderRadius: 30, top: -8, right: -13 },
  cloud: { position: 'absolute', width: 116, height: 57, right: 12, top: 50 },
  cloudBack: { position: 'absolute', width: 39, height: 39, borderRadius: 20, right: 15, top: 12, opacity: 0.72 },
  cloudPuff: { position: 'absolute', width: 54, height: 54, borderRadius: 28, left: 19, top: 0 },
  cloudBase: { position: 'absolute', width: 102, height: 30, left: 4, bottom: 3, borderRadius: 17 },
  fog: { position: 'absolute', right: 22, top: 111, gap: 6, alignItems: 'flex-end' },
  fogLong: { width: 100, height: 4, borderRadius: 3, opacity: 0.9 },
  fogShort: { width: 68, height: 4, borderRadius: 3, opacity: 0.65 },
  drop: { position: 'absolute', width: 2, height: 13, borderRadius: 2, transform: [{ rotate: '20deg' }] },
  flake: { position: 'absolute', width: 5, height: 5, borderRadius: 3 },
  lightning: { position: 'absolute', top: 93, right: 42, color: colors.lightGold, fontSize: 34, lineHeight: 40 },
  hillBack: { position: 'absolute', width: 183, height: 84, right: -40, bottom: -49, borderRadius: 48, transform: [{ rotate: '-18deg' }] },
  hillFront: { position: 'absolute', width: 160, height: 70, right: 23, bottom: -49, borderRadius: 40, transform: [{ rotate: '11deg' }] },
});

