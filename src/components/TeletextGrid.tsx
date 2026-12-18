import React, { useEffect, useRef } from 'react';
import type { TeletextRow, TeletextRun } from '../types/teletext';

interface TeletextGridProps {
  rows: TeletextRow[];
  onAction: (action: NonNullable<TeletextRun['action']>) => void;
  onInputChange: (fieldId: string, value: string) => void;
  onInputBlur: (fieldId: string) => void;
  onInputSubmit?: (fieldId: string) => void;
  pageInputActive: boolean;
  pageBuffer: string;
  onPageInputChange: (val: string) => void;
  onPageInputBlur: () => void;
}

/**
 * Renders a single SAA5050 sixel character slot (6x10 total: 2 cols of 3px, 3 rows of 3, 4, 3px).
 */
const SixelGlyph: React.FC<{ mask: number; separated?: boolean }> = ({
  mask,
  separated = false,
}) => {
  const w = separated ? 2 : 3;
  const hTop = separated ? 2 : 3;
  const hMid = separated ? 3 : 4;
  const hBot = separated ? 2 : 3;

  return (
    <svg
      viewBox="0 0 6 10"
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      className="ttx-sixel-svg"
      aria-hidden="true"
    >
      {(mask & 1) !== 0 && <rect x="0" y="0" width={w} height={hTop} fill="currentColor" />}
      {(mask & 2) !== 0 && <rect x="3" y="0" width={w} height={hTop} fill="currentColor" />}
      {(mask & 4) !== 0 && <rect x="0" y="3" width={w} height={hMid} fill="currentColor" />}
      {(mask & 8) !== 0 && <rect x="3" y="3" width={w} height={hMid} fill="currentColor" />}
      {(mask & 16) !== 0 && <rect x="0" y="7" width={w} height={hBot} fill="currentColor" />}
      {(mask & 32) !== 0 && <rect x="3" y="7" width={w} height={hBot} fill="currentColor" />}
    </svg>
  );
};

export const TeletextGrid: React.FC<TeletextGridProps> = ({
  rows,
  onAction,
  onInputChange,
  onInputBlur,
  onInputSubmit,
  pageInputActive,
  pageBuffer,
  onPageInputChange,
  onPageInputBlur,
}) => {
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    if (pageInputActive && inputRefs.current['__page_tune__']) {
      inputRefs.current['__page_tune__']?.focus();
    }
  }, [pageInputActive]);

  useEffect(() => {
    for (const row of rows) {
      for (const run of row) {
        if (run.inputField?.active) {
          const el = inputRefs.current[run.inputField.id];
          if (el && document.activeElement !== el) {
            el.focus();
          }
          return;
        }
      }
    }
  }, [rows]);

  const renderCells = (run: TeletextRun, runKey: string) => {
    const fgClass = `fg-${run.fg ?? 'white'}`;
    const bgClass = `bg-${run.bg ?? 'black'}`;

    if (run.sixels) {
      return run.sixels.map((mask, charIdx) => (
        <span
          key={`${runKey}-${charIdx}`}
          className={`ttx-cell ${fgClass} ${bgClass}`}
          aria-hidden="true"
        >
          {mask !== 0 && <SixelGlyph mask={mask} separated={run.separated} />}
        </span>
      ));
    }

    return Array.from(run.text).map((ch, charIdx) => {
      const isCursor =
        run.inputField?.active && run.inputField.cursorIndex === charIdx;
      return (
        <span
          key={`${runKey}-${charIdx}`}
          className={`ttx-cell ${isCursor ? 'fg-blue bg-yellow' : `${fgClass} ${bgClass}`}`}
          aria-hidden={run.action || run.inputField ? 'true' : undefined}
        >
          {ch}
        </span>
      );
    });
  };

  return (
    <main className="ttx-screen" role="main" aria-label="TEASTOP Teletext 40 by 24 Screen">
      <div className="ttx-grid">
        {rows.map((row, rowIdx) => (
          <div key={rowIdx} className="ttx-row relative">
            {row.map((run, runIdx) => {
              const key = `r${rowIdx}-c${runIdx}`;

              // Special top-left 3-digit page input cell on Row 0
              if (
                run.action?.type === 'focusField' &&
                run.action.fieldId === '__page_tune__'
              ) {
                return (
                  <label
                    key={key}
                    className="contents cursor-pointer group ttx-link"
                    aria-label={run.ariaLabel ?? 'Enter 3-digit page number'}
                    onClick={() => {
                      onAction(run.action!);
                      inputRefs.current['__page_tune__']?.focus();
                    }}
                  >
                    <input
                      ref={(el) => {
                        inputRefs.current['__page_tune__'] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={3}
                      value={pageBuffer}
                      onChange={(e) => onPageInputChange(e.target.value)}
                      onBlur={onPageInputBlur}
                      className="sr-only"
                      aria-label="Type 3-digit Teletext page number"
                    />
                    {renderCells(run, key)}
                  </label>
                );
              }

              // Inline text field rendered inside 40-column grid cells
              if (run.inputField) {
                const field = run.inputField;
                return (
                  <label
                    key={key}
                    className="contents cursor-text"
                    aria-label={run.ariaLabel ?? field.id}
                    onClick={() => {
                      onAction({ type: 'focusField', fieldId: field.id });
                      inputRefs.current[field.id]?.focus();
                    }}
                  >
                    <input
                      ref={(el) => {
                        inputRefs.current[field.id] = el;
                      }}
                      type="text"
                      maxLength={field.maxLength}
                      value={field.value}
                      onFocus={() => onAction({ type: 'focusField', fieldId: field.id })}
                      onChange={(e) => onInputChange(field.id, e.target.value)}
                      onBlur={() => onInputBlur(field.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && onInputSubmit) {
                          e.preventDefault();
                          onInputSubmit(field.id);
                        } else if (e.key === 'Escape') {
                          e.currentTarget.blur();
                        }
                      }}
                      className="sr-only"
                      aria-label={run.ariaLabel ?? field.id}
                    />
                    {renderCells(run, key)}
                  </label>
                );
              }

              if (run.action) {
                const action = run.action;
                if (action.type === 'url') {
                  return (
                    <a
                      key={key}
                      href={action.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`contents cursor-pointer ${
                        run.isFastext ? 'ttx-fastext' : 'ttx-link'
                      }`}
                      aria-label={run.ariaLabel ?? `Open ${action.url}`}
                    >
                      {renderCells(run, key)}
                    </a>
                  );
                }

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onAction(action)}
                    className={`contents cursor-pointer ${
                      run.isFastext ? 'ttx-fastext' : 'ttx-link'
                    }`}
                    aria-label={run.ariaLabel ?? run.text.trim()}
                  >
                    {renderCells(run, key)}
                  </button>
                );
              }

              return (
                <span key={key} className="contents">
                  {renderCells(run, key)}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </main>
  );
};
