import { create } from 'zustand';

type Fit = 'width' | 'page' | null;
interface Jump { page: number; key: number }
interface Reader {
  page: number; pages: number; zoom: number; fit: Fit; angle: number;
  thumbnails: boolean; search: boolean; jump: Jump;
}

const defaults: Reader = {
  page: 1, pages: 0, zoom: 1, fit: 'width', angle: 0,
  thumbnails: false, search: false, jump: { page: 1, key: 0 },
};
export const usePdfState = create<Reader>(() => defaults);

export function initializePdf(page = 1, pages = 0) {
  const next = Math.min(Math.max(1, page), pages || 1);
  usePdfState.setState({ ...defaults, page: next, pages, jump: { page: next, key: 0 } });
}

export function showPage(page: number) {
  if (!Number.isFinite(page)) return;
  usePdfState.setState(state => {
    if (!state.pages) return state;
    const next = Math.min(Math.max(Math.round(page), 1), state.pages);
    return { page: next, jump: { page: next, key: state.jump.key + 1 } };
  });
}

export function setZoom(zoom: number) {
  usePdfState.setState({ zoom: Math.min(Math.max(zoom, .5), 4), fit: null });
}
