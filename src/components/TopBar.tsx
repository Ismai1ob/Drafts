import { useEffect, useState } from 'react';
import { Copy, Files, Minus, Settings, Square, X } from 'lucide-react';
import { useNavigation } from '../store/navigation';
import { Button } from './Button';
import { InteractiveBar } from './InteractiveBar';
import styles from './TopBar.module.css';

export function TopBar() {
  const screen = useNavigation((state) => state.screen);
  const go = useNavigation((state) => state.go);
  const desktop = window.draftsDesktop;
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let active = true;
    let receivedUpdate = false;
    const stop = desktop.onWindowState((state) => {
      receivedUpdate = true;
      setMaximized(state.maximized);
    });
    void desktop.getWindowState().then((state) => {
      if (active && !receivedUpdate) setMaximized(state.maximized);
    });
    return () => { active = false; stop(); };
  }, [desktop]);

  return (
    <header className={styles.topBar}>
      <nav className={styles.shortcuts} aria-label="Workspace shortcuts">
        <button type="button" onClick={() => go('home')} className={styles.brand} aria-label="Drafts Home" title="Home">
          <span className={styles.mark} aria-hidden="true"><span /></span>
          <span>Drafts</span>
        </button>
        {screen !== 'home' && <div className={styles.links}>
          {screen !== 'files' && <Button variant="icon" aria-label="Files" title="Files" onClick={() => go('files')}><Files /></Button>}
          {screen !== 'settings' && <Button variant="icon" aria-label="Settings" title="Settings" onClick={() => go('settings')}><Settings /></Button>}
        </div>}
      </nav>
      <div className={styles.center}><InteractiveBar screen={screen} /></div>
      <div className={styles.windowControls} role="group" aria-label="Window controls">
        <button type="button" onClick={() => desktop.controlWindow('minimize')} title="Minimize" aria-label="Minimize"><Minus /></button>
        <button type="button" onClick={() => desktop.controlWindow('toggle-maximize')} title={maximized ? 'Restore' : 'Maximize'} aria-label={maximized ? 'Restore' : 'Maximize'}>{maximized ? <Copy /> : <Square />}</button>
        <button type="button" onClick={() => desktop.controlWindow('close')} title="Close" aria-label="Close" className={styles.close}><X /></button>
      </div>
    </header>
  );
}
