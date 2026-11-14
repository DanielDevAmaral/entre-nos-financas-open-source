export function FieldError({ id, text }: { id: string; text?: string }) {
  return text ? (
    <p className="family-error" id={id} role="alert">
      {text}
    </p>
  ) : null;
}
