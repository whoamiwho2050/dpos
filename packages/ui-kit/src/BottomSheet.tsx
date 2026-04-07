import React, { useRef, useEffect } from 'react';
import {
  View,
  TouchableWithoutFeedback,
  Animated,
  PanResponder,
  GestureResponderEvent,
  PanResponderGestureState,
  StyleSheet,
  ViewStyle,
  Dimensions,
} from 'react-native';
import { colors, spacing, borderRadius } from './theme';

export interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  snapPoints?: number[];
  children: React.ReactNode;
}

const { height: screenHeight } = Dimensions.get('window');
const DEFAULT_SNAP_POINTS = [screenHeight * 0.4, screenHeight * 0.7];

export function BottomSheet({
  visible,
  onClose,
  snapPoints = DEFAULT_SNAP_POINTS,
  children,
}: BottomSheetProps) {
  const translateY = useRef(new Animated.Value(screenHeight)).current;
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const currentHeight = useRef(snapPoints[0] ?? 300);

  useEffect(() => {
    if (visible) {
      const targetY = screenHeight - currentHeight.current;
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: targetY,
          useNativeDriver: true,
          tension: 65,
          friction: 11,
        }),
        Animated.timing(overlayOpacity, {
          toValue: 1,
          duration: 250,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: screenHeight,
          duration: 250,
          useNativeDriver: true,
        }),
        Animated.timing(overlayOpacity, {
          toValue: 0,
          duration: 250,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, translateY, overlayOpacity, snapPoints]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_: GestureResponderEvent, gestureState: PanResponderGestureState) =>
        Math.abs(gestureState.dy) > 5,
      onPanResponderMove: (_: GestureResponderEvent, gestureState: PanResponderGestureState) => {
        const targetY = screenHeight - currentHeight.current;
        const newY = targetY + gestureState.dy;
        if (newY >= 0) {
          translateY.setValue(newY);
        }
      },
      onPanResponderRelease: (_: GestureResponderEvent, gestureState: PanResponderGestureState) => {
        if (gestureState.dy > 100 || gestureState.vy > 0.5) {
          onClose();
        } else {
          // Snap to nearest point
          const currentPos = screenHeight - currentHeight.current + gestureState.dy;
          const sheetHeight = screenHeight - currentPos;
          let closestSnap = snapPoints[0] ?? 300;
          let closestDist = Math.abs(sheetHeight - closestSnap);

          for (const snap of snapPoints) {
            const dist = Math.abs(sheetHeight - snap);
            if (dist < closestDist) {
              closestSnap = snap;
              closestDist = dist;
            }
          }

          currentHeight.current = closestSnap;
          Animated.spring(translateY, {
            toValue: screenHeight - closestSnap,
            useNativeDriver: true,
            tension: 65,
            friction: 11,
          }).start();
        }
      },
    })
  ).current;

  if (!visible) return null;

  return (
    <View style={styles.overlay}>
      <TouchableWithoutFeedback onPress={onClose}>
        <Animated.View style={[styles.backdrop, { opacity: overlayOpacity }]} />
      </TouchableWithoutFeedback>
      <Animated.View
        style={[
          styles.sheet,
          {
            height: Math.max(...snapPoints),
            transform: [{ translateY }],
          },
        ]}
        {...panResponder.panHandlers}
        accessibilityRole="alert"
      >
        <View style={styles.handleContainer}>
          <View style={styles.handle} />
        </View>
        <View style={styles.content}>{children}</View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 999,
  } as ViewStyle,
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  } as ViewStyle,
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    backgroundColor: colors.card,
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.border,
  } as ViewStyle,
  handleContainer: {
    alignItems: 'center',
    paddingVertical: spacing.md,
  } as ViewStyle,
  handle: {
    width: 40,
    height: 4,
    backgroundColor: colors.textSecondary,
    borderRadius: borderRadius.full,
  } as ViewStyle,
  content: {
    flex: 1,
    padding: spacing.lg,
  } as ViewStyle,
});
