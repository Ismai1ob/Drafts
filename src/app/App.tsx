import { useReducedMotion } from '../store/settings';
import { Notice } from '../components/Notice';
import { startWorkspace } from '../store/workspace';
import { lazy, Suspense, useEffect, useRef } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { SelectionMenu } from '../components/SelectionMenu';
import { TopBar } from '../components/TopBar';
import { Board } from '../features/board/Board';
import { Files } from '../features/files/Files';
import { Home } from '../features/home/Home';
import { Settings } from '../features/settings/Settings';
import { useNavigation } from '../store/navigation';
import { quickFade, screenFade } from '../styles/motion';
import styles from './App.module.css';

const Pdf = lazy(() => import('../features/pdf/Pdf').then(module => ({ default: module.Pdf })));
const views = { home: Home, board: Board, pdf: Pdf, files: Files, settings: Settings };

export function App() {
  const screen = useNavigation((state) => state.screen);
  const reduced = useReducedMotion();
  const View = views[screen];
  const activeView = useRef<HTMLElement>(null);
  const previousScreen = useRef(screen);
  useEffect(startWorkspace, []);
  useEffect(() => {
    const preview = (event: MouseEvent) => {
      if (reduced || !(event.target instanceof Element)) return;
      const button = event.target.closest('button');
      const card = button?.querySelector<HTMLElement>('.pdf-cover, img');
      if (!button || !card || !button.closest('main')) return;
      const box = button.getBoundingClientRect();
      const clone = card.cloneNode(true) as HTMLElement;
      Object.assign(clone.style,{position:'fixed',left:box.x+'px',top:box.y+'px',width:box.width+'px',
        height:box.height+'px',objectFit:'contain',background:'var(--surface)',borderRadius:'16px',pointerEvents:'none',zIndex:'3',transformOrigin:'0 0'});
      clone.setAttribute('aria-hidden','true');
      document.body.appendChild(clone);
      const grow=clone.animate([{opacity:.93,transform:'none'},{opacity:0,
        transform:'translate('+(-box.x)+'px,'+(72-box.y)+'px) scale('+innerWidth/box.width+','+(innerHeight-72)/box.height+')'}],
        {duration:300,easing:'cubic-bezier(.18,.72,.24,1)'});
      grow.onfinish=grow.oncancel=()=>clone.remove();
    };
    document.addEventListener('click',preview,true);
    return ()=>document.removeEventListener('click',preview,true);
  },[reduced]);

  useEffect(() => {
    if (previousScreen.current !== screen) activeView.current?.focus({ preventScroll: true });
    previousScreen.current = screen;
  }, [screen]);

  return (
    <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>
      <div className={styles.shell}>
        <TopBar />
        <div className={styles.workspace}>
          <AnimatePresence initial={false}>
            <motion.main
              key={screen}
              ref={activeView}
              className={styles.screen}
              aria-labelledby={screen + '-heading'}
              tabIndex={-1}
              initial={{ opacity: 0, y: reduced ? 0 : 8 }}
              animate={{ opacity: 1, y: 0, pointerEvents: 'auto', zIndex: 1 }}
              exit={{ opacity: 0, pointerEvents: 'none', zIndex: 0, transition: quickFade }}
              transition={reduced ? quickFade : screenFade}
            ><Suspense fallback={<p role="status">Opening PDF reader…</p>}><View /></Suspense></motion.main>
          </AnimatePresence>
        </div>
        {screen !== 'home' && <SelectionMenu key={screen} />}
        <Notice />
      </div>
    </MotionConfig>
  );
}
