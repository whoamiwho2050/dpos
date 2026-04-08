import React from 'react';
import { View, Text, Pressable, Platform, StyleSheet } from 'react-native';
import { type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { BlurView } from 'expo-blur';
import { useTheme, useIsDark, spacing, radius, glassBlur } from '@/lib/theme';
import { Icon, type IconName } from '@/components/ui/Icon';

interface TabConfig {
  iconName: IconName;
  label: string;
}

interface FloatingTabBarProps extends BottomTabBarProps {
  tabConfig: Record<string, TabConfig>;
  badgeCounts?: Record<string, number>;
}

export function FloatingTabBar({
  state,
  descriptors,
  navigation,
  tabConfig,
  badgeCounts,
}: FloatingTabBarProps) {
  const theme = useTheme();
  const isDark = useIsDark();

  const visibleRoutes = state.routes.filter((route) => {
    const options = descriptors[route.key]?.options;
    return options?.href !== null;
  });

  const inner = (
    <View style={styles.inner}>
      {visibleRoutes.map((route) => {
        const isFocused = state.routes[state.index]?.key === route.key;
        const config = tabConfig[route.name];
        if (!config) return null;

        const badgeCount = badgeCounts?.[route.name] ?? 0;

        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name);
          }
        };

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            style={[
              styles.tab,
              isFocused && { backgroundColor: theme.accentBg, borderRadius: radius.xl },
            ]}
          >
            <View style={styles.iconWrap}>
              <Icon
                name={config.iconName}
                size={20}
                color={isFocused ? theme.accent : theme.textMuted}
              />
              {badgeCount > 0 && (
                <View style={[styles.badge, { backgroundColor: theme.error }]}>
                  <Text style={styles.badgeText}>
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </Text>
                </View>
              )}
            </View>
            {isFocused && (
              <Text
                style={[styles.label, { color: theme.accent }]}
                numberOfLines={1}
              >
                {config.label}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );

  const containerStyle = [
    styles.container,
    { borderColor: theme.glassBorder },
  ];

  if (Platform.OS === 'ios') {
    return (
      <BlurView
        intensity={glassBlur}
        tint={isDark ? 'dark' : 'light'}
        style={containerStyle}
      >
        {inner}
      </BlurView>
    );
  }

  return (
    <View
      style={[
        containerStyle,
        {
          backgroundColor: isDark
            ? 'rgba(24,24,27,0.92)'
            : 'rgba(255,255,255,0.88)',
        },
      ]}
    >
      {inner}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 12,
    left: 16,
    right: 16,
    borderRadius: 28,
    borderWidth: 1,
    overflow: 'hidden',
  },
  inner: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    gap: 6,
  },
  iconWrap: {
    position: 'relative',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -10,
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#fff',
    fontSize: 9,
    fontWeight: '800',
  },
});
