'use client';

import { type KeyboardEvent, type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '@/shared/ui/Icon';
import { calendarDate, monthLabel } from '../domain/money';

const months = [
  ['Janeiro', 'Fevereiro', 'Março'],
  ['Abril', 'Maio', 'Junho'],
  ['Julho', 'Agosto', 'Setembro'],
  ['Outubro', 'Novembro', 'Dezembro'],
];
const lastMonth = 9999 * 12 - 1;

function isValidPeriod(period: string) {
  return /^\d{4}-(?:0[1-9]|1[0-2])$/.test(period) && Number(period.slice(0, 4)) >= 1;
}

function periodIndex(period: string) {
  const index = (Number(period.slice(0, 4)) - 1) * 12 + Number(period.slice(5)) - 1;
  return Math.max(0, Math.min(lastMonth, index));
}

function periodAt(index: number) {
  const safe = Math.max(0, Math.min(lastMonth, index));
  const year = Math.floor(safe / 12) + 1;
  return `${String(year).padStart(4, '0')}-${String((safe % 12) + 1).padStart(2, '0')}`;
}

export function MonthField({
  value,
  onChange,
  disabled,
  label = 'Mês selecionado',
  initialFocus,
  invalid,
  describedBy,
  error,
}: {
  value: string;
  onChange: (period: string) => void;
  disabled?: boolean;
  label?: string;
  initialFocus?: boolean;
  invalid?: boolean;
  describedBy?: string;
  error?: ReactNode;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const activeMonth = useRef<HTMLButtonElement>(null);
  const backdropPress = useRef(false);
  const focusGrid = useRef(false);
  const [cursor, setCursor] = useState<number | null>(null);
  const today = calendarDate().slice(0, 7);
  const validValue = isValidPeriod(value) ? value : '';

  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    if (!panel.open) panel.showModal();
    if (
      focusGrid.current ||
      !panel.contains(document.activeElement) ||
      (document.activeElement instanceof HTMLElement && document.activeElement.matches(':disabled'))
    ) {
      focusGrid.current = false;
      activeMonth.current?.focus();
    }
  }, [cursor]);

  function close() {
    dialog.current?.close();
    setCursor(null);
    trigger.current?.focus({ preventScroll: true });
  }

  function keepFocus(event: KeyboardEvent<HTMLDialogElement>) {
    event.stopPropagation();
    if (event.key !== 'Tab') return;
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>(
      'button:not(:disabled):not([tabindex="-1"])',
    );
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (event.target === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }

  function navigate(event: KeyboardEvent<HTMLTableElement>) {
    if (cursor === null) return;
    let next: number;
    switch (event.key) {
      case 'ArrowLeft': next = cursor - 1; break;
      case 'ArrowRight': next = cursor + 1; break;
      case 'ArrowUp': next = cursor - 3; break;
      case 'ArrowDown': next = cursor + 3; break;
      case 'Home': next = cursor - (cursor % 3); break;
      case 'End': next = cursor + 2 - (cursor % 3); break;
      case 'PageUp': next = cursor >= 12 ? cursor - 12 : cursor; break;
      case 'PageDown': next = cursor <= lastMonth - 12 ? cursor + 12 : cursor; break;
      default: return;
    }
    event.preventDefault();
    focusGrid.current = true;
    setCursor(Math.max(0, Math.min(lastMonth, next)));
  }

  return (
    <div className="date-field">
      <label id={`${id}-label`} htmlFor={id}>{label}</label>
      <button
        ref={trigger}
        id={id}
        type="button"
        className="date-trigger"
        disabled={disabled}
        data-initial-focus={initialFocus || undefined}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-haspopup="dialog"
        aria-expanded={cursor !== null}
        aria-controls={cursor !== null ? `${id}-calendar` : undefined}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onClick={() => {
          focusGrid.current = true;
          setCursor(periodIndex(validValue || today));
        }}
      >
        <span id={`${id}-value`}>
          {validValue ? <time dateTime={validValue}>{monthLabel(validValue)}</time> : 'Por indicar'}
        </span>
        <Icon name="month" size={18} />
      </button>
      {error}
      {cursor !== null && (
        <dialog
          ref={dialog}
          id={`${id}-calendar`}
          className="date-calendar month-calendar"
          aria-label="Escolher mês"
          onCancel={(event) => {
            event.preventDefault();
            event.stopPropagation();
            close();
          }}
          onKeyDown={keepFocus}
          onPointerDown={(event) => {
            event.stopPropagation();
            backdropPress.current = event.target === event.currentTarget;
          }}
          onClick={(event) => {
            event.stopPropagation();
            if (backdropPress.current && event.target === event.currentTarget) close();
            backdropPress.current = false;
          }}
        >
          <div className="calendar-content">
            <div className="calendar-heading">
              <button
                type="button"
                className="icon-button"
                aria-label="Ano anterior"
                disabled={cursor < 12}
                onClick={() => {
                  focusGrid.current = false;
                  setCursor(cursor - 12);
                }}
              >
                <span className="calendar-previous"><Icon name="chevron" size={15} /></span>
              </button>
              <h2 id={`${id}-year`} aria-live="polite">{Math.floor(cursor / 12) + 1}</h2>
              <button
                type="button"
                className="icon-button"
                aria-label="Ano seguinte"
                disabled={cursor > lastMonth - 12}
                onClick={() => {
                  focusGrid.current = false;
                  setCursor(cursor + 12);
                }}
              >
                <span className="calendar-next"><Icon name="chevron" size={15} /></span>
              </button>
            </div>
            <table role="grid" aria-labelledby={`${id}-year`} onKeyDown={navigate}>
              <tbody>
                {months.map((row, rowIndex) => (
                  <tr key={row[0]}>
                    {row.map((name, column) => {
                      const index = cursor - (cursor % 12) + rowIndex * 3 + column;
                      const period = periodAt(index);
                      const focused = index === cursor;
                      return (
                        <td key={name} aria-selected={period === validValue}>
                          <button
                            type="button"
                            ref={focused ? activeMonth : undefined}
                            tabIndex={focused ? 0 : -1}
                            aria-label={monthLabel(period)}
                            aria-current={period === today ? 'date' : undefined}
                            onClick={() => {
                              close();
                              onChange(period);
                            }}
                          >
                            {name}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="calendar-actions">
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  close();
                  onChange(today);
                }}
              >
                Mês atual
              </button>
              <button type="button" className="button" onClick={close}>Cancelar</button>
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}
