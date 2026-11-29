import { Field, MarkdownEditor, MarkdownView } from '@brume-ui/brume-react';
import type { FieldProps } from '../contract';
import { MARKDOWN_MAX_LENGTH, normalizeMarkdownText } from '../markdown-value';
import { useImageUpload } from './image-upload';

type MarkdownDef = Extract<FieldProps['def'], { type: 'markdown' }>;

export function MarkdownField(props: FieldProps) {
  const { value, errors, id, uploadUrl } = props;
  const upload = useImageUpload(props);
  if (props.def.type !== 'markdown') return null;
  const def: MarkdownDef = props.def;
  const text = typeof value === 'string' ? value : null;
  const caption = {
    label: def.label,
    description: def.help,
    error: errors['']?.[0],
    required: def.required,
  };
  if (props.readOnly) {
    return (
      <Field {...caption}>
        <MarkdownView value={text} id={id} aria-describedby={props.describedBy} />
      </Field>
    );
  }
  const images = def.images?.accept.length ? def.images : undefined;
  const canUpload = Boolean(images && uploadUrl);
  return (
    <Field {...caption}>
      <MarkdownEditor
        id={id}
        value={text ?? ''}
        // Only an empty box is null; whitespace the user is typing stays until submit.
        onChange={(next) => props.onChange(next === '' ? null : normalizeMarkdownText(next))}
        onBlur={props.onBlur}
        height={def.height}
        maxLength={def.maxLength ?? MARKDOWN_MAX_LENGTH}
        placeholder={def.placeholder}
        disabled={props.disabled}
        invalid={props.invalid}
        aria-describedby={props.describedBy}
        {...(canUpload ? { images, upload } : {})}
      />
    </Field>
  );
}
