import React from 'react';
import {
  Modal as RNModal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ViewStyle,
  TextStyle,
  Dimensions,
} from 'react-native';
import { colors, spacing, borderRadius, fontSize, fontWeight } from './theme';

type ModalSize = 'sm' | 'md' | 'lg' | 'full';

export interface ModalProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  size?: ModalSize;
}

const { width: screenWidth, height: screenHeight } = Dimensions.get('window');

const sizeWidths: Record<ModalSize, number> = {
  sm: Math.min(320, screenWidth * 0.8),
  md: Math.min(400, screenWidth * 0.9),
  lg: Math.min(520, screenWidth * 0.95),
  full: screenWidth,
};

const sizeHeights: Record<ModalSize, number | undefined> = {
  sm: undefined,
  md: undefined,
  lg: undefined,
  full: screenHeight,
};

export function Modal({
  visible,
  onClose,
  title,
  children,
  size = 'md',
}: ModalProps) {
  const isFull = size === 'full';

  return (
    <RNModal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <View
          style={[
            styles.card,
            {
              width: sizeWidths[size],
              height: sizeHeights[size],
              borderRadius: isFull ? 0 : borderRadius.xl,
            },
          ]}
          accessibilityRole="alert"
        >
          <View style={styles.header}>
            {title ? (
              <Text style={styles.title} numberOfLines={1}>
                {title}
              </Text>
            ) : (
              <View />
            )}
            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel="Close modal"
            >
              <Text style={styles.closeButton}>✕</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.body}>{children}</View>
        </View>
      </View>
    </RNModal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  } as ViewStyle,
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    maxHeight: '90%',
  } as ViewStyle,
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  } as ViewStyle,
  title: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.semibold,
    flex: 1,
    marginRight: spacing.md,
  } as TextStyle,
  closeButton: {
    color: colors.textSecondary,
    fontSize: fontSize.xl,
  } as TextStyle,
  body: {
    padding: spacing.xl,
  } as ViewStyle,
});
