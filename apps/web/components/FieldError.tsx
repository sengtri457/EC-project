export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 font-mono text-[11px] text-ctrl-red">
      {message}
    </p>
  );
}

// Links an input to its FieldError so the message is announced with the field.
export function fieldErrorProps(errorId: string, message?: string) {
  return {
    "aria-invalid": Boolean(message),
    "aria-describedby": message ? errorId : undefined,
  };
}
