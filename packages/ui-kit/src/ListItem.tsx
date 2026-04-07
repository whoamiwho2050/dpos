import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { colors, spacing, fontSize, fontWeight } from './theme';

export interface ListItemProps {
  title: string;
  subtitle?: string;
  leftElement?: React.ReactNode;
  rightElement?: React.ReactNode;
  onPress?: () => void;
  showChevron?: boolean;
  accessibilityLabel?: string;
}

export function ListItem({
  title,
  subtitle,
  leftElement,
  rightElement,
  onPress,
  showChevron = false,
  accessibilityLabel,
}: ListItemProps) {
  const content = (
    <>
      {leftElement && <View style={styles.left}>{leftElement}</View>}
      <View style={styles.textContainer}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {subtitle && (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        )}
      </View>
      {rightElement && <View style={styles.right}>{rightElement}</View>}
      {showChevron && <Text style={styles.chevron}>›</Text>}
    </>
  );

  if (onPress) {
    return (
      <TouchableOpacity
        style={styles.container}
        onPress={onPress}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
      >
        {content}
      </TouchableOpacity>
    );
  }

  return (
    <View style={styles.container} accessibilityLabel={accessibilityLabel ?? title}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  } as ViewStyle,
  left: {
    marginRight: spacing.md,
  } as ViewStyle,
  textContainer: {
    flex: 1,
  } as ViewStyle,
  title: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: fontWeight.medium,
  } as TextStyle,
  subtitle: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    marginTop: 2,
  } as TextStyle,
  right: {
    marginLeft: spacing.md,
  } as ViewStyle,
  chevron: {
    color: colors.textSecondary,
    fontSize: fontSize.xxl,
    marginLeft: spacing.sm,
  } as TextStyle,
});
