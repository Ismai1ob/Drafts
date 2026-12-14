import { create } from 'zustand';
import { useReducedMotion as useSystemMotion } from 'framer-motion';
import { defaults, type Preferences } from '../../electron/contracts';
import { useBoard } from './board';

export const useSettings = create(() => ({prefs:defaults, version:'', folder:'', error:''}));
let pending: Promise<boolean> = Promise.resolve(true);

function apply(prefs: Preferences, initial = false) {
  const prev = useSettings.getState().prefs;
  document.documentElement.dataset.paper = prefs.paper;
  document.documentElement.dataset.motion = prefs.motion;
  const board = useBoard.getState();
  if (initial || prefs.marker !== prev.marker) board.setSize('marker', prefs.marker);
  if (initial || prefs.eraser !== prev.eraser) board.setSize('eraser', prefs.eraser);
  useSettings.setState({prefs, error:''});
}

export async function loadSettings() {
  const {prefs, folder, version} = await window.draftsDesktop.preferences();
  apply(prefs, true);
  useSettings.setState({folder, version});
}

export function change(delta: Partial<Preferences>) {
  const prefs = {...useSettings.getState().prefs, ...delta};
  apply(prefs);
  pending = pending.then(async () => {
    if (prefs !== useSettings.getState().prefs) return true;
    try {
      await window.draftsDesktop.preferences(prefs);
      return true;
    } catch {
      useSettings.setState({error:'Could not save settings. Check disk space and try again.'});
      return false;
    }
  });
}

export const flushSettings = () => pending;
export function useReducedMotion(){
  const system = useSystemMotion();
  const mode = useSettings(s => s.prefs.motion);
  return system || mode === 'reduced';
}
