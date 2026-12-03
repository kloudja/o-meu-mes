'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
export function Dialog({
  title,
  onClose,
  children,
  returnTo,
  focusKey,
  eyebrow = 'REGISTO LOCAL DO MÊS',
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  returnTo?: string;
  focusKey?: string;
  eyebrow?: string;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const backdropPress = useRef(false);
  const returnToRef = useRef(returnTo);
  const [previous] = useState(() =>
    typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null,
  );
  useLayoutEffect(() => {
    returnToRef.current = returnTo;
  }, [returnTo]);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      const targetId = returnToRef.current;
      if (targetId) document.getElementById(targetId)?.focus({ preventScroll: true });
      else if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [previous]);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const initial = dialog.querySelector<HTMLElement>('[data-initial-focus]:not(:disabled)');
    if (initial) {
      initial.focus();
      return;
    }
    if (!dialog.contains(document.activeElement) || document.activeElement === dialog) {
      const firstFocusable = Array.from(
        dialog.querySelectorAll<HTMLElement>('button,a[href],input,select,textarea,summary,[tabindex]'),
      ).find((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length > 0);
      (firstFocusable ?? dialog).focus();
    }
  }, [focusKey]);
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Tab' || e.defaultPrevented) return;
        const controls = Array.from(
          e.currentTarget.querySelectorAll<HTMLElement>(
            'button,a[href],input,select,textarea,summary,[tabindex]',
          ),
        ).filter((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length > 0);
        const first = controls[0],
          last = controls.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }}
      onPointerDown={(e) => {
        backdropPress.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropPress.current && e.target === e.currentTarget) onClose();
        backdropPress.current = false;
      }}
    >
      <div className="dialog-head">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2 id={titleId}>{title}</h2>
        </div>
        <button type="button" className="icon-button" aria-label="Fechar diálogo" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
