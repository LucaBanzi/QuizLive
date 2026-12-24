import { useEffect, useMemo, useState } from 'react';
import type { CorrectTableDto } from '../api/types';

interface Props { tables: CorrectTableDto[] }

// Misure in em dello stage 16:9 del Display (1em = 1% della larghezza, stage = 100em × 56.25em).
const AREA_W = 93.6;      // larghezza utile della griglia
const AREA_H = 42.5;      // altezza utile della griglia (sotto il titolo, sopra l'indicatore di pagina)
const GAP = 1;
const MIN_H = 4.6;        // altezza minima di una scheda: sotto questa soglia il testo non è più leggibile
const MAX_H = 7;          // altezza massima: con pochi tavoli le schede non diventano enormi
const MAX_COLS = 4;
const SINGLE_COL_W = 60;  // larghezza dell'elenco a colonna singola
const PAGE_MS = 8000;     // durata di ogni pagina quando i tavoli non entrano tutti

interface Layout { cols: number; rows: number; perPage: number; pages: number; cardH: number }

/**
 * Sceglie il minimo numero di colonne (1..4) per cui TUTTI i tavoli entrano in una schermata con schede
 * leggibili. Se non bastano nemmeno 4 colonne si impagina: stessa griglia, pagine a rotazione.
 */
export function computeLayout(n: number): Layout {
  const rowsFor = (cols: number) => Math.ceil(n / cols);
  const heightFor = (rows: number) => (AREA_H - GAP * (rows - 1)) / rows;

  for (let cols = 1; cols <= MAX_COLS; cols++) {
    const rows = rowsFor(cols);
    if (heightFor(rows) >= MIN_H) {
      return { cols, rows, perPage: n, pages: 1, cardH: Math.min(MAX_H, heightFor(rows)) };
    }
  }
  const rows = Math.max(1, Math.floor((AREA_H + GAP) / (MIN_H + GAP)));
  const perPage = rows * MAX_COLS;
  return { cols: MAX_COLS, rows, perPage, pages: Math.ceil(n / perPage), cardH: Math.min(MAX_H, heightFor(rows)) };
}

/** Display: tutti i tavoli che hanno risposto correttamente (numero, nome tavolo, portavoce). Ordine per numero crescente. */
export default function CorrectTablesView({ tables }: Props) {
  const sorted = useMemo(
    () => [...tables].sort((a, b) => a.tableNumber - b.tableNumber || a.nickname.localeCompare(b.nickname)),
    [tables],
  );
  const key = sorted.map((t) => `${t.tableNumber}:${t.nickname}`).join('|');
  const layout = useMemo(() => computeLayout(sorted.length), [sorted.length]);
  const [page, setPage] = useState(0);

  useEffect(() => setPage(0), [key]);
  useEffect(() => {
    if (layout.pages < 2) return;
    const id = setInterval(() => setPage((p) => (p + 1) % layout.pages), PAGE_MS);
    return () => clearInterval(id);
  }, [layout.pages]);

  if (sorted.length === 0) {
    return (
      <div className="absolute inset-0 flex items-center justify-center p-[4em] text-center">
        <p className="pop text-[4.6em] font-extrabold leading-tight text-chalk">Nessun tavolo ha risposto correttamente!</p>
      </div>
    );
  }

  const current = Math.min(page, layout.pages - 1);
  const visible = sorted.slice(current * layout.perPage, (current + 1) * layout.perPage);
  const rowsUsed = layout.pages > 1 ? layout.rows : Math.ceil(visible.length / layout.cols);
  const h = layout.cardH;

  return (
    <div className="absolute inset-0">
      <h2 className="absolute left-[1em] top-[1.0em] text-[4.2em] font-extrabold leading-none tracking-tight text-chalk">
        Hanno risposto correttamente
      </h2>

      <div className="absolute left-[3.2em] right-[3.2em] flex items-center" style={{ top: '9.2em', height: `${AREA_H}em` }}>
        <div
          key={current}
          className="pop mx-auto grid"
          style={{
            width: layout.cols === 1 ? `${SINGLE_COL_W}em` : '100%',
            gridAutoFlow: 'column',                                   // ordine crescente lungo le colonne
            gridTemplateRows: `repeat(${rowsUsed}, ${h}em)`,
            gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`,
            gap: `${GAP}em`,
          }}
        >
          {visible.map((t) => (
            <div key={`${t.tableNumber}:${t.nickname}`} className="flex min-w-0 items-center gap-[0.9em] overflow-hidden rounded-[0.8em] bg-panel px-[0.8em]">
              <div
                className="flex shrink-0 items-center justify-center rounded-[0.5em] bg-chalk font-extrabold leading-none text-paper"
                style={{ width: `${h * 0.74}em`, height: `${h * 0.74}em`, fontSize: `${h * 0.4}em` }}
              >
                {t.tableNumber}
              </div>
              <div className="min-w-0 flex-1 leading-[1.1]">
                <p className="line-clamp-2 font-bold" style={{ fontSize: `${h * 0.3}em` }}>{t.nickname}</p>
                <p className="mt-[0.15em] truncate text-mute" style={{ fontSize: `${h * 0.22}em` }}>{t.spokespersonName}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {layout.pages > 1 && (
        <p className="absolute inset-x-0 bottom-[1.4em] text-center text-[1.8em] text-mute">
          Pagina {current + 1} di {layout.pages}
        </p>
      )}
    </div>
  );
}
