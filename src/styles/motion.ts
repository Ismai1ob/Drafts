import type { Transition } from 'framer-motion';

export const spring: Transition = { type: 'spring', stiffness: 420, damping: 34 };
export const screenFade: Transition = { duration: 0.22, ease: 'easeOut' };
export const quickFade: Transition = { duration: 0.09, ease: 'easeOut' };
export const menuFade: Transition = { duration: 0.16, ease: 'easeOut' };
