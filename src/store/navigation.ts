import { create } from 'zustand';

export type Screen = 'home' | 'board' | 'pdf' | 'files' | 'settings';

interface Navigation {
  screen: Screen;
  go: (screen: Screen) => void;
}

export const useNavigation = create<Navigation>((set) => ({
  screen: 'home',
  go: (screen) => set({ screen }),
}));
