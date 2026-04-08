# Mobile App UI Redesign — Design Spec

## Overview

Redesign the tkawa-platform mobile app (Expo + React Native + TypeScript) with a foundation-first approach. The current UI suffers from single-letter tab icons, emoji-based iconography, monotonous dark purple theming, inconsistent per-screen color definitions, and lack of visual hierarchy. This redesign creates a shared design system that uplifts all 50+ screens across 3 user groups (Staff, Customer, Super Admin).

## Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Scope | Foundation first | Shared theme + icons + components uplift all screens at once |
| Visual Direction | Refined Dark | Zinc/neutral base (#09090b, #18181b) with soft purple (#a78bfa) and emerald (#34d399) accents |
| Icons | Lucide (`lucide-react-native`) | Modern, 1000+ icons, clean line style, excellent RN support |
| Component Style | Glassmorphism | Frosted glass cards with blur and transparency for premium feel |
| Customer Theme | Adaptive (system light/dark) | Respects user preference; customers browse in varied lighting |
| Staff Theme | Always dark | Optimized for dim restaurant environments |
| Animations | Minimal | Basic transitions only; speed-focused for POS operations |
| Tab Bar | Floating glassmorphic | Detached bar with pill active indicator, matches glass aesthetic |

## Color System

### Dark Theme (Staff / Customer Dark)

```
background:     #09090b   — App background
surface:        #18181b   — Card/surface base
surfaceLight:   #27272a   — Elevated surfaces, inputs
border:         #27272a   — Borders, dividers
borderLight:    #3f3f46   — Subtle borders, hover states

text:           #fafafa   — Primary text
textSecondary:  #a1a1aa   — Secondary/label text
textMuted:      #71717a   — Muted/placeholder text

accent:         #a78bfa   — Primary action, active states
accentLight:    #c4b5fd   — Accent hover/light variant
accentBg:       rgba(167,139,250,0.15)  — Accent background tint

success:        #34d399   — Success, ready, positive changes
successBg:      rgba(52,211,153,0.15)
warning:        #fbbf24   — Warning, pending states
warningBg:      rgba(251,191,36,0.15)
error:          #f87171   — Error, cancelled states
errorBg:        rgba(248,113,113,0.15)
info:           #60a5fa   — Info, neutral highlights
infoBg:         rgba(96,165,250,0.15)
```

### Light Theme (Customer Light)

```
background:     #fafafa
surface:        #ffffff
surfaceLight:   #f4f4f5
border:         #e4e4e7
borderLight:    #d4d4d8

text:           #09090b
textSecondary:  #52525b
textMuted:      #a1a1aa

accent:         #7c3aed   — Slightly deeper purple for light backgrounds
accentLight:    #a78bfa
accentBg:       rgba(124,58,237,0.08)

success:        #16a34a
successBg:      rgba(22,163,74,0.08)
warning:        #d97706
warningBg:      rgba(217,119,6,0.08)
error:          #dc2626
errorBg:        rgba(220,38,38,0.08)
info:           #2563eb
infoBg:         rgba(37,99,235,0.08)
```

### Semantic Colors (shared)

```
orderDineIn:    #a78bfa   — Dine-in order type
orderTakeaway:  #fbbf24   — Takeaway order type
orderDelivery:  #34d399   — Delivery order type
```

### Glass Effect Values

```
glassBg:        rgba(255,255,255,0.05)    — Dark mode glass
glassBgLight:   rgba(255,255,255,0.60)    — Light mode glass
glassBorder:    rgba(255,255,255,0.08)    — Dark mode glass border
glassBorderLight: rgba(0,0,0,0.06)        — Light mode glass border
glassBlur:      12                         — Blur radius
```

## Typography

System fonts with weight-based hierarchy (no custom fonts to keep bundle small):

```
displayLarge:   { fontSize: 32, fontWeight: '800', lineHeight: 38 }
displayMedium:  { fontSize: 24, fontWeight: '700', lineHeight: 30 }
headingLarge:   { fontSize: 20, fontWeight: '700', lineHeight: 26 }
headingMedium:  { fontSize: 17, fontWeight: '700', lineHeight: 22 }
headingSmall:   { fontSize: 15, fontWeight: '600', lineHeight: 20 }
bodyLarge:      { fontSize: 16, fontWeight: '400', lineHeight: 22 }
bodyMedium:     { fontSize: 14, fontWeight: '400', lineHeight: 20 }
bodySmall:      { fontSize: 12, fontWeight: '400', lineHeight: 16 }
labelLarge:     { fontSize: 13, fontWeight: '600', lineHeight: 18 }
labelSmall:     { fontSize: 11, fontWeight: '600', lineHeight: 14, letterSpacing: 0.5, textTransform: 'uppercase' }
caption:        { fontSize: 10, fontWeight: '500', lineHeight: 14 }
```

## Spacing Scale

```
xs:   4
sm:   8
md:   12
lg:   16
xl:   20
xxl:  24
xxxl: 32
```

## Border Radius

```
sm:   6
md:   10
lg:   14
xl:   20
full: 9999  — Pills, circles
```

## File Structure

### New Files

```
apps/mobile/
├── lib/
│   └── theme.ts                    — Colors, typography, spacing, glass values, useTheme hook
├── components/
│   ├── ui/
│   │   ├── GlassCard.tsx           — Frosted glass card component
│   │   ├── Button.tsx              — Themed button (primary, secondary, ghost, danger)
│   │   ├── Input.tsx               — Themed text input
│   │   ├── Badge.tsx               — Status badge / pill
│   │   ├── StatusChip.tsx          — Order status chips with semantic colors
│   │   └── Icon.tsx                — Thin Lucide wrapper for consistent sizing
│   └── navigation/
│       └── FloatingTabBar.tsx      — Custom floating glassmorphic tab bar
```

### Modified Files

```
apps/mobile/
├── app/(staff)/_layout.tsx         — Use FloatingTabBar, Lucide icons
├── app/(customer)/_layout.tsx      — Use FloatingTabBar, adaptive theme
├── app/(super-admin)/_layout.tsx   — Use FloatingTabBar
├── app/(auth)/login.tsx            — Redesigned with glass cards, new theme
├── app/(staff)/pos.tsx             — Use theme + GlassCard + Icon
├── app/(staff)/dashboard.tsx       — Use theme + GlassCard + StatusChip
├── app/(staff)/orders.tsx          — Use theme + GlassCard + StatusChip + Badge
├── app/(customer)/menu.tsx         — Use theme + GlassCard + adaptive colors
├── app/(customer)/cart.tsx         — Use theme + GlassCard + Button
├── components/pos/CartPanel.tsx    — Use theme + ui components
├── components/pos/MenuGrid.tsx     — Use theme + GlassCard
├── components/pos/PaymentSheet.tsx — Use theme + glass styling
├── components/common/PinPad.tsx    — Use theme + glass styling
├── package.json                    — Add lucide-react-native dependency
```

## Component Specifications

### `lib/theme.ts`

Exports:
- `darkTheme` and `lightTheme` color objects
- `typography` scale object
- `spacing` scale object
- `borderRadius` scale object
- `glassStyle` helper that returns the correct glass background/border/blur for current theme
- `useTheme()` hook that returns the correct theme based on staff (always dark) or customer (system preference via `useColorScheme()`)

Theme detection: The hook checks a `ThemeContext` provider that wraps each layout group. Staff layout sets `mode: 'dark'`, customer layout sets `mode: 'adaptive'`, super-admin sets `mode: 'dark'`.

### `GlassCard`

Props:
- `children: ReactNode`
- `style?: ViewStyle` — additional styles
- `intensity?: 'low' | 'medium' | 'high'` — controls opacity of glass background (default: 'medium')
- `noBorder?: boolean`

Renders a `View` with:
- `backgroundColor` from glass values (theme-aware)
- `borderWidth: 1`, `borderColor` from glass border values
- `borderRadius: borderRadius.lg` (14)
- `overflow: 'hidden'`
- `padding: spacing.lg` (16)

Note: `backdrop-filter: blur()` is not natively supported in React Native. We use `expo-blur` `BlurView` for actual blur on iOS, and a semi-transparent background fallback on Android/Web.

### `FloatingTabBar`

Custom `tabBar` component for Expo Router `Tabs`. Renders:
- Positioned `absolute` at bottom with `marginBottom: 12`, `marginHorizontal: 16`
- Glass background with blur (via expo-blur on iOS, opacity fallback elsewhere)
- `borderRadius: 28` for pill shape
- Active tab: pill background (`accentBg`) with Lucide icon + label text
- Inactive tabs: icon only, muted color
- Border: `glassBorder`

Tab icon mapping (Lucide icon names):
- POS: `Monitor` (or `ShoppingBag`)
- Orders: `ClipboardList`
- Tables: `LayoutGrid`
- Dashboard: `TrendingUp`
- More: `MoreHorizontal`
- Menu (customer): `UtensilsCrossed`
- Cart: `ShoppingCart`
- History: `Clock`
- Profile: `User`

### `Button`

Props:
- `variant: 'primary' | 'secondary' | 'ghost' | 'danger'`
- `size: 'sm' | 'md' | 'lg'`
- `label: string`
- `icon?: string` — Lucide icon name, rendered before label
- `disabled?: boolean`
- `onPress: () => void`

Variants:
- `primary`: `accent` background, dark text
- `secondary`: glass background, accent-tinted border, accent text
- `ghost`: transparent, accent text
- `danger`: `errorBg` background, error text

### `Badge`

Props:
- `label: string`
- `color: 'accent' | 'success' | 'warning' | 'error' | 'info' | 'muted'`
- `size?: 'sm' | 'md'`

Renders a pill with `[color]Bg` background and `[color]` text color.

### `StatusChip`

Props:
- `status: 'pending' | 'preparing' | 'ready' | 'completed' | 'cancelled'`

Maps statuses to semantic colors and labels. Uses Badge internally.

### `Icon`

Props:
- `name: string` — Lucide icon name
- `size?: number` — default 20
- `color?: string` — default theme text color

Thin wrapper around `lucide-react-native` icons for consistent defaults.

### `Input`

Props:
- Standard `TextInput` props
- `label?: string`
- `error?: string`

Renders themed input with glass-style background, border, and optional label/error text.

## Screen Redesign Notes

### Login Screen
- Replace plain circle logo with a glass card containing the "T" logo with subtle gradient
- Glass card form container
- Themed inputs with the new Input component
- Primary button with accent color
- Remove hard-coded color values, use theme

### Staff Dashboard
- Revenue hero card: glass card with gradient accent
- Stats grid: individual glass cards
- Charts: keep existing bar chart logic but use theme colors (no library change)
- Quick actions: glass cards with Lucide icons replacing single letters
- Low stock alerts: glass card with warning-tinted border

### POS Screen
- Menu grid items: glass cards
- Cart panel: glass sidebar/bottom sheet
- Category tabs: pills with glass background
- Payment sheet: glass modal

### Customer Menu
- Restaurant header: clean typography from theme
- Menu item cards: glass cards with image
- Category pills: glass-style
- Cart bar: floating glass bar with accent

### Orders Screen
- Order cards: glass cards with StatusChip
- Filter tabs: glass pills
- Order detail modal: glass sheet

## Dependencies

### Add
- `lucide-react-native` — Icon library
- `react-native-svg` — Required peer dep for lucide (likely already installed)
- `expo-blur` — Native blur for glass effects on iOS

### Already Present (no changes)
- `react-native-reanimated` — Available for any future animation needs
- `react-native-gesture-handler` — Already used in cart swipe

## Migration Strategy

1. Install dependencies (`lucide-react-native`, `expo-blur`)
2. Create `lib/theme.ts` with full color/typography/spacing system
3. Create `components/ui/` components (GlassCard, Button, Input, Badge, StatusChip, Icon)
4. Create `FloatingTabBar` component
5. Update all 3 layout files to use FloatingTabBar
6. Update login screen
7. Update staff screens (dashboard, POS, orders)
8. Update customer screens (menu, cart)
9. Update remaining common components (PinPad, PaymentSheet, etc.)

Each step is independently testable and deployable.
