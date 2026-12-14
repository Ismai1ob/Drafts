import type { DraftsDesktop } from '../electron/contracts';

declare global {
  interface Window { draftsDesktop: DraftsDesktop }
}
