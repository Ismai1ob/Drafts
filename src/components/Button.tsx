import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './Button.module.css';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'icon' | 'text';
}

export function Button({ variant = 'secondary', children, className = '', ...props }: ButtonProps) {
  return <button type="button" className={`${styles.button} ${styles[variant]} ${className}`} {...props}>{children}</button>;
}
