import { ArrowLeft, ChevronDown, ChevronRight } from 'lucide-react';
import {
  type AnchorHTMLAttributes,
  type CSSProperties,
  createContext,
  type MouseEventHandler,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { buttonClasses } from '../components/button';
import { Card } from './card';

/** True inside a FormSection card: nested blocks render flat instead of as another card. */
const InFormSection = createContext(false);

/**
 * A titled group of fields. Inside a section card it is a flat sub-group under a hairline, so a
 * card never holds another card; on its own it is a Card.
 */
export function FormBlock({ title, children }: { title?: string; children: ReactNode }) {
  const nested = useContext(InFormSection);
  if (!nested) return <Card title={title}>{children}</Card>;
  return (
    <section className="br:grid br:min-w-0 br:gap-4 br:border-t br:border-border br:pt-5">
      {title ? <h3 className="br:text-sm br:font-medium br:text-text">{title}</h3> : null}
      {children}
    </section>
  );
}
export function FormHeading({
  id,
  children,
  sectionKey,
}: {
  id: string;
  children: ReactNode;
  sectionKey?: string;
}) {
  return (
    <h2
      id={id}
      tabIndex={-1}
      data-form-section={sectionKey}
      className="br:text-[15px] br:leading-6 br:font-semibold br:text-text br:scroll-m-6"
    >
      {children}
    </h2>
  );
}
export function FormDivider({ label }: { label?: string }) {
  return label ? (
    <div className="br:flex br:items-center br:gap-3 br:text-sm br:text-text-muted">
      <hr className="br:flex-1 br:border-border" />
      <span>{label}</span>
      <hr className="br:flex-1 br:border-border" />
    </div>
  ) : (
    <hr className="br:border-border" />
  );
}

/** Semantic section navigation with an accessible validation indicator. */
export function FormSectionLink({
  href,
  current,
  invalid,
  errorLabel,
  onClick,
  children,
}: {
  href: string;
  current: boolean;
  invalid: boolean;
  errorLabel: string;
  onClick: MouseEventHandler<HTMLAnchorElement>;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      aria-current={current ? 'true' : undefined}
      onClick={onClick}
      className="br:flex br:items-center br:gap-2 br:rounded-input br:px-3 br:py-1.5 br:text-sm br:text-text-muted br:hover:text-text br:aria-[current=true]:bg-surface br:aria-[current=true]:font-medium br:aria-[current=true]:text-text br:focus-visible:outline-focus-ring"
    >
      {children}
      {invalid ? (
        <>
          <span aria-hidden="true" className="br:size-2 br:rounded-full br:bg-danger" />
          <span className="br:sr-only">{errorLabel}</span>
        </>
      ) : null}
    </a>
  );
}

/** A semantic card shared by standalone forms and embedded section stacks. */
export function FormSection({
  id,
  title,
  description,
  sectionKey,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  sectionKey?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      aria-describedby={description ? `${id}-description` : undefined}
      className="br:min-w-0 br:grid br:gap-5 br:rounded-card br:border br:border-border br:bg-surface br:max-sm:p-4 br:sm:p-5"
    >
      <div className="br:grid br:gap-0.5">
        <FormHeading id={id} sectionKey={sectionKey}>
          {title}
        </FormHeading>
        {description ? (
          <p id={`${id}-description`} className="br:text-[13px] br:leading-5 br:text-text-muted">
            {description}
          </p>
        ) : null}
      </div>
      <InFormSection.Provider value={true}>{children}</InFormSection.Provider>
    </section>
  );
}

/** Nested object fields (embeds): a labelled fieldset whose fields hang off a left rail. */
export function FormFieldset({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="br:m-0 br:min-w-0 br:border-0 br:p-0">
      <legend className="br:mb-2 br:p-0 br:text-[13px] br:leading-5 br:font-medium br:text-text-label">
        {legend}
      </legend>
      <div className="br:grid br:min-w-0 br:gap-4 br:border-l-2 br:border-border br:pl-4">
        {children}
      </div>
    </fieldset>
  );
}

/**
 * The toaster reads one variable on <html>, so every mounted form reports its own clearance here
 * and the largest wins: a form that unmounts (a modal form closing over a page form, or the old
 * page of a transition) never clears or overwrites the value another form still needs.
 */
const toastClearances = new Map<object, number>();
function syncToastClearance() {
  const style = document.documentElement.style;
  if (toastClearances.size === 0) style.removeProperty('--br-toast-clearance');
  else style.setProperty('--br-toast-clearance', `${Math.max(...toastClearances.values())}px`);
}

/** Footer clearance tracks wrapping, zoom and localization rather than assuming a fixed height. */
export function FormPageContent({
  children,
  actions,
}: {
  children: ReactNode;
  actions: ReactNode;
}) {
  const footer = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(96);
  // An object, not useId: separate React roots hand out the same ids.
  const [key] = useState(() => ({}));
  useLayoutEffect(() => {
    toastClearances.set(key, height + 24);
    syncToastClearance();
    return () => {
      toastClearances.delete(key);
      syncToastClearance();
    };
  }, [key, height]);
  useLayoutEffect(() => {
    const element = footer.current;
    if (!element) return;
    const measure = () => setHeight(element.getBoundingClientRect().height || 96);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      data-form-content=""
      className="br:min-w-0 br:w-full br:max-w-[880px] br:flex-1"
      style={{ '--br-form-footer-clearance': `${height + 24}px` } as CSSProperties}
    >
      <div data-form-action-clearance="" style={{ paddingBottom: height + 24 }}>
        {children}
      </div>
      <div ref={footer} className="br:sticky br:bottom-3 br:z-10">
        {actions}
      </div>
    </div>
  );
}

export function FormBackLink(props: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'className'>) {
  return (
    <a {...props} className={buttonClasses('ghost')}>
      <ArrowLeft aria-hidden="true" className="br:size-4" />
      <span>{props.children}</span>
    </a>
  );
}

/** Composite fields stay one semantic group, with a compact first column and a full-width final row. */
export function CompositeField({
  label,
  id,
  description,
  error,
  disabled,
  compact,
  middle,
  trailing,
  children,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
}: {
  label: string;
  id: string;
  description?: string;
  error?: string;
  disabled?: boolean;
  compact: ReactNode;
  middle: ReactNode;
  trailing: ReactNode;
  children: ReactNode;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}) {
  const descriptions =
    [describedBy, description ? `${id}-help` : undefined, error ? `${id}-error` : undefined]
      .filter(Boolean)
      .join(' ') || undefined;
  return (
    <fieldset
      id={id}
      disabled={disabled}
      aria-describedby={descriptions}
      aria-invalid={invalid || !!error || undefined}
      className="br:min-w-0 br:m-0 br:border-0 br:p-0 br:@container"
    >
      <legend className="br:mb-2 br:p-0 br:text-[13px] br:leading-5 br:font-medium br:text-text-label">
        {label}
      </legend>
      {description ? (
        <p id={`${id}-help`} className="br:mb-2 br:text-[13px] br:text-text-muted">
          {description}
        </p>
      ) : null}
      <div className="br:grid br:gap-4 br:border-l-2 br:border-border br:pl-4 br:@max-[480px]:grid-cols-1 br:@min-[480px]:grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="br:min-w-0">{compact}</div>
        <div className="br:min-w-0">{middle}</div>
        <div className="br:min-w-0">{trailing}</div>
        <div className="br:min-w-0 br:col-span-full">{children}</div>
      </div>
      {error ? (
        <p id={`${id}-error`} className="br:mt-2 br:text-[13px] br:text-danger">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * A quiet disclosure group between a block and a fieldset. Children stay mounted while collapsed
 * (hidden, so they keep their values and stay findable, but are neither focusable nor announced).
 * `openSignal` is a re-trigger: every change of its value opens the group (a failed submit, a jump
 * to a field inside), however often the user collapsed it in between; the value itself means
 * nothing and the initial one opens nothing.
 */
export function FormCollapsible({
  id,
  title,
  defaultCollapsed = false,
  openSignal = 0,
  children,
}: {
  id: string;
  title: string;
  defaultCollapsed?: boolean;
  openSignal?: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(!defaultCollapsed);
  const [seenSignal, setSeenSignal] = useState(openSignal);
  if (openSignal !== seenSignal) {
    setSeenSignal(openSignal);
    setOpen(true);
  }
  const regionId = `${id}-region`;
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div data-form-collapsible={id} className="br:grid br:min-w-0 br:gap-3">
      <button
        type="button"
        id={`${id}-trigger`}
        aria-expanded={open}
        aria-controls={regionId}
        onClick={() => setOpen(!open)}
        className="br:flex br:w-full br:items-center br:gap-1.5 br:rounded-input br:border-b br:border-border br:px-1 br:py-1.5 br:text-left br:text-sm br:font-medium br:text-text br:hover:bg-surface br:focus-visible:outline-focus-ring"
      >
        <Chevron aria-hidden="true" className="br:size-4 br:shrink-0 br:text-text-muted" />
        <span className="br:min-w-0">{title}</span>
      </button>
      <div id={regionId} hidden={!open} className="br:grid br:min-w-0 br:gap-4">
        {children}
      </div>
    </div>
  );
}
