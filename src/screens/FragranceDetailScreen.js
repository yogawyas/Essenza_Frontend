import React, { useState } from 'react';
import { Alert, Linking, Text, View } from 'react-native';
import { useRoute } from '@react-navigation/native';
import { openShelf, useAppNavigation } from '../navigation/types';
import { useApp } from '../storage/AppProvider';
import { fragranceById } from '../domain/catalog';
import { bottlePhotoCredits } from '../domain/fragranceMedia';
import {
  Bottle,
  Button,
  Chip,
  Empty,
  Header,
  IconButton,
  Screen,
} from '../ui/components';
import { SHELF_LABELS, ShelfEditor } from '../ui/ShelfEditor';
import { colors, s } from '../ui/theme';
import { FragranceNotes } from '../ui/FragranceNotes';
import LinearGradient from 'react-native-linear-gradient';

export function FragranceDetailScreen() {
  const { params } = useRoute();
  const nav = useAppNavigation();
  const { state, dispatch } = useApp();
  const fragrance = fragranceById(params.id);
  const item = state.shelf.find(entry => entry.fragranceId === params.id);
  const [editing, setEditing] = useState(false);
  if (!fragrance) {
    return (
      <Screen>
        <Header title="PERFUME" onBack={() => nav.goBack()} />
        <Empty
          title="Perfume unavailable"
          body="Go back to choose another perfume."
        />
      </Screen>
    );
  }
  const photoCredit = bottlePhotoCredits?.[fragrance.id];
  return (
    <Screen
      style={{ backgroundColor: colors.white }}
      contentStyle={{ gap: 13 }}
    >
      <Header title="Perfume" onBack={() => nav.goBack()} />
      <LinearGradient
        colors={[fragrance.color, colors.white]}
        style={{
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: 260,
        }}
      >
        <Bottle fragrance={fragrance} size={192} />
      </LinearGradient>
      {photoCredit && (
        <Text
          accessibilityRole="link"
          style={s.small}
          onPress={() => Linking.openURL(photoCredit.source).catch(() => {})}
        >
          Photo: {photoCredit.author} · CC BY-SA 2.0
        </Text>
      )}
      <View style={s.between}>
        <View style={s.flex}>
          <Text style={s.label}>{fragrance.brand.toUpperCase()}</Text>
          <Text style={s.h1}>{fragrance.name}</Text>
          <Text style={s.small}>{fragrance.concentration}</Text>
        </View>
        <IconButton
          name="bookmark"
          label="Save Perfume"
          active={state.favorites.includes(fragrance.id)}
          onPress={() => {
            dispatch({ type: 'favorite', fragranceId: fragrance.id });
          }}
        />
      </View>
      <Button
        label={item ? 'Already Added to My Shelf' : 'Add to My Shelf'}
        icon={item ? 'check' : 'plus'}
        onPress={() => setEditing(true)}
      />
      {item && (
        <View style={s.card}>
          <Text style={s.label}>
            My Shelf · {SHELF_LABELS[item.status].toUpperCase()}
          </Text>
          <Text style={s.body}>{item.format} · Saved on this device.</Text>
          <Button
            label="View My Shelf"
            variant="secondary"
            icon="shelf"
            onPress={() =>
              openShelf(nav, {
                section: 'perfumes',
                status: item.status,
                highlightId: fragrance.id,
              })
            }
          />
        </View>
      )}
      <View style={s.wrap}>
        {fragrance.accords.map(accord => (
          <Chip label={accord} key={accord} />
        ))}
      </View>
      <Text style={s.body}>{fragrance.description}</Text>
      <FragranceNotes key={fragrance.id} fragrance={fragrance} />
      <Button
        label="Log Wear"
        icon="drop"
        variant="secondary"
        onPress={() => nav.navigate('Wear', { fragranceId: fragrance.id })}
      />
      {item && (
        <Button
          label="Remove from My Shelf"
          variant="danger"
          onPress={() =>
            Alert.alert(
              'Remove from My Shelf?',
              'Your wear log and favorites will stay saved.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Remove',
                  style: 'destructive',
                  onPress: () => {
                    dispatch({
                      type: 'removeShelf',
                      fragranceId: fragrance.id,
                    });
                  },
                },
              ],
            )
          }
        />
      )}
      {editing && (
        <ShelfEditor
          fragrance={fragrance}
          item={item}
          onClose={() => setEditing(false)}
          onView={status => {
            setEditing(false);
            openShelf(nav, {
              section: 'perfumes',
              status,
              highlightId: fragrance.id,
            });
          }}
        />
      )}
    </Screen>
  );
}
