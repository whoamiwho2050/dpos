import { useWindowDimensions } from 'react-native';

export type DeviceType = 'phone' | 'tablet';

const TABLET_BREAKPOINT = 768;

export function useDeviceType(): DeviceType {
  const { width } = useWindowDimensions();
  return width >= TABLET_BREAKPOINT ? 'tablet' : 'phone';
}

export function useIsTablet(): boolean {
  const { width } = useWindowDimensions();
  return width >= TABLET_BREAKPOINT;
}

export function useScreenWidth(): number {
  const { width } = useWindowDimensions();
  return width;
}
