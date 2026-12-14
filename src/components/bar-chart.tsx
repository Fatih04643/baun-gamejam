/**
 * Sunucuda çizilen yatay çubuk grafik (JavaScript gerektirmez). Ekran okuyucular için aynı veri
 * görünmez bir tablo olarak da verilir; renk tek başına bilgi taşımaz (değer her çubuğun yanında yazar).
 */
export function BarChart({
  title,
  data,
  unit = "",
  format = (v: number) => v.toLocaleString("tr-TR"),
}: {
  title: string;
  data: Array<{ label: string; value: number; secondary?: number }>;
  unit?: string;
  format?: (value: number) => string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure className="space-y-2">
      <figcaption className="text-sm font-medium">{title}</figcaption>
      {data.length === 0 ? (
        <p className="text-sm text-muted">Veri yok.</p>
      ) : (
        <ul className="space-y-1.5" aria-hidden="true">
          {data.map((d) => (
            <li key={d.label} className="grid grid-cols-[minmax(6rem,12rem)_1fr_auto] items-center gap-2 text-sm">
              <span className="truncate text-muted" title={d.label}>{d.label}</span>
              <span className="relative h-4 rounded bg-border/40">
                <span className="absolute inset-y-0 left-0 rounded bg-brand" style={{ width: `${(d.value / max) * 100}%` }} />
                {d.secondary !== undefined && (
                  <span className="absolute inset-y-0 left-0 rounded bg-brand/40" style={{ width: `${(d.secondary / max) * 100}%` }} />
                )}
              </span>
              <span className="tabular-nums">
                {format(d.value)}
                {unit}
                {d.secondary !== undefined ? <span className="text-muted"> / {format(d.secondary)}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.label}>
              <th scope="row">{d.label}</th>
              <td>{format(d.value)}{unit}</td>
              {d.secondary !== undefined && <td>{format(d.secondary)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}
