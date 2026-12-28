import React, { useEffect, useRef } from 'react';
import type { TeletextRow, TeletextRun } from '../types/teletext';

interface TeletextGridProps {
  rows: TeletextRow[];
  onAction: (action: NonNullable<TeletextRun['action']>) => void;
  onInputChange: (fieldId: string, value: string, caret: number) => void;
  onInputBlur: (fieldId: string) => void;
  onInputSubmit?: (fieldId: string) => void;
  onInputKeyDown?: (fieldId: string, key: string, caret: number) => boolean;
  activeField?: string;
  activeCaret?: number;
  onCaretChange?: (fieldId: string, caret: number) => void;
  onNotesWheel?: (deltaY: number) => void;
  pageInputActive: boolean;
  pageBuffer: string;
  onPageInputChange: (val: string) => void;
  onPageInputBlur: () => void;
  onLongPress?: (row: number) => void;
  onContextMenu?: (row: number) => void;
  onGridWheel?: (deltaY: number) => void;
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
  onInputKeyDown,
  activeField,
  activeCaret,
  onCaretChange,
  onNotesWheel,
  pageInputActive,
  pageBuffer,
  onPageInputChange,
  onPageInputBlur,
  onLongPress,
  onContextMenu,
  onGridWheel,
}) => {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const skipFocusFieldRef = useRef<string | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);

  const getRowFromClientY = (clientY: number): number => {
    const el = gridRef.current;
    if (!el) return 8;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return 8;
    const rel = (clientY - rect.top) / rect.height;
    return Math.max(0, Math.min(23, Math.floor(rel * 24)));
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  };

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!onLongPress) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('[data-ttx-menu="true"], .ttx-page-tune-input')) return;

    clearLongPress();
    suppressNextClickRef.current = false;
    const startY = e.clientY;
    longPressStartRef.current = { x: e.clientX, y: startY };

    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressStartRef.current = null;
      suppressNextClickRef.current = true;
      onLongPress(getRowFromClientY(startY));
    }, 600);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const start = longPressStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (dx * dx + dy * dy > 64) {
      clearLongPress();
    }
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLElement>) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      e.preventDefault();
      e.stopPropagation();
    }
  };

  useEffect(() => {
    const el = inputRefs.current['__page_tune__'];
    if (!el) return;
    if (pageInputActive && document.activeElement !== el) {
      el.focus();
    } else if (!pageInputActive && document.activeElement === el) {
      el.blur();
    }
  }, [pageInputActive]);

  useEffect(() => {
    if (!activeField) return;
    const el = inputRefs.current[activeField];
    if (!el) return;
    if (document.activeElement !== el) {
      skipFocusFieldRef.current = activeField;
      el.focus();
      skipFocusFieldRef.current = null;
    }
    if (typeof activeCaret === 'number') {
      const clamped = Math.max(0, Math.min(activeCaret, el.value.length));
      if (el.selectionStart !== clamped || el.selectionEnd !== clamped) {
        try {
          el.setSelectionRange(clamped, clamped);
        } catch {
          // Ignore selection errors on unsupported input states
        }
      }
    }
  }, [activeField, activeCaret]);

  const syncCaretFromInput = (fieldId: string, el: HTMLInputElement) => {
    if (!onCaretChange) return;
    const pos = el.selectionStart ?? el.value.length;
    onCaretChange(fieldId, pos);
  };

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

    const field = run.inputField;

    return Array.from(run.text).map((ch, charIdx) => {
      const isCursor = field?.active && field.cursorIndex === charIdx;
      const handleCellMouseDown = field
        ? (e: React.MouseEvent) => {
            e.preventDefault();
            const lineEnd =
              typeof field.maxCaret === 'number'
                ? Math.min(field.value.length, field.maxCaret)
                : field.value.length;
            const targetCaret = Math.max(
              0,
              Math.min(lineEnd, (field.charOffset ?? 0) + charIdx)
            );
            skipFocusFieldRef.current = field.id;
            onAction({ type: 'focusField', fieldId: field.id, caret: targetCaret });
            const el = inputRefs.current[field.id];
            if (el) {
              el.focus();
              try {
                el.setSelectionRange(targetCaret, targetCaret);
              } catch {
                // Ignore selection errors
              }
            }
            skipFocusFieldRef.current = null;
          }
        : undefined;

      const dhClass =
        run.doubleHeight === 'top'
          ? 'ttx-dh-top'
          : run.doubleHeight === 'bottom'
            ? 'ttx-dh-bottom'
            : null;

      return (
        <span
          key={`${runKey}-${charIdx}`}
          className={`ttx-cell ${isCursor ? 'fg-blue bg-yellow' : `${fgClass} ${bgClass}`}`}
          onMouseDown={handleCellMouseDown}
          onWheel={
            (field?.id === 'notes' ||
              field?.id === 'newsflash' ||
              field?.id === 'svcDesc') &&
            onNotesWheel
              ? (e) => {
                  e.preventDefault();
                  onNotesWheel(e.deltaY);
                }
              : undefined
          }
          aria-hidden={
            run.action || field || run.doubleHeight === 'bottom' ? 'true' : undefined
          }
        >
          {dhClass ? (
            <span className={`ttx-dh-glyph ${dhClass}`}>{ch}</span>
          ) : (
            ch
          )}
        </span>
      );
    });
  };

  return (
    <main
      className="ttx-screen"
      role="main"
      aria-label="TEASTOP Teletext 40 by 24 Screen"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={clearLongPress}
      onPointerCancel={clearLongPress}
      onPointerLeave={clearLongPress}
      onWheel={(e) => {
        clearLongPress();
        if (onGridWheel) {
          onGridWheel(e.deltaY);
        }
      }}
      onContextMenu={
        onContextMenu
          ? (e) => {
              e.preventDefault();
              clearLongPress();
              onContextMenu(getRowFromClientY(e.clientY));
            }
          : undefined
      }
      onClickCapture={handleClickCapture}
    >
      <div ref={gridRef} className="ttx-grid">
        {rows.map((row, rowIdx) => (
          <div key={rowIdx} className="ttx-row relative">
            {rowIdx === 0 && (
              <input
                ref={(el) => {
                  inputRefs.current['__page_tune__'] = el;
                }}
                type="tel"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                maxLength={3}
                value={pageBuffer}
                onFocus={() => {
                  clearLongPress();
                  if (!pageInputActive) {
                    onAction({ type: 'focusField', fieldId: '__page_tune__' });
                  }
                }}
                onChange={(e) => onPageInputChange(e.target.value)}
                onBlur={onPageInputBlur}
                className="ttx-page-tune-input"
                aria-label="Enter 3-digit Teletext page number"
              />
            )}
            {row.map((run, runIdx) => {
              const key = `r${rowIdx}-c${runIdx}`;

              // Special top-left 3-digit page input cell on Row 0 (covered by native overlay input)
              if (
                run.action?.type === 'focusField' &&
                run.action.fieldId === '__page_tune__'
              ) {
                return (
                  <span
                    key={key}
                    className={`contents ttx-page-tune-wrap ${
                      pageInputActive ? 'ttx-page-tune-active' : ''
                    }`}
                    aria-hidden="true"
                  >
                    {renderCells(run, key).map((cell, i) => (
                      <span
                        key={`${key}-wrap-${i}`}
                        className="contents ttx-page-tune-cell"
                      >
                        {cell}
                      </span>
                    ))}
                  </span>
                );
              }

              // Inline text field rendered inside 40-column grid cells
              if (run.inputField) {
                const field = run.inputField;
                const shouldMountInput = field.mountInput !== false;
                return (
                  <span
                    key={key}
                    className="contents cursor-text"
                    aria-label={shouldMountInput ? run.ariaLabel ?? field.id : undefined}
                  >
                    {shouldMountInput && (
                      <input
                        ref={(el) => {
                          inputRefs.current[field.id] = el;
                        }}
                        type="text"
                        maxLength={field.maxLength}
                        value={field.value}
                        onFocus={(e) => {
                          if (skipFocusFieldRef.current === field.id) return;
                          const pos = e.currentTarget.selectionStart ?? field.value.length;
                          if (activeField !== field.id) {
                            onAction({
                              type: 'focusField',
                              fieldId: field.id,
                              caret: pos,
                            });
                          }
                        }}
                        onChange={(e) => {
                          const pos = e.currentTarget.selectionStart ?? e.target.value.length;
                          onInputChange(field.id, e.target.value, pos);
                        }}
                        onBlur={() => onInputBlur(field.id)}
                        onSelect={(e) => {
                          if (field.active) {
                            syncCaretFromInput(field.id, e.currentTarget);
                          }
                        }}
                        onKeyUp={(e) => {
                          if (
                            e.key === 'ArrowLeft' ||
                            e.key === 'ArrowRight' ||
                            e.key === 'Home' ||
                            e.key === 'End' ||
                            e.key === 'Backspace' ||
                            e.key === 'Delete'
                          ) {
                            syncCaretFromInput(field.id, e.currentTarget);
                          }
                        }}
                        onKeyDown={(e) => {
                          const caret = e.currentTarget.selectionStart ?? 0;
                          if (onInputKeyDown && onInputKeyDown(field.id, e.key, caret)) {
                            e.preventDefault();
                            return;
                          }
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
                    )}
                    {renderCells(run, key)}
                  </span>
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
                      data-ttx-menu={run.isMenuItem ? 'true' : undefined}
                      onClick={() => onAction(action)}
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
                    data-ttx-menu={run.isMenuItem ? 'true' : undefined}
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
                <span
                  key={key}
                  className="contents"
                  data-ttx-menu={run.isMenuItem ? 'true' : undefined}
                >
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
