import { useEffect, useRef } from 'react';
import { Button } from '../../components/Button';
import { useBoard } from '../../store/board';
import { useNavigation } from '../../store/navigation';
import { useCanvas } from './useCanvas';
import styles from './Board.module.css';

export function Board() {
  const { area, cursor } = useCanvas();
  const dialog = useRef<HTMLDialogElement>(null);
  const clearPrompt = useBoard(state => state.clearPrompt);
  const name = useBoard(state => state.name);

  useEffect(() => {
    const element = dialog.current!;
    if (clearPrompt && !element.open) element.showModal();
    else if (!clearPrompt && element.open) element.close();
  }, [clearPrompt]);

  useEffect(() => () => {
    if (useNavigation.getState().screen !== 'board') useBoard.getState().requestClear(false);
  }, []);

  return <>
    <div ref={area} className={styles.board} tabIndex={0} role="region" aria-label={name + ' drawing canvas'}>
      <h1 id="board-heading" className={styles.heading}>{name}</h1>
      <canvas aria-hidden="true" />
      <canvas aria-hidden="true" />
      <canvas aria-hidden="true" />
      <canvas aria-hidden="true" />
      <div ref={cursor} className={styles.eraser} hidden aria-hidden="true" />
      <span className={styles.hint}>Space + drag to pan <span aria-hidden="true">·</span> Scroll to zoom</span>
    </div>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="clear-title"
      onCancel={(event) => { event.preventDefault(); useBoard.getState().requestClear(false); }}>
      <h2 id="clear-title">Clear this board?</h2>
      <p>This removes all ink. You can undo it.</p>
      <div className={styles.actions}>
        <Button autoFocus onClick={() => useBoard.getState().requestClear(false)}>Cancel</Button>
        <Button variant="primary" onClick={() => {
          const state = useBoard.getState();
          state.commit([]);
          state.requestClear(false);
        }}>Clear board</Button>
      </div>
    </dialog>
  </>;
}
