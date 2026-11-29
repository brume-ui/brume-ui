import { Field, RichTextEditor, RichTextView } from '@brume-ui/brume-react';
import type { FieldProps } from '../contract';
import { useImageUpload } from './image-upload';

type RichTextDef = Extract<FieldProps['def'], { type: 'richText' }>;

export function RichTextField(props: FieldProps) {
  const { value, errors, id, uploadUrl } = props;
  const upload = useImageUpload(props);
  if (props.def.type !== 'richText') return null;
  const def: RichTextDef = props.def;
  const html = typeof value === 'string' ? value : null;
  const caption = {
    label: def.label,
    description: def.help,
    error: errors['']?.[0],
    required: def.required,
  };
  if (props.readOnly) {
    return (
      <Field {...caption} group>
        <RichTextView
          html={html}
          contentCss={def.contentCss}
          maxHeight={def.height}
          label={def.label}
        />
      </Field>
    );
  }
  const images = def.images?.accept.length ? def.images : undefined;
  const canUpload = Boolean(images && uploadUrl);
  return (
    <Field {...caption} group>
      <RichTextEditor
        id={id}
        label={def.label}
        value={html}
        onChange={props.onChange}
        onBlur={props.onBlur}
        height={def.height}
        contentCss={def.contentCss}
        placeholder={def.placeholder}
        disabled={props.disabled}
        invalid={props.invalid}
        aria-describedby={props.describedBy}
        {...(canUpload ? { images, upload } : {})}
      />
    </Field>
  );
}
