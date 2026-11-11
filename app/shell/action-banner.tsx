/** Erro e aviso de sucesso de uma ação, na mesma marcação de antes. */
export function ActionBanner({
  error,
  notice,
}: {
  error: string;
  notice: string;
}) {
  return (
    <>
      {error && (
        <p className="family-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="family-notice" role="status">
          {notice}
        </p>
      )}
    </>
  );
}
