// I tipi di letti.js, per il worker.
export type Letti = { da: number | null; voci: Record<string, number> }
export const CHIAVE_LETTI: string
export function lettiDa(x: unknown): Letti
export function daLeggere(q: object | null, letti: Letti | undefined): [string, number][]
export function nonLetti(q: object | null, letti: Letti | undefined): number
export function segnaLetti(letti: Letti, coppie: [string, number | null][]): Letti
export function segnaVisteInOrca(q: object, letti: Letti): Letti
export function segnaTutti(q: object, letti: Letti): Letti
export function lettiAlGiro(q: object, letti: Letti): Letti
