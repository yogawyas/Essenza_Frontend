import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useApp } from '../storage/AppProvider';
import { openShelf, useAppNavigation } from '../navigation/types';
import { OCCASIONS, OCCASION_LABELS } from '../domain/models';
import { fragranceById } from '../domain/catalog';
import { recommend } from '../domain/recommendations';
import { todayLog, weeklyRecap } from '../domain/today';
import {
  Bottle,
  Button,
  Chip,
  Empty,
  FragranceRow,
  Header,
  Icon,
  Screen,
  Section,
} from '../ui/components';
import { useNow } from '../ui/useNow';
import { formatCount } from '../ui/formatText';
import { colors, s } from '../ui/theme';
export function TodayScreen() {
  const { state } = useApp();
  const nav = useAppNavigation();
  const [occasion, setOccasion] = useState('Kuliah');
  const [mood, setMood] = useState(null);
  const [choosing, setChoosing] = useState(false);
  const now = useNow();
  const owned = state.shelf.filter(item => item.status === 'have');
  const picks = recommend(state, 'owned', occasion, mood, now);
  const current = todayLog(state, now);
  const scroll = useRef(null);
  const previousLog = useRef(current?.id);
  useEffect(() => {
    if (previousLog.current !== current?.id) {
      previousLog.current = current?.id;
      const frame = requestAnimationFrame(() =>
        scroll.current?.scrollTo({
          y: 0,
          animated: false,
        }),
      );
      return () => cancelAnimationFrame(frame);
    }
  }, [current?.id]);
  const currentFragrance = current && fragranceById(current.fragranceId);
  const hero = picks[0];
  const recap = weeklyRecap(state, now);
  const top = recap.top && fragranceById(recap.top);
  const discovery = recommend(state, 'discovery', occasion, mood, now).slice(
    0,
    2,
  );
  return (
    <Screen scrollRef={scroll}>
      <Header
        title="ESSENZA"
        name={state.profile.name}
        onProfile={() => nav.navigate('Profile')}
      />
      <View
        style={{
          gap: 8,
        }}
      >
        <Text style={s.label}>
          {now
            .toLocaleDateString('en-GB', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })
            .toUpperCase()}
        </Text>
        <Text style={s.h1}>
          {current
            ? 'Your day,' + '\n' + 'beautifully scented.'
            : 'What are you wearing today?'}
        </Text>
        <Text style={s.body}>
          {current
            ? 'You logged your scent. How was it?'
            : 'Hi, ' +
              state.profile.name +
              '. Start with a perfume you already own.'}
        </Text>
      </View>
      {current && currentFragrance && (
        <View style={styles.hero} accessibilityLiveRegion="polite">
          <View style={s.row}>
            <Icon name="check" color={colors.gold} />
            <Text style={styles.eyebrow}>NOW WEARING</Text>
          </View>
          <View style={s.row}>
            <View style={s.flex}>
              <Text style={styles.heroTitle}>{currentFragrance.name}</Text>
              <Text style={styles.copy}>
                {OCCASION_LABELS[current.occasion]} · Private note
              </Text>
            </View>
            <Bottle fragrance={currentFragrance} size={86} />
          </View>
          <Text style={styles.copy}>
            {current.note ||
              'Add a note about how it wore.'}
          </Text>
          <Button
            label={current.note ? 'Edit Note' : 'Add Note'}
            icon="edit"
            variant="secondary"
            onPress={() =>
              nav.navigate('Wear', {
                fragranceId: current.fragranceId,
                logId: current.id,
              })
            }
          />
          <Button
            label={choosing ? 'Hide Other Picks' : 'Choose Another Scent'}
            variant="secondary"
            onPress={() => setChoosing(!choosing)}
          />
        </View>
      )}
      {(!current || choosing) && (
        <>
          <View style={s.wrap}>
            {OCCASIONS.map(item => (
              <Chip
                key={item}
                label={OCCASION_LABELS[item]}
                selected={occasion === item}
                onPress={() => setOccasion(item)}
              />
            ))}
          </View>
          <View style={s.wrap}>
            {['fresh', 'woody', 'sweet'].map(item => (
              <Chip
                key={item}
                label={'Mood ' + item}
                selected={mood === item}
                onPress={() => setMood(mood === item ? null : item)}
              />
            ))}
          </View>
          {hero ? (
            <View style={styles.hero}>
              <Text style={styles.eyebrow}>PICK FROM YOUR COLLECTION</Text>
              <View style={s.row}>
                <View style={s.flex}>
                  <Text style={styles.heroTitle}>{hero.fragrance.name}</Text>
                  <Text style={styles.copy}>{hero.fragrance.brand}</Text>
                </View>
                <Bottle fragrance={hero.fragrance} size={85} />
              </View>
              <Text style={styles.copy}>
                {hero.reasons.slice(0, 2).join(' ')}
              </Text>
              <Button
                label="Wear Today"
                icon="drop"
                variant="secondary"
                onPress={() => {
                  setChoosing(false);
                  nav.navigate('Wear', {
                    fragranceId: hero.fragrance.id,
                    occasion,
                    quick: true,
                  });
                }}
              />
              <Button
                label="View Perfume"
                variant="secondary"
                onPress={() =>
                  nav.navigate('Fragrance', {
                    id: hero.fragrance.id,
                  })
                }
              />
            </View>
          ) : (
            <Empty
              title={
                owned.length
                  ? 'No matching perfumes'
                  : 'Add your first perfume'
              }
              body={
                owned.length
                  ? 'Your scent preferences filter out all the perfumes you own. You can review them in your profile.'
                  : 'Add a perfume you own to see daily recommendations here.'
              }
              action={
                owned.length ? 'Edit Preferences' : 'Add a Perfume'
              }
              onAction={() =>
                owned.length
                  ? nav.navigate('Profile')
                  : nav.navigate('Home', {
                      screen: 'Discover',
                    })
              }
            />
          )}
          {picks.length > 1 && (
            <View>
              <Text style={s.h3}>More Picks</Text>
              {picks.slice(1, 3).map(item => (
                <FragranceRow
                  key={item.fragrance.id}
                  fragrance={item.fragrance}
                  onPress={() =>
                    nav.navigate('Fragrance', {
                      id: item.fragrance.id,
                    })
                  }
                />
              ))}
            </View>
          )}
        </>
      )}
      <Button
        label={'View My Shelf · ' + formatCount(owned.length, 'perfume')}
        icon="shelf"
        variant="secondary"
        onPress={() =>
          openShelf(nav, {
            section: 'perfumes',
            status: 'have',
          })
        }
      />
      <View style={s.card}>
        <Text style={s.label}>YOUR WEEK IN SCENTS · PAST 7 DAYS</Text>
        {recap.ready && top ? (
          <>
            <Text style={s.h2}>
              {formatCount(recap.unique, 'scent')} across{'\n'}
              {formatCount(recap.days, 'day')}.
            </Text>
            <Text style={s.body}>
              You wore {top.name} most often. You logged {formatCount(recap.total, 'wear')} this week.
            </Text>
          </>
        ) : (
          <>
            <Text style={s.h2}>Build your weekly recap.</Text>
            <Text style={s.body}>
              You logged perfume on {formatCount(recap.days, 'day')}. Log a wear on 3 different days in a week to see your recap.
            </Text>
          </>
        )}
        <Button
          label="Open Journal"
          icon="drop"
          variant="ghost"
          onPress={() => nav.navigate('Journal')}
        />
      </View>
      <View style={s.card}>
        <View style={s.row}>
          <Icon name="studio" />
          <Text style={s.label}>A LITTLE EXPERIMENT</Text>
        </View>
        <Text style={s.h2}>What if you layered two scents?</Text>
        <Text style={s.body}>
          Try layering perfumes you already own in Studio.
        </Text>
        <Button
          label="Explore Studio"
          icon="arrow"
          onPress={() =>
            nav.navigate('Home', {
              screen: 'Studio',
            })
          }
        />
      </View>
      <View
        style={{
          gap: 12,
        }}
      >
        <Section
          title="A new direction"
          action="Discover"
          onAction={() =>
            nav.navigate('Home', {
              screen: 'Discover',
            })
          }
        />
        {discovery.map(item => (
          <FragranceRow
            key={item.fragrance.id}
            fragrance={item.fragrance}
            onPress={() =>
              nav.navigate('Fragrance', {
                id: item.fragrance.id,
              })
            }
          />
        ))}
        {!discovery.length && (
          <Text style={s.body}>No new catalog picks.</Text>
        )}
      </View>
      <Text style={s.small}>
        Recommendations are based on your collection and journal.
      </Text>
    </Screen>
  );
}
const styles = StyleSheet.create({
  hero: {
    backgroundColor: colors.green,
    borderRadius: 24,
    padding: 22,
    gap: 16,
  },
  eyebrow: {
    color: colors.lightGold,
    fontSize: 10,
    letterSpacing: 1.4,
    fontWeight: '700',
  },
  heroTitle: {
    fontFamily: 'serif',
    fontSize: 28,
    lineHeight: 35,
    color: colors.ivory,
  },
  copy: {
    color: colors.sage,
    fontSize: 13,
    lineHeight: 21,
  },
});
