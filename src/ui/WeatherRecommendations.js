import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSemanticScores } from '../../machinelearning_Huggingface/useSemanticScores';
import { weatherPicks, weatherProfile } from '../domain/contextRecommendations';
import { getCurrentWeather, searchWeatherCities, validCity } from '../storage/weatherService';
import { Button, FragranceRow } from './components';
import { designStyles, SearchField } from './design';
import { Sheet } from './Sheet';
import { WeatherSkyCard } from './WeatherSkyCard';
import { colors, s, serif } from './theme';

const CITY_KEY = '@essenza/weather-city';
const refreshInterval = 30 * 60 * 1000;
const sourceUrl = 'https://open-meteo.com/';

export function WeatherRecommendations({ state, now, onOpenPerfume }) {
  const [city, setCity] = useState(null);
  const [ready, setReady] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const refreshBucket = Math.floor(now.getTime() / refreshInterval);
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(CITY_KEY).then(raw => {
      const saved = JSON.parse(raw ?? 'null');
      if (active && validCity(saved)) setCity(saved);
    }).catch(() => {}).finally(() => {
      if (active) setReady(true);
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!city) return;
    const controller = new AbortController();
    getCurrentWeather(city, controller.signal).then(weather => {
      if (!controller.signal.aborted) setResult({ city, weather });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ city, error: true });
    });
    return () => controller.abort();
  }, [attempt, city, refreshBucket]);

  const cityLabel = city ? [city.name, city.country].filter(Boolean).join(', ') : '';
  const current = result?.city === city ? result : null;
  const weather = current?.weather;
  const profile = weather ? weatherProfile(weather) : null;
  const scores = useSemanticScores(profile ? profile.reason : '');
  const picks = useMemo(
    () => profile ? weatherPicks(state, profile, scores) : [],
    [profile, scores, state],
  );
  const selectCity = selected => {
    setCity(selected);
    setSelecting(false);
    AsyncStorage.setItem(CITY_KEY, JSON.stringify(selected)).catch(() => {});
  };

  return (
    <View style={styles.panel}>
      <View style={s.between}>
        <Text style={styles.heading}>Weather Picks</Text>
        {ready && (
          <Pressable accessibilityRole="button" onPress={() => setSelecting(true)} hitSlop={8}>
            <Text style={designStyles.caption}>{city ? 'Change city' : 'Choose a city'}</Text>
          </Pressable>
        )}
      </View>
      {ready && !city && <Text style={designStyles.caption}>Choose a city to find perfumes for its weather.</Text>}
      {city && !current && <Text style={designStyles.caption}>Loading weather for {cityLabel}…</Text>}
      {current?.error && (
        <Pressable accessibilityRole="button" onPress={() => {
          setResult(null);
          setAttempt(value => value + 1);
        }}>
          <Text style={designStyles.caption}>Could not load weather. Try again.</Text>
        </Pressable>
      )}
      {weather && (
        <WeatherSkyCard city={cityLabel} weather={weather}>
          {({ text, muted, divider }) => (
            <View style={[styles.weatherBody, { borderTopColor: divider }]}>
              <Text style={[styles.pickReason, { color: text }]}>{profile.reason}</Text>
              {picks.map(({ fragrance, fromShelf }) => (
                <FragranceRow
                  key={fragrance.id}
                  fragrance={fragrance}
                  subtitle={fromShelf ? 'In My Shelf' : undefined}
                  onPress={() => onOpenPerfume(fragrance.id)}
                  style={[styles.perfumeRow, { borderBottomColor: divider }]}
                  thumbnailStyle={styles.perfumeThumbnail}
                  textColor={text}
                  secondaryTextColor={muted}
                />
              ))}
              {picks.length === 0 && (
                <Text style={[designStyles.caption, { color: muted }]}>
                  No perfumes match your preferences for this weather.
                </Text>
              )}
              <Text
                accessibilityRole="link"
                onPress={() => Linking.openURL(sourceUrl).catch(() => {})}
                style={[styles.weatherSource, { color: muted }]}
              >
                Weather data by Open-Meteo
              </Text>
            </View>
          )}
        </WeatherSkyCard>
      )}
      {selecting && <CityPicker onClose={() => setSelecting(false)} onSelect={selectCity} />}
    </View>
  );
}

function CityPicker({ onClose, onSelect }) {
  const [query, setQuery] = useState('');
  const [cities, setCities] = useState([]);
  const [status, setStatus] = useState('idle');
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);

  const findCities = async () => {
    const term = query.trim();
    if (term.length < 2 || status === 'loading') return;
    Keyboard.dismiss();
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setStatus('loading');
    try {
      const found = await searchWeatherCities(term, controller.signal);
      if (!controller.signal.aborted) {
        setCities(found);
        setStatus(found.length ? 'idle' : 'empty');
      }
    } catch {
      if (!controller.signal.aborted) setStatus('error');
    }
  };

  return (
    <Sheet title="Choose a city" onClose={onClose} keyboardAware>
      <SearchField
        value={query}
        placeholder="City name"
        onSubmitEditing={findCities}
        onChangeText={value => {
          request.current?.abort();
          setStatus('idle');
          setCities([]);
          setQuery(value);
        }}
      />
      <Button label="Search Cities" onPress={findCities} disabled={query.trim().length < 2} loading={status === 'loading'} />
      {status === 'error' && <Text style={designStyles.caption}>Could not search cities. Try again.</Text>}
      {status === 'empty' && <Text style={designStyles.caption}>No matching cities.</Text>}
      {cities.map(city => (
        <Pressable key={city.id || city.latitude + ',' + city.longitude} accessibilityRole="button" onPress={() => onSelect(city)} style={styles.city}>
          <Text style={designStyles.strong}>{city.name}</Text>
          <Text style={designStyles.caption}>{[city.admin1, city.country].filter(Boolean).join(', ')}</Text>
        </Pressable>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 8, marginBottom: 5 },
  heading: { fontFamily: serif, fontSize: 22, color: colors.green },
  city: { minHeight: 48, justifyContent: 'center' },
  weatherBody: {
    marginHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pickReason: { ...s.body, marginBottom: 4 },
  perfumeRow: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  perfumeThumbnail: { backgroundColor: 'transparent' },
  weatherSource: { ...designStyles.caption, marginTop: 10 },
});

