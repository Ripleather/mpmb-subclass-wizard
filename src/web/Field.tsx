import type { ComponentChildren } from 'preact';
import { useId } from 'preact/hooks';

/** A labelled form control with an optional hint underneath the label. */
export function Field({ label, hint, grow, children }: { label: string; hint?: string; grow?: boolean; children: (id: string, hintId?: string) => ComponentChildren }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div class={grow ? 'field grow' : 'field'}>
      <label for={id}>{label}</label>
      {hint && (
        <span class="hint" id={hintId}>
          {hint}
        </span>
      )}
      {children(id, hintId)}
    </div>
  );
}
