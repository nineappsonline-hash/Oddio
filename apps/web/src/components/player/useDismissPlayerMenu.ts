'use client';

import { useEffect, type RefObject } from 'react';

export function useDismissPlayerMenu(
  open: boolean,
  onClose: (open: boolean) => void,
  primary: RefObject<HTMLElement | null>,
  secondary?: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (primary.current?.contains(target) || secondary?.current?.contains(target))
        return;
      onClose(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, primary, secondary]);
}
