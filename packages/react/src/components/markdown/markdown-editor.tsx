import {
  Bold,
  Code,
  Heading,
  ImagePlus,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  type LucideIcon,
  Quote,
  Strikethrough,
  Table,
} from 'lucide-react';
import {
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { cn } from '../../cn';
import { isSafeHref } from '../../http';
import { useBrume } from '../../provider';
import { ariaOn, type FieldControlProps } from '../field';
import { FOCUS_RING } from '../focus';
import { IconButton } from '../icon-button';
import { accepts, type RichTextUploadResult } from '../rich-text/rich-text-editor';
import { Textarea } from '../textarea';
import { formatLimit, formatTypes } from '../upload-list';
import { MarkdownContent } from './markdown-view';
import { applyAction, continueList, type EditResult, type MarkdownAction } from './toolbar-actions';

export interface MarkdownEditorProps extends FieldControlProps {
  value: string;
  onChange(value: string): void;
  onBlur?(): void;
  /** Height in px of the text area and of the preview. Default 320. */
  height?: number;
  /** Code points; the counter shows from 90 % of it. The editor does not truncate. */
  maxLength?: number;
  placeholder?: string;
  disabled?: boolean;
  /** The text cannot be edited (the field's own read-only look is `MarkdownView`). */
  readOnly?: boolean;
  /** Accepted image files; with `upload`, the toolbar button, paste and drop add images. */
  images?: { accept: string[]; maxSize: number };
  upload?(file: File, signal: AbortSignal): Promise<RichTextUploadResult>;
}

/** Side by side from this width of the editor itself (not the viewport). */
export const SIDE_BY_SIDE_MIN_WIDTH = 720;
const PREVIEW_DEBOUNCE_MS = 150;
const COUNTER_FROM = 0.9;

const TOOLS: { action: MarkdownAction; icon: LucideIcon; shortcut?: string }[] = [
  { action: 'bold', icon: Bold, shortcut: 'B' },
  { action: 'italic', icon: Italic, shortcut: 'I' },
  { action: 'strike', icon: Strikethrough },
  { action: 'heading', icon: Heading },
  { action: 'link', icon: Link, shortcut: 'K' },
  { action: 'quote', icon: Quote },
  { action: 'code', icon: Code },
  { action: 'bulletList', icon: List },
  { action: 'orderedList', icon: ListOrdered },
  { action: 'taskList', icon: ListChecks },
  { action: 'table', icon: Table },
];
/** A form dispatches this on a control inside a hidden panel; the editor then shows its edit tab. */
export const REVEAL_EVENT = 'brume:reveal';
const SHORTCUTS: Record<string, MarkdownAction> = { b: 'bold', i: 'italic', k: 'link' };

export function codePoints(text: string): number {
  let n = 0;
  for (const _ of text) n++;
  return n;
}

/** The smallest [from, to) of `before` that differs from `after`, never splitting a surrogate pair. */
function changedRange(before: string, after: string) {
  let p = 0;
  const max = Math.min(before.length, after.length);
  while (p < max && before.charCodeAt(p) === after.charCodeAt(p)) p++;
  const isHigh = (code: number) => code >= 0xd800 && code <= 0xdbff;
  if (p > 0 && p < max + 1 && isHigh(before.charCodeAt(p - 1))) p--;
  let s = 0;
  while (
    s < max - p &&
    before.charCodeAt(before.length - 1 - s) === after.charCodeAt(after.length - 1 - s)
  )
    s++;
  const isLow = (code: number) => code >= 0xdc00 && code <= 0xdfff;
  if (s > 0 && isLow(after.charCodeAt(after.length - s))) s--;
  return { from: p, to: before.length - s, insert: after.slice(p, after.length - s) };
}

/**
 * Replaces the textarea's text with `next` as a minimal edit. While the textarea has focus this goes
 * through `document.execCommand('insertText')`, which keeps the browser's native undo stack (Ctrl/Cmd+Z
 * restores the previous text); without focus, or where `execCommand` is missing or refuses (jsdom),
 * `setRangeText` does the same edit without undo support and an `input` event tells React.
 */
export function replaceText(el: HTMLTextAreaElement, next: EditResult): void {
  const before = el.value;
  const { from, to, insert } = changedRange(before, next.text);
  if (from !== to || insert !== '') {
    let done = false;
    if (document.activeElement === el && typeof document.execCommand === 'function') {
      el.setSelectionRange(from, to);
      try {
        done =
          insert === ''
            ? document.execCommand('delete')
            : document.execCommand('insertText', false, insert);
      } catch {
        done = false;
      }
      if (done && el.value !== next.text) {
        // The browser did something else: undo its edit before the fallback, never apply twice.
        el.value = before;
        done = false;
      }
    }
    if (!done) {
      el.setRangeText(insert, from, to, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  el.setSelectionRange(next.selStart, next.selEnd);
}

/** The shortcut modifier as shown in labels: ⌘ on Apple platforms, otherwise Ctrl+. */
export function modifierName(platform: string): string {
  return /mac|iphone|ipad|ipod/i.test(platform) ? '⌘' : 'Ctrl+';
}

function imageMarkdown(name: string, url: string): string {
  const alt = name
    .replace(/\.[^./\\]+$/, '')
    .replace(/[[\]\\\r\n]/g, ' ')
    .trim();
  const href = url.replace(/[\s()<>]/g, (c) =>
    encodeURIComponent(c).replace(/[()]/g, (p) => (p === '(' ? '%28' : '%29')),
  );
  return `![${alt}](${href})`;
}

/**
 * Markdown source editor: a toolbar above a plain `<textarea>` (so IME, spell check, native undo and
 * Tab all behave as they do anywhere), with a live preview rendered by the lazily loaded parser.
 * Side by side from 720 px of the editor's own width, two tabs below. Use it in a `Field`: the
 * textarea takes the field's `id`.
 */
export function MarkdownEditor({
  value,
  onChange,
  onBlur,
  height = 320,
  maxLength,
  placeholder,
  disabled = false,
  readOnly = false,
  images,
  upload,
  id,
  invalid,
  'aria-labelledby': labelledBy,
  'aria-describedby': describedBy,
  'aria-invalid': ariaInvalid,
  'aria-required': ariaRequired,
}: MarkdownEditorProps) {
  const { t, locale } = useBrume();
  const autoId = useId();
  const baseId = id ?? autoId;
  const rootRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const controllers = useRef(new Set<AbortController>());
  const uploadSeq = useRef(0);
  /** Uploads in flight by placeholder: `undone` (placeholder lost to undo: insert at the caret) or `cancelled`. */
  const inFlight = useRef(
    new Map<string, { undone: boolean; cancelled: boolean; ctl: AbortController }>(),
  );
  /** Every placeholder this instance has written: only these are ever stripped. */
  const made = useRef(new Set<string>());
  const lastInputType = useRef<string | null>(null);
  const editTabRef = useRef<HTMLButtonElement>(null);
  const previewTabRef = useRef<HTMLButtonElement>(null);
  const [modifier] = useState(() =>
    modifierName(typeof navigator === 'undefined' ? '' : (navigator.platform ?? '')),
  );
  const [wide, setWide] = useState(false);
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');
  const [activeTool, setActiveTool] = useState(0);
  const [uploading, setUploading] = useState(0);
  const [imageError, setImageError] = useState<string | null>(null);
  const [previewValue, setPreviewValue] = useState(value);

  const locked = disabled || readOnly;
  const imagesEnabled = Boolean(images && images.accept.length > 0 && upload);
  const isInvalid = Boolean(invalid) || ariaOn(ariaInvalid);

  // Layout from the editor's own width (container queries misbehave in nested stacks).
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => setWide(root.clientWidth >= SIDE_BY_SIDE_MIN_WIDTH);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  // The preview follows the text 150 ms after the last change.
  useEffect(() => {
    const timer = setTimeout(() => setPreviewValue(value), PREVIEW_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);

  // A form focusing the textarea while the narrow layout shows the preview tab: show the edit tab
  // first (a hidden panel cannot take focus).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const show = () => flushSync(() => setTab('edit'));
    root.addEventListener(REVEAL_EVENT, show);
    return () => root.removeEventListener(REVEAL_EVENT, show);
  }, []);

  // An in-flight placeholder missing from the value: lost to undo (the image is still wanted) or
  // deleted, replaced or reset from outside (the upload is cancelled).
  useEffect(() => {
    const type = lastInputType.current;
    lastInputType.current = null;
    for (const [placeholder, entry] of inFlight.current) {
      if (entry.cancelled || entry.undone || value.includes(placeholder)) continue;
      if (type === 'historyUndo') entry.undone = true;
      else {
        entry.cancelled = true;
        entry.ctl.abort();
      }
    }
  }, [value]);

  // Uploads in flight stop with the editor.
  useEffect(() => {
    const all = controllers.current;
    return () => {
      for (const c of all) c.abort();
      all.clear();
    };
  }, []);

  const apply = useCallback(
    (action: MarkdownAction) => {
      const el = textRef.current;
      if (!el || locked || composing.current) return;
      el.focus();
      replaceText(
        el,
        applyAction(action, el.value, el.selectionStart, el.selectionEnd, {
          placeholder: t('markdown.placeholder'),
        }),
      );
    },
    [locked, t],
  );

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Never during an IME composition (keyCode 229 is the legacy signal), never on Tab.
    if (e.nativeEvent.isComposing || composing.current || e.keyCode === 229) return;
    if (locked) return;
    // Cmd on Apple platforms, Ctrl elsewhere: Ctrl+B/I/K on a Mac stay the textarea's own.
    const mod = modifier === '⌘' ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    if (mod && !e.altKey && !e.shiftKey) {
      const action = SHORTCUTS[e.key.toLowerCase()];
      if (action) {
        e.preventDefault();
        apply(action);
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const el = e.currentTarget;
      const next = continueList(el.value, el.selectionStart, el.selectionEnd);
      if (next) {
        e.preventDefault();
        replaceText(el, next);
      }
    }
  };

  const validateImage = (file: File): string | null => {
    if (!images) return null;
    if (!accepts(images.accept, file))
      return t('upload.type', { types: formatTypes(images.accept, locale) });
    if (file.size > images.maxSize)
      return t('upload.size', { max: formatLimit(images.maxSize, locale) });
    return null;
  };

  const settle = (placeholderText: string, replacement: string, undone = false) => {
    const el = textRef.current;
    if (!el) return;
    const at = el.value.indexOf(placeholderText);
    if (at === -1) {
      // Lost through undo: the stored image is still inserted at the caret. Any other loss cancelled it.
      if (!undone || replacement === '') return;
      const caret = el.selectionEnd;
      replaceText(el, {
        text: el.value.slice(0, caret) + replacement + el.value.slice(caret),
        selStart: caret + replacement.length,
        selEnd: caret + replacement.length,
      });
      return;
    }
    const next = el.value.slice(0, at) + replacement + el.value.slice(at + placeholderText.length);
    const delta = replacement.length - placeholderText.length;
    const shift = (pos: number) =>
      pos >= at + placeholderText.length ? pos + delta : pos > at ? at + replacement.length : pos;
    replaceText(el, {
      text: next,
      selStart: shift(el.selectionStart),
      selEnd: shift(el.selectionEnd),
    });
  };

  /**
   * Undo can bring back a `![上傳中… n]()` whose upload has finished: drop every placeholder that
   * is not in flight, through the same edit path as any other change so the form follows.
   */
  const stripStalePlaceholders = () => {
    const el = textRef.current;
    if (!el || el.readOnly) return;
    const prefix = `![${t('upload.uploading')} `;
    if (!el.value.includes(prefix)) return;
    const pattern = new RegExp(
      `${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\d+\\]\\(\\)`,
      'g',
    );
    const stripped: [number, number][] = [];
    const text = el.value.replace(pattern, (m, offset: number) => {
      if (!made.current.has(m) || inFlight.current.has(m)) return m;
      stripped.push([offset, m.length]);
      return '';
    });
    if (text === el.value) return;
    const move = (pos: number) =>
      pos -
      stripped.reduce((sum, [from, length]) => sum + Math.min(length, Math.max(0, pos - from)), 0);
    replaceText(el, { text, selStart: move(el.selectionStart), selEnd: move(el.selectionEnd) });
  };

  const uploadImage = async (file: File) => {
    const el = textRef.current;
    if (!el || !upload) return;
    const rejected = validateImage(file);
    if (rejected) {
      setImageError(rejected);
      return;
    }
    setImageError(null);
    // Unique per upload, so a finished or failed upload only ever touches its own placeholder.
    const placeholderText = `![${t('upload.uploading')} ${++uploadSeq.current}]()`;
    if (document.activeElement !== el) {
      // The toolbar button holds focus: take it back (keeping the caret) so execCommand, and with
      // it native undo, is used for the insert.
      const { selectionStart, selectionEnd } = el;
      el.focus();
      el.setSelectionRange(selectionStart, selectionEnd);
    }
    const at = el.selectionEnd;
    replaceText(el, {
      text: el.value.slice(0, at) + placeholderText + el.value.slice(at),
      selStart: at + placeholderText.length,
      selEnd: at + placeholderText.length,
    });
    const controller = new AbortController();
    made.current.add(placeholderText);
    controllers.current.add(controller);
    setUploading((n) => n + 1);
    const entry = { undone: false, cancelled: false, ctl: controller };
    inFlight.current.set(placeholderText, entry);
    let result: RichTextUploadResult;
    try {
      result = await upload(file, controller.signal);
    } catch {
      result = { ok: false, message: t('upload.failed') };
    }
    controllers.current.delete(controller);
    inFlight.current.delete(placeholderText);
    if (entry.cancelled) {
      setUploading((n) => Math.max(0, n - 1));
      return; // the user removed the placeholder: nothing to insert, nothing to report
    }
    if (controller.signal.aborted) return; // unmounted: nothing to update
    setUploading((n) => Math.max(0, n - 1));
    // The URL becomes an <img src>: relative, http: or https: only.
    if (result.ok && (!result.url || !isSafeHref(result.url)))
      result = { ok: false, message: t('upload.failed') };
    if (result.ok) {
      settle(placeholderText, imageMarkdown(result.name ?? file.name, result.url), entry.undone);
    } else {
      settle(placeholderText, '');
      setImageError(result.message || t('upload.failed'));
    }
    stripStalePlaceholders();
  };

  const addFiles = (files: File[]) => {
    for (const file of files) void uploadImage(file);
  };

  const imageFiles = (list: FileList | null | undefined): File[] =>
    Array.from(list ?? []).filter((f) => f.type.toLowerCase().startsWith('image/'));

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!imagesEnabled || locked) return;
    // Word and Excel put text and a picture of it on the clipboard: the text paste wins.
    if (e.clipboardData?.types.includes('text/plain')) return;
    const files = imageFiles(e.clipboardData?.files);
    if (files.length === 0) return;
    e.preventDefault();
    addFiles(files);
  };

  /** A dragged file must never reach the browser's default (open it, replacing the page). */
  const onDragOver = (e: DragEvent<HTMLElement>) => {
    if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
  };
  const onDrop = (e: DragEvent<HTMLElement>) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    if (!imagesEnabled || locked) return;
    const files = imageFiles(e.dataTransfer.files);
    if (files.length > 0) addFiles(files);
  };

  const onToolbarKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const count = TOOLS.length + (imagesEnabled ? 1 : 0);
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = (activeTool + 1) % count;
    else if (e.key === 'ArrowLeft') next = (activeTool - 1 + count) % count;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = count - 1;
    if (next === null) return;
    e.preventDefault();
    setActiveTool(next);
    e.currentTarget.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  };

  const count = codePoints(value);
  const showCounter = maxLength !== undefined && count >= maxLength * COUNTER_FROM;
  const overLimit = maxLength !== undefined && count > maxLength;
  const counterId = `${baseId}-count`;
  const errorId = `${baseId}-image-error`;
  const describedIds =
    [describedBy, showCounter ? counterId : null, imageError ? errorId : null]
      .filter(Boolean)
      .join(' ') || undefined;
  const editId = `${baseId}-tab-edit`;
  const previewId = `${baseId}-tab-preview`;
  const editPanelId = `${baseId}-panel-edit`;
  const previewPanelId = `${baseId}-panel-preview`;
  const showEdit = wide || tab === 'edit';
  const showPreview = wide || tab === 'preview';

  /** A tab panel when tabbed, a named group when side by side. */
  const panelProps = (tabId: string, name: string) =>
    wide ? { role: 'group', 'aria-label': name } : { role: 'tabpanel', 'aria-labelledby': tabId };

  const tabClass = (active: boolean) =>
    cn(
      'br:relative br:inline-flex br:h-10 br:items-center br:border-b-2 br:px-3 br:text-sm br:font-semibold br:whitespace-nowrap br:transition-colors br:duration-fast br:ease-out br:hover:text-text',
      active ? 'br:border-accent br:text-text' : 'br:border-transparent br:text-text-muted',
      FOCUS_RING,
      'br:focus-visible:-outline-offset-2',
    );

  const onTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === 'Home' || e.key === 'ArrowLeft' ? 'edit' : 'preview';
    setTab(next);
    (next === 'edit' ? editTabRef : previewTabRef).current?.focus();
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a drop target for image files, not an interaction of its own.
    <div
      ref={rootRef}
      data-disabled={disabled ? '' : undefined}
      data-uploading={uploading > 0 ? String(uploading) : undefined}
      aria-busy={uploading > 0 || undefined}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className="br-markdown-editor br:w-full"
    >
      {wide ? null : (
        <div
          role="tablist"
          aria-label={t('markdown.tabs')}
          onKeyDown={onTabKeyDown}
          className="br:mb-2 br:flex br:border-b br:border-border"
        >
          <button
            type="button"
            role="tab"
            ref={editTabRef}
            id={editId}
            aria-selected={tab === 'edit'}
            aria-controls={editPanelId}
            tabIndex={tab === 'edit' ? 0 : -1}
            onClick={() => setTab('edit')}
            className={tabClass(tab === 'edit')}
          >
            {t('markdown.edit')}
          </button>
          <button
            type="button"
            role="tab"
            ref={previewTabRef}
            id={previewId}
            aria-selected={tab === 'preview'}
            aria-controls={previewPanelId}
            tabIndex={tab === 'preview' ? 0 : -1}
            onClick={() => setTab('preview')}
            className={tabClass(tab === 'preview')}
          >
            {t('markdown.preview')}
          </button>
        </div>
      )}
      <div className={cn('br:grid br:gap-4', wide && 'br:grid-cols-2')}>
        <div
          id={editPanelId}
          {...panelProps(editId, t('markdown.edit'))}
          hidden={!showEdit}
          className="br:grid br:min-w-0 br:gap-2"
        >
          <div
            role="toolbar"
            aria-label={t('markdown.toolbar')}
            aria-controls={baseId}
            onKeyDown={onToolbarKeyDown}
            className="br:flex br:flex-wrap br:items-center br:gap-0.5"
          >
            {TOOLS.map(({ action, icon, shortcut }, i) => (
              <IconButton
                key={action}
                icon={icon}
                size="sm"
                label={
                  shortcut
                    ? `${t(`markdown.${action}`)} (${modifier}${shortcut})`
                    : t(`markdown.${action}`)
                }
                disabled={locked}
                tabIndex={i === activeTool ? 0 : -1}
                onFocus={() => setActiveTool(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => apply(action)}
              />
            ))}
            {imagesEnabled ? (
              <>
                <IconButton
                  icon={ImagePlus}
                  size="sm"
                  label={t('markdown.image')}
                  disabled={locked}
                  tabIndex={activeTool === TOOLS.length ? 0 : -1}
                  onFocus={() => setActiveTool(TOOLS.length)}
                  onClick={() => fileRef.current?.click()}
                />
                <input
                  ref={fileRef}
                  type="file"
                  hidden
                  tabIndex={-1}
                  aria-hidden="true"
                  accept={images?.accept.join(',')}
                  multiple
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    e.target.value = '';
                    addFiles(files);
                  }}
                />
              </>
            ) : null}
          </div>
          <Textarea
            ref={textRef}
            id={baseId}
            value={value}
            placeholder={placeholder}
            disabled={disabled}
            readOnly={readOnly}
            invalid={isInvalid}
            aria-labelledby={labelledBy}
            aria-describedby={describedIds}
            aria-required={ariaRequired}
            spellCheck={false}
            style={{ height }}
            className="br:resize-y br:font-mono br:text-[13px]"
            onChange={(e) => {
              lastInputType.current = (e.nativeEvent as InputEvent).inputType ?? null;
              onChange(e.target.value);
            }}
            onBlur={() => {
              stripStalePlaceholders();
              onBlur?.();
            }}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={() => {
              composing.current = false;
            }}
          />
          {imageError ? (
            <p id={errorId} role="alert" className="br:text-sm br:text-danger">
              {imageError}
            </p>
          ) : null}
          {showCounter ? (
            <p
              id={counterId}
              data-over={overLimit ? '' : undefined}
              className={cn(
                'br:text-end br:text-xs',
                overLimit ? 'br:text-danger' : 'br:text-text-muted',
              )}
            >
              {t('markdown.counter', { count, max: maxLength as number })}
            </p>
          ) : null}
        </div>
        <div
          id={previewPanelId}
          {...panelProps(previewId, t('markdown.preview'))}
          hidden={!showPreview}
          style={{ height: wide ? height + 36 : height }}
          className="br:min-w-0 br:overflow-y-auto br:rounded-input br:border br:border-border br:bg-surface br:p-3"
        >
          {showPreview ? <MarkdownContent value={previewValue} /> : null}
        </div>
      </div>
    </div>
  );
}
