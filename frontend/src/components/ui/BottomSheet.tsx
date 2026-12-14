// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal sheet from the bottom. Announced as a dialog (role, aria-modal, title),
 * takes the focus on open and gives it back on close, keeps Tab inside, and
 * closes on Escape, on the backdrop or with its close button.
 */
export default function BottomSheet({ open, onClose, title, children }: BottomSheetProps) {
  const { t } = useTranslation('common');
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50">
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-black/30 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="absolute bottom-0 left-0 right-0 bg-surface rounded-t-3xl max-h-[85vh] overflow-y-auto animate-slide-up shadow-[0_-8px_40px_rgba(0,0,0,0.08)] outline-none"
      >
        <div className="sticky top-0 bg-surface/95 backdrop-blur-sm rounded-t-3xl px-5 pt-3 pb-3">
          <div aria-hidden="true" className="w-9 h-1 bg-warm-300 rounded-full mx-auto mb-4" />
          <div className="flex items-start justify-between gap-3">
            <h2 id={titleId} className="text-[17px] font-semibold text-ink tracking-tight">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('actions.close')}
              className="-mr-2 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[20px] leading-none text-warm-500"
            >
              ×
            </button>
          </div>
        </div>
        <div className="safe-bottom px-5 pt-1">
          {children}
        </div>
      </div>
    </div>
  );
}
