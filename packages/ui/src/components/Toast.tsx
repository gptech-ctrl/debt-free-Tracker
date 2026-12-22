import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { TOAST_MS, ToastContext, type ToastOptions, type ToastState } from '../toast-context';
import styles from './Toast.module.css';

/** Bottom-centre toast, above the tab bar on phones. One at a time; a new toast replaces the old. */
export function ToastProvider({ children, undoLabel }: { children: ReactNode; undoLabel: string }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const seq = useRef(0);
  const dismiss = useCallback(() => {
    clearTimeout(timer.current);
    setToast(null);
  }, []);
  const show = useCallback((message: ReactNode, opts: ToastOptions = {}) => {
    clearTimeout(timer.current);
    seq.current += 1;
    setToast({
      id: seq.current,
      message,
      ...(opts.onUndo ? { onUndo: opts.onUndo } : {}),
      ...(opts.action ? { action: opts.action } : {}),
    });
    const ms = opts.duration ?? TOAST_MS;
    if (Number.isFinite(ms)) timer.current = setTimeout(() => setToast(null), ms);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div className={styles.region} role="status" aria-live="polite">
          {toast && (
            <div
              key={toast.id}
              className={`${styles.toast} ${toast.onUndo && toast.action ? styles.stacked : ''}`}
            >
              <span className={styles.msg}>{toast.message}</span>
              {(toast.onUndo || toast.action) && (
                <span className={styles.actions}>
                  {toast.onUndo && (
                    <button
                      type="button"
                      onClick={() => {
                        const undo = toast.onUndo;
                        dismiss();
                        undo?.();
                      }}
                    >
                      {undoLabel}
                    </button>
                  )}
                  {toast.action && (
                    <button
                      type="button"
                      onClick={() => {
                        const a = toast.action;
                        dismiss();
                        a?.onClick();
                      }}
                    >
                      {toast.action.label}
                    </button>
                  )}
                </span>
              )}
            </div>
          )}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}
