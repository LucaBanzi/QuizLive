import type { LeaderboardEntryDto } from '../api/types';

interface Props { entries: LeaderboardEntryDto[]; perColumn?: number; skip?: number; top?: number }

// ====================================================================
//  QUANTI TAVOLI MOSTRARE NELLA CLASSIFICA GENERALE: cambia solo questo numero
// ====================================================================
export const TOP_TABLES = 5;

const ROW = 5.4;        // em (relativi allo stage)
const MAX_ROWS_EM = 40; // altezza disponibile per le righe: con molte righe la lista si rimpicciolisce per restare sullo schermo
const COLLATOR = new Intl.Collator('it', { sensitivity: 'accent' }); // alfabetico italiano, senza distinguere maiuscole/minuscole

/**
 * Primi `limit` tavoli: esclude i punteggi a 0, ordina per punteggio decrescente e, a parita',
 * alfabeticamente per nickname (ordine solo di visualizzazione).
 * Il numero a sinistra e' il gradino del podio: i tavoli con lo stesso punteggio hanno lo stesso numero
 * e il gradino successivo e' il numero seguente (es. 1, 1, 1, 2, 2 oppure 1, 1, 1, 2, 3).
 */
function topEntries(entries: LeaderboardEntryDto[], limit: number): LeaderboardEntryDto[] {
  const sorted = entries
    .filter((e) => e.score > 0)
    .sort((a, b) => b.score - a.score || COLLATOR.compare(a.nickname, b.nickname) || a.tableNumber - b.tableNumber);

  let place = 0;
  let prevScore: number | null = null;
  return sorted.slice(0, limit).map((e) => {
    if (e.score !== prevScore) { place++; prevScore = e.score; }
    return { ...e, rank: place };
  });
}

/**
 * Classifica animata: le righe scorrono nella nuova posizione.
 * - Classifica generale (skip = 0, oppure `top` impostato): solo i migliori TOP_TABLES tavoli, una sola colonna.
 * - Uso con skip > 0 (schermata finale sotto il podio): comportamento invariato, fino a 2 colonne.
 */
export default function Leaderboard({ entries, perColumn = 10, skip = 0, top }: Props) {
  const limit = top ?? (skip === 0 ? TOP_TABLES : undefined);
  const single = limit != null;
  const list = single ? topEntries(entries, limit) : entries.slice(skip, skip + perColumn * 2);
  const twoCols = !single && list.length > perColumn;
  const rows = single ? list.length : Math.min(perColumn, list.length);
  const fit = single ? Math.min(1, MAX_ROWS_EM / (Math.max(rows, 1) * ROW)) : 1; // con molte righe tutto scala in proporzione

  if (single && list.length === 0)
    return <p className="mt-[1em] text-[2.6em] text-mute">Ancora nessun punteggio</p>;

  return (
    <div className="relative w-full" style={{ height: `${rows * ROW}em`, fontSize: fit === 1 ? undefined : `${fit}em` }}>
      {list.map((e, i) => {
        const col = single ? 0 : Math.floor(i / perColumn);
        const row = single ? i : i % perColumn;
        return (
          <div
            key={e.teamId}
            className="absolute flex items-center gap-[1.2em] rounded-[0.8em] bg-panel px-[1.4em] transition-all duration-700 ease-out"
            style={{
              top: `${row * ROW}em`,
              left: twoCols ? `${col * 51}%` : 0,
              width: twoCols ? '49%' : '100%',
              height: `${ROW - 0.9}em`,
            }}
          >
            <span className="w-[2.2em] text-center text-[2.6em] font-extrabold text-chalk">{e.rank}</span>
            <span className="min-w-0 flex-1 truncate text-[2.4em] font-bold">{e.nickname}</span>
            <span className="text-[1.6em] text-mute">Tav. {e.tableNumber}</span>
            {e.lastQuestionPoints > 0 && <span className="text-[1.8em] font-bold text-ok">+{e.lastQuestionPoints}</span>}
            <span className="w-[3.4em] text-right text-[2.6em] font-extrabold">{e.score}</span>
          </div>
        );
      })}
    </div>
  );
}