import React from 'react';
import { Alert, Text, View } from 'react-native';
import { useRoute } from '@react-navigation/native';
import { openShelf, useAppNavigation } from '../navigation/types';
import { useApp } from '../storage/AppProvider';
import { visibleLists } from '../domain/state';
import { CURATORS, fragranceById } from '../domain/catalog';
import { makeId } from '../domain/models';
import {
  Button,
  Empty,
  FragranceRow,
  Header,
  ListCover,
  Screen,
} from '../ui/components';
import { s } from '../ui/theme';
export function ListScreen() {
  const { params } = useRoute();
  const { state, dispatch } = useApp();
  const nav = useAppNavigation();
  const list = visibleLists(state).find(item => item.id === params.id);
  if (!list) {
    return (
      <Screen>
        <Header title="SCENTLIST" onBack={() => nav.goBack()} />
        <Empty
          title="Scentlist unavailable"
          body="This scentlist may have been removed or hidden."
        />
      </Screen>
    );
  }
  const mine = list.authorId === state.profile.id;
  const curator = CURATORS.find(item => item.id === list.authorId);
  const follows = state.following.includes(list.authorId);
  return (
    <Screen>
      <Header title="SCENTLIST" onBack={() => nav.goBack()} />
      <ListCover list={list} large />
      <View
        style={{
          gap: 9,
        }}
      >
        <Text style={s.label}>
          {mine ? 'BY YOU' : `BY ${curator?.name.toUpperCase()} · CREATOR`}
        </Text>
        <Text style={s.body}>
          {list.description || 'A collection of scents chosen for you.'}
        </Text>
        <Text style={s.small}>
          {list.visibility === 'private'
            ? 'Private · Only you can see it'
            : 'Public · Saved on this device'}
        </Text>
      </View>
      {mine ? (
        <View style={s.row}>
          <Button
            style={s.flex}
            label="Edit scentlist"
            icon="edit"
            onPress={() =>
              nav.navigate('EditList', {
                id: list.id,
              })
            }
          />
          <Button
            label="Delete"
            variant="danger"
            onPress={() =>
              Alert.alert(
                'Delete scentlist?',
                `Delete “${list.title}”? Your perfumes will stay in My Shelf.`,
                [
                  {
                    text: 'Cancel',
                    style: 'cancel',
                  },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                      if (
                        await dispatch({
                          type: 'deleteList',
                          id: list.id,
                        })
                      ) {
                        nav.goBack();
                      }
                    },
                  },
                ],
              )
            }
          />
        </View>
      ) : (
        <View
          style={{
            gap: 9,
          }}
        >
          <Button
            label={
              state.savedListIds.includes(list.id)
                ? 'Unsave Scentlist'
                : 'Save Scentlist'
            }
            icon="bookmark"
            onPress={() => {
              dispatch({
                type: 'bookmark',
                id: list.id,
              });
            }}
          />
          <Button
            label={
              follows ? `Unfollow ${curator?.name}` : `Follow ${curator?.name}`
            }
            variant={follows ? 'secondary' : 'primary'}
            onPress={() => {
              dispatch({
                type: 'follow',
                authorId: list.authorId,
              });
            }}
          />
        </View>
      )}
      <View>
        {!mine && state.savedListIds.includes(list.id) && (
          <Button
            label="View Scentlists in My Shelf"
            icon="shelf"
            variant="secondary"
            onPress={() =>
              openShelf(nav, {
                section: 'lists',
              })
            }
          />
        )}
        {list.items.length ? (
          list.items.map((item, index) => {
            const fragrance = fragranceById(item.fragranceId);
            return fragrance ? (
              <View key={item.fragranceId}>
                <FragranceRow
                  fragrance={fragrance}
                  subtitle={`0${index + 1} · ${fragrance.concentration}`}
                  onPress={() =>
                    nav.navigate('Fragrance', {
                      id: fragrance.id,
                    })
                  }
                />
                {item.note && (
                  <Text
                    style={[
                      s.body,
                      {
                        paddingVertical: 12,
                        paddingLeft: 8,
                      },
                    ]}
                  >
                    {item.note}
                  </Text>
                )}
              </View>
            ) : null;
          })
        ) : (
          <Empty
            title="This scentlist is empty"
            body="Add a perfume to get started."
          />
        )}
      </View>
      {!mine && (
        <View style={s.card}>
          <Text style={s.small}>
            Reports are saved on this device and are not sent to moderators.
          </Text>
          <Button
            label="Report Scentlist"
            variant="ghost"
            onPress={() =>
              Alert.alert(
                'Reason for Report',
                'Choose a reason for your report.',
                [
                  {
                    text: 'Cancel',
                    style: 'cancel',
                  },
                  ...['Spam', 'Inappropriate content'].map(reason => ({
                    text: reason,
                    onPress: async () => {
                      if (
                        await dispatch({
                          type: 'report',
                          report: {
                            id: makeId('report'),
                            listId: list.id,
                            reason,
                            createdAt: new Date().toISOString(),
                          },
                        })
                      ) {
                        Alert.alert(
                          'Report Saved',
                          'The report was saved on this device.',
                        );
                      }
                    },
                  })),
                ],
              )
            }
          />
          <Button
            label={`Hide ${curator?.name}`}
            variant="danger"
            onPress={() =>
              Alert.alert(
                'Hide creator?',
                'This creator’s scentlists will be removed from Explore, Following, and Saved. You can undo this in your profile.',
                [
                  {
                    text: 'Cancel',
                    style: 'cancel',
                  },
                  {
                    text: 'Hide',
                    onPress: async () => {
                      if (
                        await dispatch({
                          type: 'block',
                          authorId: list.authorId,
                        })
                      ) {
                        nav.goBack();
                      }
                    },
                  },
                ],
              )
            }
          />
        </View>
      )}
    </Screen>
  );
}
