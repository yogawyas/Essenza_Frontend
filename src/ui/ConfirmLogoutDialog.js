import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from './components';
import { colors, s } from './theme';

export function ConfirmLogoutDialog({ visible, isCloud, onCancel, onConfirm }) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Close log out confirmation"
        />
        <View style={styles.dialog} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={styles.title}>Log out?</Text>
          <Text style={styles.description}>
            {isCloud
              ? 'Your data will stay in your account.'
              : 'Your data will stay on this device.'}
          </Text>
          <View style={styles.actions}>
            <Button label="Cancel" variant="secondary" onPress={onCancel} style={styles.button} />
            <Button label="Log Out" onPress={onConfirm} style={styles.button} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#102B2080',
  },
  dialog: {
    width: '100%',
    maxWidth: 400,
    padding: 24,
    borderRadius: 20,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 12,
    elevation: 8,
  },
  title: { ...s.h2, color: colors.green },
  description: s.body,
  actions: { flexDirection: 'row', gap: 12, marginTop: 12 },
  button: { flex: 1 },
});
