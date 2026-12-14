import { useEffect } from 'react';
import { X } from 'lucide-react';
import { useWorkspace } from '../store/workspace';
import styles from './Notice.module.css';

export function Notice() {
  const message = useWorkspace(state => state.notice);
  useEffect(() => {
    if (!message) return;
    const timeout = setTimeout(() => useWorkspace.setState({ notice: '' }), 14000);
    return () => clearTimeout(timeout);
  }, [message]);
  if (!message) return null;
  return <div className={styles.notice} role="status"><span>{message}</span>
    <button type="button" aria-label="Dismiss message" onClick={() => useWorkspace.setState({ notice: '' })}><X size={16} /></button>
  </div>;
}
