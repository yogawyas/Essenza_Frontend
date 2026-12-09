import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useRoute } from '@react-navigation/native';
import LinearGradient from 'react-native-linear-gradient';
import { fragranceById } from '../domain/catalog';
import { OCCASION_LABELS } from '../domain/models';
import { useAppNavigation } from '../navigation/types';
import { useApp } from '../storage/AppProvider';
import { AddToCollection } from '../ui/AddToCollection';
import { Bottle, Button, Empty } from '../ui/components';
import { DesignAction, DesignScreen, PageHeader } from '../ui/design';
import { FragranceNotes } from '../ui/FragranceNotes';
import { PerfumeReviews } from '../ui/PerfumeReviews';
import { FragranceTags } from '../ui/FragranceTags';
import { colors, s } from '../ui/theme';

export function PerfumeScreen() {
  const { params } = useRoute();
  const { width } = useWindowDimensions();
  const bottleSize = Math.min(210, (width - 32) * 0.72);
  const { state, dispatch } = useApp();
  const nav = useAppNavigation();
  const [adding, setAdding] = useState(false);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const scrollRef = useRef(null);
  const scrollOffset = useRef(0);
  const keyboardTop = useRef(null);
  const focusedReviewInput = useRef(null);
  const scrollToReview = () => {
    focusedReviewInput.current?.measureInWindow((x, y, inputWidth, height) => {
      if (keyboardTop.current == null || !focusedReviewInput.current) return;
      const hidden = y + height + 24 - keyboardTop.current;
      if (hidden > 0) {
        scrollRef.current?.scrollTo({ y: scrollOffset.current + hidden, animated: true });
      }
    });
  };
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', event => {
      keyboardTop.current = event.endCoordinates.screenY;
      if (Platform.OS === 'android') setKeyboardInset(event.endCoordinates.height);
      requestAnimationFrame(scrollToReview);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      keyboardTop.current = null;
      setKeyboardInset(0);
    });
    return () => { show.remove(); hide.remove(); };
  }, []);
  const fragrance = fragranceById(params?.id);
  const saved = fragrance && state.favorites.includes(fragrance.id);
  const added = state.lists.some(list =>
    list.items.some(item => item.fragranceId === fragrance?.id),
  );
  return (
    <DesignScreen
      paper
      scrollRef={scrollRef}
      automaticallyAdjustKeyboardInsets
      keyboardBottomInset={keyboardInset}
      onScroll={event => { scrollOffset.current = event.nativeEvent.contentOffset.y; }}
      onContentSizeChange={() => {
        if (keyboardTop.current != null) requestAnimationFrame(scrollToReview);
      }}
      header={<PageHeader title="Perfume" onBack={nav.goBack} />}
    >
      {fragrance ? (
        <>
          <LinearGradient
            colors={[fragrance.color, colors.ivory]}
            style={styles.hero}
          >
            <View style={styles.photo}>
              <Bottle fragrance={fragrance} size={bottleSize} />
            </View>
          </LinearGradient>
          <View style={s.between}>
            <View style={s.flex}>
              <Text style={styles.brand}>{fragrance.brand}</Text>
              <Text style={s.h1}>{fragrance.name}</Text>
              {fragrance.concentration ? (
                <Text style={s.small}>{fragrance.concentration}</Text>
              ) : null}
            </View>
            <DesignAction
              name={saved ? 'bookmarkFill' : 'bookmark'}
              label={saved ? 'Unsave perfume' : 'Save perfume'}
              onPress={() =>
                dispatch({ type: 'favorite', fragranceId: fragrance.id })
              }
            />
          </View>
          {fragrance.description ? (
            <Text style={s.body}>{fragrance.description}</Text>
          ) : null}
          <FragranceTags accords={fragrance.accords} />
          <Button
            label={added ? 'Already Added to My Shelf' : 'Add to My Shelf'}
            icon={added ? 'check' : 'plus'}
            onPress={() => setAdding(true)}
          />
          <FragranceNotes notes={fragrance.notes} />
          {fragrance.occasions.length ? (
            <View>
              <Text style={s.h2}>When to Wear</Text>
              <Text style={s.body}>
                {fragrance.occasions
                  .map(item => OCCASION_LABELS[item])
                  .join(' · ')}
              </Text>
            </View>
          ) : null}
          <Button
            label="Log wear"
            icon="drop"
            variant="secondary"
            onPress={() => nav.navigate('Wear', { fragranceId: fragrance.id })}
          />
          <Button
            label="See in Journal"
            variant="secondary"
            onPress={() => nav.navigate('JournalDetail', { id: fragrance.id })}
          />
          <PerfumeReviews
            key={fragrance.id}
            fragranceId={fragrance.id}
            onInputFocus={input => {
              focusedReviewInput.current = input;
              if (Keyboard.isVisible()) scrollToReview();
            }}
            onInputBlur={() => { focusedReviewInput.current = null; }}
          />
          {adding ? (
            <AddToCollection
              fragrance={fragrance}
              onClose={() => setAdding(false)}
              onCreate={() => {
                setAdding(false);
                nav.navigate('EditList', { fragranceId: fragrance.id });
              }}
            />
          ) : null}
        </>
      ) : (
        <Empty
          title="Fragrance unavailable"
          body="Go back to choose another fragrance."
        />
      )}
    </DesignScreen>
  );
}

const styles = StyleSheet.create({
  hero: {
    marginHorizontal: -16,
    paddingHorizontal: 16,
    paddingTop: 28,
    paddingBottom: 6,
  },
  photo: {
    aspectRatio: 1,
    minHeight: 240,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.green,
    borderRadius: 8,
    elevation: 3,
  },
  brand: { fontSize: 18, color: colors.muted },
});
