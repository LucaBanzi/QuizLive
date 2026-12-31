import { useMemo } from 'react';
import type { LeaderboardEntryDto } from '../api/types';

// ====================================================================
//  QUANTO POSSONO RIMPICCIOLIRSI LE RIGHE per far stare piu' tavoli sullo schermo.
//  1 = grandezza normale, 0.5 = meta'. Se anche cosi' non ci stanno tutti,
//  i tavoli in fondo alla lista vengono tagliati.
// ====================================================================
export const MIN_SCALE = 0.55;

// Misure in em dello stage 16:9 del Display (1em = 1% della larghezza: stage = 100em x 56.25em).
const AREA_H = 44;      // altezza disponibile per la lista (sotto il titolo)
const HI_H = 5.8;       // altezza delle righe evidenziate (gradini 1, 2 e 3), a grandezza normale
const NORM_H = 3.9;     // altezza delle altre righe, a grandezza normale
const GAP = 0.6;
const HI_FLOOR = 0.8;   // le righe evidenziate si rimpiccioliscono meno delle altre, per restare in risalto
const MEDAL = ['#ffd23f', '#c9cfdc', '#cd8b4a']; // oro, argento, bronzo
const COLLATOR = new Intl.Collator('it', { sensitivity: 'accent' });

export interface FinalRow extends LeaderboardEntryDto { place: number; highlight: boolean }

/**
 * Tutti i tavoli: punteggio decrescente, a parita' ordine alfabetico italiano.
 * `place` e' il gradino del podio (stesso punteggio = stesso numero: 1, 1, 2, 3, 3...).
 * Sono evidenziati i tavoli sui gradini 1, 2 e 3 che hanno almeno 1 punto.
 */
export function rankAll(entries: LeaderboardEntryDto[]): FinalRow[] {
  const sorted = [...entries].sort(
    (a, b) => b.score - a.score || COLLATOR.compare(a.nickname, b.nickname) || a.tableNumber - b.tableNumber,
  );
  let place = 0;
  let prev: number | null = null;
  return sorted.map((e) => {
    if (e.score !== prev) { place++; prev = e.score; }
    return { ...e, place, highlight: place <= 3 && e.score > 0 };
  });
}

const heightAt = (list: FinalRow[], s: number) =>
  list.reduce((sum, r) => sum + (r.highlight ? HI_H * Math.max(s, HI_FLOOR) : NORM_H * s), 0) +
  GAP * s * Math.max(list.length - 1, 0);

/**
 * Sceglie la grandezza delle righe: la piu' grande possibile (max 1) che fa stare tutti i tavoli;
 * se nemmeno a MIN_SCALE ci stanno tutti, si fermano alle prime righe che ci stanno.
 */
export function fitRows(rows: FinalRow[]): { visible: FinalRow[]; scale: number } {
  if (heightAt(rows, 1) <= AREA_H) return { visible: rows, scale: 1 };
  if (heightAt(rows, MIN_SCALE) <= AREA_H) {
    let lo = MIN_SCALE;
    let hi = 1;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (heightAt(rows, mid) <= AREA_H) lo = mid; else hi = mid;
    }
    return { visible: rows, scale: lo };
  }
  const visible: FinalRow[] = [];
  for (const r of rows) {
    if (heightAt([...visible, r], MIN_SCALE) > AREA_H) break;
    visible.push(r);
  }
  return { visible, scale: MIN_SCALE };
}

/** Schermata finale: elenco di tutti i tavoli in ordine di arrivo, gradini 1-3 evidenziati, righe che si rimpiccioliscono se servono. */
export default function FinalRankingView({ entries }: { entries: LeaderboardEntryDto[] }) {
  const rows = useMemo(() => rankAll(entries), [entries]);
  const { visible, scale } = useMemo(() => fitRows(rows), [rows]);

  return (
    <div className="absolute inset-0 p-[3em]">
      <h2 className="text-center text-[4.2em] font-extrabold leading-none tracking-tight text-chalk">Classifica finale</h2>

      {rows.length === 0 ? (
        <p className="mt-[6em] text-center text-[3em] text-mute">Nessun tavolo ha partecipato</p>
      ) : (
        <div className="pop absolute inset-x-[3em] flex flex-col" style={{ top: '9em', gap: `${GAP * scale}em` }}>
          {visible.map((e) => {
            const color = e.highlight ? MEDAL[e.place - 1] : undefined;
            const rs = e.highlight ? Math.max(scale, HI_FLOOR) : scale;   // le misure interne sono in em della riga: scalano da sole
            return (
              <div
                key={e.teamId}
                className="flex items-center gap-[1.2em] rounded-[0.8em] bg-panel px-[1.4em]"
                style={{
                  fontSize: `${rs}em`,
                  height: `${e.highlight ? HI_H : NORM_H}em`,
                  ...(color ? { backgroundColor: `${color}2e`, borderLeft: `0.6em solid ${color}` } : {}),
                }}
              >
                <span className="w-[2.2em] text-center font-extrabold leading-none"
                  style={{ fontSize: `${e.highlight ? 3.4 : 2.4}em`, color }}>
                  <span className={color ? '' : 'text-chalk'}>{e.place}</span>
                </span>
                <span className="min-w-0 flex-1 truncate font-bold leading-none" style={{ fontSize: `${e.highlight ? 3.1 : 2.3}em` }}>{e.nickname}</span>
                <span className="leading-none text-mute" style={{ fontSize: `${e.highlight ? 1.9 : 1.6}em` }}>Tav. {e.tableNumber}</span>
                <span className="w-[3.2em] text-right font-extrabold leading-none"
                  style={{ fontSize: `${e.highlight ? 3.3 : 2.4}em`, color }}>{e.score}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}