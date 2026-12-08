export default function Flash({ msg, err }: { msg?: string; err?: string }) {
  return (
    <>
      {msg && <p className="notice ok" role="status">{msg}</p>}
      {err && <p className="notice bad" role="alert">{err}</p>}
    </>
  );
}
