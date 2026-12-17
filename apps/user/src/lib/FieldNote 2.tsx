import type { ReactNode } from 'react';

/**
 * The message under a control that isn't wrapped in <Field> (list rows, split shares). Give the
 * control aria-describedby={id} and aria-invalid.
 */
export function FieldNote({ id, children }: { id: string; children: ReactNode }) {
  return (
    <small
      id={id}
      role="alert"
      style={{ color: 'var(--red)', fontSize: 13, display: 'block', margin: '4px 0 0' }}
    >
      {children}
    </small>
  );
}
