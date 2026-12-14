import type { ReactNode } from 'react';
import styles from './EmptyWorkspace.module.css';

interface EmptyWorkspaceProps {
  screen: 'board' | 'pdf';
  heading: string;
  description: string;
  icon: ReactNode;
}

export function EmptyWorkspace({ screen, heading, description, icon }: EmptyWorkspaceProps) {
  return <section className={styles[screen]} aria-labelledby={screen + '-heading'}>
    <div className={styles.message}>
      <span className={styles.icon} aria-hidden="true">{icon}</span>
      <h1 id={screen + '-heading'}>{heading}</h1>
      <p>{description}</p>
    </div>
  </section>;
}
