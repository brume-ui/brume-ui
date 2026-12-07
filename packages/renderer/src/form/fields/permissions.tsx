import { Field, PermissionMatrix } from '@brume-ui/brume-react';
import type { FieldProps } from '../contract';

/** The `permissions` field: a wire value of `string[]` (permission names), edited as a matrix. */
export function PermissionsField(props: FieldProps) {
  const { def, value, id, errors, describedBy, invalid, disabled, readOnly, onChange } = props;
  if (def.type !== 'permissions') return null;
  const names = Array.isArray(value)
    ? value.filter((name): name is string => typeof name === 'string')
    : [];
  return (
    <Field
      label={def.label}
      description={def.help}
      error={errors['']?.[0]}
      required={def.required}
      group
    >
      <PermissionMatrix
        id={id}
        catalog={def.catalog}
        locked={def.locked}
        value={names}
        onChange={onChange}
        disabled={disabled}
        readOnly={readOnly}
        invalid={invalid}
        aria-describedby={describedBy}
      />
    </Field>
  );
}
