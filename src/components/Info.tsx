import type { ReactNode } from 'react';

/** A small ⓘ next to a label; its explanation shows on hover or keyboard focus (tap focuses it on phones).
 *  CSS only, no JavaScript and no state, so it costs nothing until someone looks. */
export default function Info({ children, label = 'Penjelasan' }: { children: ReactNode; label?: string }) {
  return (
    <span className="info" tabIndex={0} role="button" aria-label={label}>
      <i className="ph ph-info" aria-hidden="true" />
      <span className="info-pop" role="tooltip">{children}</span>
    </span>
  );
}
