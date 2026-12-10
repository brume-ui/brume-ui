import { Button, Callout, useBrume } from '@brume-ui/brume-react';
import type { FormDraft } from '@brume-ui/brume-schema';

/** When a draft was saved, as the banner and the replace confirmation show it: 「12/09 14:30」. */
export function draftTime(draft: FormDraft, locale: string): string {
  const saved = new Date(draft.savedAt);
  return Number.isNaN(saved.getTime())
    ? draft.savedAt
    : new Intl.DateTimeFormat(locale, {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(saved);
}

/** 「你在 12/09 14:30 存了一份草稿」 with 繼續填寫 and 捨棄草稿. */
export function DraftBanner({
  draft,
  passwords,
  disabled,
  onResume,
  onDiscard,
}: {
  draft: FormDraft;
  /** The form has password fields, which a draft never keeps. */
  passwords: boolean;
  disabled?: boolean;
  onResume(): void;
  onDiscard(): void;
}) {
  const { t, locale } = useBrume();
  const time = draftTime(draft, locale);
  return (
    <Callout tone="info" title={t('steps.resume.title', { time })}>
      {draft.recordChangedSince ? <p>{t('steps.resume.changed')}</p> : null}
      {passwords ? <p>{t('steps.resume.passwords')}</p> : null}
      <div className="br:mt-1 br:flex br:flex-wrap br:gap-2">
        <Button size="sm" disabled={disabled} onClick={onResume}>
          {t('steps.resume.continue')}
        </Button>
        <Button size="sm" variant="ghost" disabled={disabled} onClick={onDiscard}>
          {t('steps.resume.discard')}
        </Button>
      </div>
    </Callout>
  );
}
