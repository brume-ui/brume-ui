import type {
  ActionDef,
  ActionRequest,
  GridRow,
  ListPage,
  RowToolDef,
} from '@brume-ui/brume-schema';
import { createContext, useContext } from 'react';
import type { RowSaveResult, RowSaveTicket } from './editing/row-saves';

export interface GridContextValue {
  page: ListPage;
  runFormAction?(
    def: ActionDef,
    request: ActionRequest,
    opener?: HTMLElement | null,
  ): Promise<boolean>;
  /**
   * `page.rows` with the rows that saved cells returned in their place. Those replacements last
   * until `page.rows` changes (a refresh or another view).
   */
  rows: GridRow[];
  /** `rows` by id (as a string). */
  rowById: ReadonlyMap<string, GridRow>;
  /** Taken when a cell save starts; `replaceRow` uses it to order the rows saves return. */
  beginRowSave(rowId: GridRow['id']): RowSaveTicket;
  /** Called when that save settles; true when it was the last of saves of the row that overlapped. */
  endRowSave(ticket: RowSaveTicket): boolean;
  /**
   * Puts a row returned by a cell save in place of the row with its id (see `useRowSaves` for
   * the ordering). `column` is the saved column.
   */
  replaceRow(row: GridRow, ticket: RowSaveTicket, column: string): RowSaveResult;
  /** Selected row ids as strings (the batch actions, Task 11). */
  selection: ReadonlySet<string>;
  setSelection(next: Set<string>): void;
  /** Opens a row for editing (the primary column's edit entry, Task 11). */
  onEdit?(row: GridRow): void;
  /** Whether the `expand` cell of `key` in row `rowId` is open. */
  isExpanded(rowId: string, key: string): boolean;
  toggleExpanded(rowId: string, key: string): void;
  /** DOM id of that cell's expanded content (for aria-controls). */
  expansionId(rowId: string, key: string): string;
  /**
   * The actions in flight (their `runKey`s), one set for the whole grid so the exposed buttons,
   * the ⋯ menu and the right-click menu of a row all see the same run.
   */
  runningActions: ReadonlySet<string>;
  /** Marks `key` as running; false when it already is (the caller must not send it again). */
  startAction(key: string): boolean;
  endAction(key: string): void;
  /**
   * Opens a row tool's dialog (lazy modal, dialog form, dialog table) in the grid's one dialog
   * host; `opener` (an exposed button) gets focus back on close, else the row's ⋯ button.
   */
  openRowTool?(def: RowToolDef, row: GridRow, url: string, opener?: HTMLElement | null): void;
  /** Records a row's actions cell, so the host can find that row's ⋯ button; returns its removal. */
  registerRowActions?(rowId: string, element: HTMLElement): () => void;
  /**
   * An action ran on this row and the list is about to reload: if the row is gone then and focus
   * went with it, focus moves to the row now in its place (or the table).
   */
  keepRowFocus?(rowId: string): void;
  /** After the next render: if focus was lost with a removed control, moves it to the table. */
  recoverFocus?(): void;
}

export const GridContext = createContext<GridContextValue | null>(null);

export function useGrid(): GridContextValue {
  const ctx = useContext(GridContext);
  if (!ctx) throw new Error('useGrid must be used inside <GridView>.');
  return ctx;
}
