import type { BoardDocument } from '../../electron/contracts';
import { create } from 'zustand';
import { origin } from '../features/board/geometry';
import type { Camera, Stroke } from '../features/board/geometry';

export type Tool = Stroke['tool'] | 'eraser' | 'hand';
type SizedTool = Exclude<Tool, 'hand'>;

export const palettes = {
  marker: [
    { name: 'Ink', color: '#17181c' }, { name: 'Blue', color: '#2563eb' },
    { name: 'Red', color: '#dc2626' }, { name: 'Green', color: '#16a34a' },
  ],
  highlighter: [
    { name: 'Yellow', color: '#fde047' }, { name: 'Mint', color: '#86efac' },
    { name: 'Pink', color: '#f9a8d4' },
  ],
};

interface BoardState {
  name: string;
  tool: Tool;
  colors: Record<Stroke['tool'], string>;
  sizes: Record<SizedTool, number>;
  strokes: Stroke[];
  camera: Camera;
  past: Stroke[][];
  future: Stroke[][];
  clearPrompt: boolean;
  load: (board: BoardDocument) => void;
  setName: (name: string) => void;
  setTool: (tool: Tool) => void;
  setColor: (tool: Stroke['tool'], color: string) => void;
  setSize: (tool: SizedTool, size: number) => void;
  setCamera: (camera: Camera) => void;
  commit: (strokes: Stroke[]) => void;
  undo: () => void;
  redo: () => void;
  requestClear: (show: boolean) => void;
}

const historyLimit = 100;

export const useBoard = create<BoardState>((set) => ({
  name: 'Untitled board',
  tool: 'marker',
  colors: { marker: palettes.marker[0].color, highlighter: palettes.highlighter[0].color },
  sizes: { marker: 3, highlighter: 18, eraser: 30 },
  strokes: [],
  camera: origin,
  past: [],
  future: [],
  clearPrompt: false,
  load: (board) => set({ name: board.name, camera: board.camera, strokes: board.strokes, past: [], future: [], clearPrompt: false }),
  setName: (name) => set({ name }),
  setTool: (tool) => set({ tool }),
  setColor: (tool, color) => set((state) => ({ colors: { ...state.colors, [tool]: color } })),
  setSize: (tool, size) => set((state) => ({ sizes: { ...state.sizes, [tool]: size } })),
  setCamera: (camera) => set({ camera }),
  commit: (strokes) => set((state) => strokes === state.strokes ? state : {
    strokes, past: [...state.past.slice(1 - historyLimit), state.strokes], future: [],
  }),
  undo: () => set((state) => state.past.length ? {
    strokes: state.past[state.past.length - 1],
    past: state.past.slice(0, -1),
    future: [state.strokes, ...state.future],
  } : state),
  redo: () => set((state) => state.future.length ? {
    strokes: state.future[0],
    past: [...state.past, state.strokes],
    future: state.future.slice(1),
  } : state),
  requestClear: (clearPrompt) => set({ clearPrompt }),
}));
