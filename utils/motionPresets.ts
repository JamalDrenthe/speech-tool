import type { Transition, Variants } from 'framer-motion';

export const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.7,
};

export const SPRING_GENTLE: Transition = {
  type: 'spring',
  stiffness: 260,
  damping: 26,
  mass: 0.85,
};

export const PANEL_TAB_VARIANTS: Variants = {
  initial: { opacity: 0, y: 10, scale: 0.992 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.2, ease: EASE_OUT_EXPO },
  },
  exit: {
    opacity: 0,
    y: -8,
    scale: 0.994,
    transition: { duration: 0.13, ease: EASE_OUT_EXPO },
  },
};

export const SCROLL_SECTION_VARIANTS: Variants = {
  hidden: {
    opacity: 0,
    y: 18,
  },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: EASE_OUT_EXPO },
  },
};

export const CARD_GRID_VARIANTS: Variants = {
  hidden: { opacity: 1 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.025,
      delayChildren: 0.02,
    },
  },
};

export const CARD_ITEM_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 12, scale: 0.97 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.24, ease: EASE_OUT_EXPO },
  },
};

export const MODAL_BACKDROP_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.16, ease: 'easeOut' } },
  exit: { opacity: 0, transition: { duration: 0.14, ease: 'easeIn' } },
};

export const MODAL_DIALOG_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 18, scale: 0.95, rotateX: 5 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    rotateX: 0,
    transition: SPRING_SNAPPY,
  },
  exit: {
    opacity: 0,
    y: 10,
    scale: 0.97,
    transition: { duration: 0.14, ease: EASE_OUT_EXPO },
  },
};

export interface TiltCalculationInput {
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  maxTilt?: number;
}

export interface TiltCalculationResult {
  normX: number;
  normY: number;
  rotateX: number;
  rotateY: number;
}

export function computeTiltAngles({
  offsetX,
  offsetY,
  width,
  height,
  maxTilt = 9,
}: TiltCalculationInput): TiltCalculationResult {
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const normX = Math.max(0, Math.min(1, offsetX / safeWidth));
  const normY = Math.max(0, Math.min(1, offsetY / safeHeight));

  const rotateX = Number(((0.5 - normY) * 2 * maxTilt).toFixed(2));
  const rotateY = Number(((normX - 0.5) * 2 * maxTilt).toFixed(2));

  return { normX, normY, rotateX, rotateY };
}
