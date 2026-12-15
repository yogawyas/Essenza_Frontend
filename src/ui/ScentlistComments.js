import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppNavigation } from '../navigation/types';
import { Button, Field } from './components';
import { Avatar, designStyles } from './design';
import { colors, s, sans, sansBold } from './theme';

export function timeAgo(value, now = Date.now()) {
  const seconds = Math.max(0, Math.round((now - new Date(value).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return minutes + 'm';
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours + 'h';
  const days = Math.round(hours / 24);
  if (days < 7) return days + 'd';
  return new Date(value).toLocaleDateString();
}

// Comments on a scentlist shared through Supabase. The owner reads and
// moderates them; other signed-in people can also write one.
export function ScentlistComments({ activity, onFocus, onBlur }) {
  const nav = useAppNavigation();
  const [message, setMessage] = useState('');
  const { social, status, saving } = activity;
  if (!activity.enabled) {
    return null;
  }
  const comments = social?.comments ?? [];
  const send = async () => {
    if (message.trim() && (await activity.addComment(message.trim()))) {
      setMessage('');
    }
  };
  const remove = comment =>
    Alert.alert('Delete this comment?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => activity.deleteComment(comment.id),
      },
    ]);
  return (
    <View style={designStyles.stack}>
      <Text style={s.h2}>Comments</Text>
      {status === 'loading' && !social ? (
        <Text style={designStyles.caption}>Loading comments…</Text>
      ) : null}
      {status === 'error' && !social ? (
        <Pressable accessibilityRole="button" onPress={activity.refresh}>
          <Text style={designStyles.caption}>Could not load comments. Tap to try again.</Text>
        </Pressable>
      ) : null}
      {social && !comments.length ? (
        <Text style={designStyles.caption}>
          {social.canInteract ? 'Be the first to comment.' : 'No comments yet.'}
        </Text>
      ) : null}
      {comments.map(comment => (
        <View key={comment.id} style={styles.comment}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'View profile: ' + comment.name}
            onPress={() => nav.navigate('OtherProfile', { id: comment.authorId })}
          >
            <Avatar photoUri={comment.photoUri} size={36} />
          </Pressable>
          <View style={s.flex}>
            <Text style={styles.meta}>
              <Text style={styles.name}>{comment.name || 'Essenza member'}</Text>
              {'  ' + timeAgo(comment.createdAt)}
            </Text>
            <Text style={s.body}>{comment.body}</Text>
          </View>
          {comment.canDelete ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete comment"
              onPress={() => remove(comment)}
              hitSlop={8}
              style={styles.delete}
            >
              <Text style={styles.deleteText}>Delete</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      {social?.canInteract ? (
        <>
          <Field
            label="Write a comment"
            value={message}
            onChangeText={setMessage}
            onFocus={onFocus}
            onBlur={onBlur}
            maxLength={280}
            multiline
          />
          <Button
            label="Post Comment"
            variant="secondary"
            disabled={!message.trim()}
            loading={saving}
            onPress={send}
          />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  comment: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  meta: { fontFamily: sans, fontSize: 12, color: colors.muted, marginBottom: 2 },
  name: { fontFamily: sansBold, fontSize: 13, color: colors.green },
  delete: { minHeight: 32, justifyContent: 'center' },
  deleteText: { fontFamily: sans, fontSize: 12, color: colors.danger },
});
