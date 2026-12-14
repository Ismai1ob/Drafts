import { useReducedMotion } from '../store/settings';
import { openBoard, openPdf } from '../store/workspace';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Ellipsis, FileText, Lightbulb, Presentation } from 'lucide-react';
import { useNavigation } from '../store/navigation';
import { menuFade, spring } from '../styles/motion';
import styles from './SelectionMenu.module.css';

export function SelectionMenu() {
  const screen = useNavigation((state) => state.screen);
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!expanded) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setExpanded(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setExpanded(false);
        toggle.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [expanded]);

  const items = [
    { label: 'Board', icon: Presentation, view: 'board' },
    { label: 'PDF reader', icon: FileText, view: 'pdf' },
    { label: 'Ideas: Coming soon', icon: Lightbulb, view: null },
  ] as const;

  return (
    <div className={styles.anchor} ref={root}>
      <motion.nav className={styles.menu} aria-label="Workspace views" layout={!reduced}
        style={{ borderRadius: 26 }} transition={{ layout: spring }}>
        <button ref={toggle} type="button" className={styles.toggle} aria-label="Selection menu"
          title="Selection menu" aria-expanded={expanded} aria-controls="workspace-views"
          onClick={() => setExpanded((open) => !open)}>
          <Ellipsis size={22} />
        </button>
        <AnimatePresence initial={false}>
          {expanded && <motion.div
            id="workspace-views"
            className={styles.items}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, pointerEvents: 'auto' }}
            exit={{ opacity: 0, pointerEvents: 'none' }}
            transition={menuFade}
          >
            {items.map(({ label, icon: Icon, view }, index) => (
              <motion.button
                type="button"
                key={label}
                aria-label={label}
                aria-current={screen === view ? 'page' : undefined}
                aria-disabled={view === null ? true : undefined}
                title={view ? label : 'Coming soon'}
                initial={{ opacity: 0, x: reduced ? 0 : -5 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ ...menuFade, delay: reduced ? 0 : index * 0.04 }}
                onClick={() => {
                  if (!view) return;
                  setExpanded(false);
                  if (view === screen) toggle.current?.focus();
                  else if (view === 'board') void openBoard(); else openPdf();
                }}
              ><Icon size={17} /></motion.button>
            ))}
          </motion.div>}
        </AnimatePresence>
      </motion.nav>
    </div>
  );
}
