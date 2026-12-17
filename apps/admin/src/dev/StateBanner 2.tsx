import { devState } from './states';

/** Dev and test builds only: names the previewed state. Admin screens have no form previews. */
export function StateBanner() {
  if (!devState) return null;
  return (
    <div
      role="note"
      aria-label="Screen state preview"
      style={{
        position: 'fixed',
        left: 8,
        bottom: 8,
        zIndex: 1000,
        background: '#222',
        color: '#fff',
        font: '12px/1.4 system-ui, sans-serif',
        padding: '6px 10px',
        borderRadius: 8,
        opacity: 0.9,
        pointerEvents: 'none',
      }}
    >
      Preview: <b>{devState}</b>
      {(devState === 'validation' || devState === 'success') && ' · no form preview in admin'}
    </div>
  );
}
