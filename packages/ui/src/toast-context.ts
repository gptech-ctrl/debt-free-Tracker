import { createContext, useContext, type ReactNode } from 'react';

/** How long a toast (and its Undo) stays, unless told otherwise (§5.3). */
export const TOAST_MS = 5000;

export interface ToastOptions {
  /** Shows an Undo button that calls this. */
  onUndo?: () => void;
  /** Any other single action, e.g. "Reload" for an app update. */
  action?: { label: string; onClick: () => void };
  /** Milliseconds; default TOAST_MS. Infinity keeps it until dismissed. */
  duration?: number;
}

export interface ToastState {
  id: number;
  message: ReactNode;
  onUndo?: () => void;
  action?: { label: string; onClick: () => void };
}

export interface ToastApi {
  show: (message: ReactNode, opts?: ToastOptions) => void;
  dismiss: () => void;
}

export const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside <ToastProvider>');
  return api;
}
