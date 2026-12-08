import React from 'react';
import { Text, View } from 'react-native';
import { useApp } from '../storage/AppProvider';
import { useAppNavigation } from '../navigation/types';
import { OCCASION_LABELS } from '../domain/models';
import { fragranceById } from '../domain/catalog';
import { Button, Empty, FragranceRow, Header, Screen } from '../ui/components';
import { s } from '../ui/theme';
export function JournalScreen() {
  const { state } = useApp();
  const nav = useAppNavigation();
  return (
    <Screen>
      <Header title="SCENT JOURNAL" onBack={() => nav.goBack()} />
      <Text style={s.h1}>Scents become{'\n'}memories.</Text>
      <Text style={s.body}>
        Keep a private record of the perfumes you wear and how they feel.
      </Text>
      {state.logs.length ? (
        state.logs.map(log => {
          const fragrance = fragranceById(log.fragranceId);
          return fragrance ? (
            <View key={log.id} style={s.card}>
              <Text style={s.label}>
                {new Date(log.wornAt).toLocaleDateString('en-GB', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </Text>
              <FragranceRow
                fragrance={fragrance}
                subtitle={`${OCCASION_LABELS[log.occasion]} · Private`}
                onPress={() =>
                  nav.navigate('Wear', {
                    fragranceId: log.fragranceId,
                    logId: log.id,
                  })
                }
              />
              <Text style={s.body}>
                {log.note || 'No notes yet.'}
              </Text>
              <Button
                label="Edit Note"
                variant="ghost"
                onPress={() =>
                  nav.navigate('Wear', {
                    fragranceId: log.fragranceId,
                    logId: log.id,
                  })
                }
              />
            </View>
          ) : null;
        })
      ) : (
        <Empty
          title="Your journal is empty"
          body="Choose a perfume from Home or Search, then tap Log Wear."
          action="Explore Perfumes"
          onAction={() =>
            nav.navigate('Home', {
              screen: 'Discover',
            })
          }
        />
      )}
    </Screen>
  );
}
