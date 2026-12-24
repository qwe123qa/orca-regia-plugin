// I due avvisi che la Regia manda da sola: quello che aspetta chi usa il pannello da troppo tempo, e i giri di
// un'automazione che non riescono. Qui è tutto puro: lo storage lo legge e lo scrive il worker, prima di avvisare, così
// un avviso parte una volta sola anche se il worker riparte.
import { chiaveServer, corto, type GiroFallito } from './norma'
import { NOME } from './opzioni'
import type { Attesa, LinguaPannello, Quadro } from './protocol'
import { parole } from './testi'

const oggetto = (x: unknown): x is Record<string, any> => Boolean(x) && typeof x === 'object' && !Array.isArray(x)
const tempo = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
type Avviso = { title: string; body: string }
/** Quante righe in un avviso: il sistema taglia il resto. */
const RIGHE = 3
const conResto = (righe: string[], altre: (n: number) => string): string => [...righe.slice(0, RIGHE), ...(righe.length > RIGHE ? [altre(righe.length - RIGHE)] : [])].join('\n')

// ---------- quello che aspetta da troppo ----------

/** Dopo quanti minuti ricordare che qualcosa aspetta: le scelte del riquadro «[ prefs ]». 0: mai. */
export const MINUTI_SOLLECITO = [10, 30, 60, 0] as const
export const MINUTI_PREDEFINITI = 30
export const minutiSollecitoDa = (x: unknown): number | null => (MINUTI_SOLLECITO.some((m) => m === x) ? (x as number) : null)

/** Per chiave di un'attesa: da quando aspetta, e se è già stato detto. */
export type Solleciti = Record<string, { dal: number; avvisata: boolean }>
const MASSIMO_SOLLECITI = 400
/** L'ora di un'attesa può spostarsi di poco da una lettura all'altra; più di così, è un'attesa nuova. */
const STESSA_ATTESA_MS = 2 * 60_000

export function sollecitiDa(x: unknown): Solleciti {
  if (!oggetto(x)) return {}
  return Object.fromEntries(Object.entries(x).filter(([, v]) => oggetto(v) && tempo(v.dal)).slice(0, MASSIMO_SOLLECITI).map(([k, v]) => [k, { dal: v.dal, avvisata: v.avvisata === true }]))
}

/**
 * Le attese di questo giro, sopra quelle del giro prima. `sparita` dice se un'attesa che adesso non c'è è finita davvero
 * (il suo posto è stato letto): solo allora si dimentica, e se torna è nuova. `minuti`: la soglia (0: spento).
 * `tardi`: quelle oltre la soglia, dalla più vecchia. `daDire`: quelle di cui non si è ancora detto.
 */
export function sollecita(prima: Solleciti, attese: Attesa[], sparita: (chiave: string) => boolean, adesso: number, minuti: number): { stato: Solleciti; tardi: (Attesa & { dal: number })[]; daDire: (Attesa & { dal: number })[] } {
  const stato: Solleciti = {}
  for (const a of attese) {
    const c = Object.hasOwn(prima, a.chiave) ? prima[a.chiave] : null
    const da = Math.min(a.da ?? adesso, adesso)
    // La domanda di un item ha la sua chiave: finché è quella, l'attesa è la stessa anche se nella chat si scrive altro.
    // Una chat ha sempre la stessa chiave: se aspetta da un'ora più recente, in mezzo ha avuto la sua risposta.
    const nuova = !c || (a.origine === 'agente' && a.da !== null && da > c.dal + STESSA_ATTESA_MS)
    stato[a.chiave] = nuova ? { dal: da, avvisata: false } : { ...c, dal: Math.min(c.dal, da) }
  }
  for (const [k, v] of Object.entries(prima)) if (!Object.hasOwn(stato, k) && !sparita(k) && Object.keys(stato).length < MASSIMO_SOLLECITI) stato[k] = v
  const tardi = minuti > 0 ? attese.map((a) => ({ ...a, dal: stato[a.chiave].dal })).filter((a) => adesso - a.dal >= minuti * 60_000).sort((x, y) => x.dal - y.dal) : []
  return { stato, tardi, daDire: tardi.filter((a) => !stato[a.chiave].avvisata) }
}

/**
 * Un'attesa che non c'è più è finita davvero? Sì se in questo giro si è letto il posto da cui veniva: gli item del suo bot,
 * o le chat. Un giro andato storto non fa dimenticare niente, e quindi non fa ripetere un avviso.
 */
export function finita(chiave: string, letto: { bot: ReadonlySet<string>; noti: ReadonlySet<string>; server: { ok: ReadonlySet<string>; interi: ReadonlySet<string> } }): boolean {
  const { via, resto } = chiaveServer(chiave)
  const bot = /^item:([^:]*):/.exec(resto)?.[1]
  if (via) return (bot === undefined ? letto.server.ok : letto.server.interi).has(via)
  return bot === undefined || letto.bot.has(bot) || !letto.noti.has(bot)
}

export function testoSollecito(attese: (Attesa & { dal: number })[], minuti: number, adesso: number, nome = NOME, lingua: LinguaPannello = 'en'): Avviso {
  const P = parole(lingua)
  const cosa = (a: Attesa): string => corto(a.origine === 'item' ? a.titolo : Object.hasOwn(P.frasi, a.titolo) ? P.frasi[a.titolo] : a.titolo, 80)
  return { title: P.aspettaDaTanto(nome, attese.length, minuti), body: conResto(attese.map((a) => P.riga(a.chi, P.daQuanto(cosa(a), P.tempo(adesso - a.dal)))), P.altre) }
}

// ---------- le automazioni che non riescono ----------

/** Quanto aspetta il secondo avviso della stessa automazione: quello che va storto intanto si dice insieme, col numero. */
export const INSIEME_MS = 10 * 60_000
const MASSIMO_GIRI = 600
const MASSIMO_NUOVE = 99

type Sospesa = { ultima: number; quante: number; nome: string; bot: string; perche: GiroFallito['perche'] }
/**
 * `dal`: di quello che è fallito prima non si dice niente. All'inizio è quando questo avviso è stato acceso; quando `viste`
 * è piena sale fino all'ora del giro più nuovo tolto da lì. Un giro dimenticato è quindi sempre più vecchio di `dal`, e non
 * torna mai nuovo, anche se Orca continua a darlo: di un'automazione che gira di rado l'ultimo giro resta in lista per
 * quanto le altre ne facciano. `viste`: i giri già contati, id e ora. `per`: per automazione, l'ultimo avviso e quanti giri
 * aspettano il prossimo. `nuove`: quando si è saputo di ogni giro fallito che chi usa il pannello non ha ancora visto.
 * `spento`: all'ultimo giro gli avvisi erano spenti. `zittoFino`: quando li si è ritrovati accesi: di quello che è fallito
 * fino ad allora non si avvisa.
 */
export type StatoFallite = { dal: number; viste: [string, number][]; per: Record<string, Sospesa>; nuove: number[]; spento?: true; zittoFino?: number }

export function statoFalliteDa(x: unknown): StatoFallite | null {
  if (!oggetto(x) || !tempo(x.dal)) return null
  return {
    dal: x.dal,
    // Prima si tenevano solo gli id: la loro ora torna alla prossima lettura.
    viste: Array.isArray(x.viste) ? x.viste.flatMap((v: unknown): [string, number][] => (typeof v === 'string' ? [[v, x.dal]] : Array.isArray(v) && typeof v[0] === 'string' && tempo(v[1]) ? [[v[0], v[1]]] : [])).slice(-MASSIMO_GIRI) : [],
    per: oggetto(x.per) ? Object.fromEntries(Object.entries(x.per).filter(([, v]) => oggetto(v) && tempo(v.ultima) && tempo(v.quante)).map(([k, v]) => [k, { ultima: v.ultima, quante: v.quante, nome: String(v.nome ?? ''), bot: String(v.bot ?? ''), perche: v.perche }])) : {},
    nuove: Array.isArray(x.nuove) ? x.nuove.filter(tempo).slice(-MASSIMO_NUOVE) : [],
    ...(x.spento === true ? { spento: true as const } : {}),
    ...(tempo(x.zittoFino) ? { zittoFino: x.zittoFino } : {})
  }
}

export type DaDireFallite = { nome: string; bot: string; perche: GiroFallito['perche']; quante: number }

/**
 * I giri falliti di questo giro sopra lo stato di prima (`null`: è la prima volta, si parte da adesso senza dire niente).
 * `attivi` falso (gli avvisi sono spenti nelle impostazioni): si contano per il segno sulla scheda e basta. Non aspettano
 * nessun avviso, nemmeno quelli che lo aspettavano già: riaccesi, non arriva niente di prima.
 */
export function falliteNuove(prima: StatoFallite | null, giri: GiroFallito[], adesso: number, attivi = true): { stato: StatoFallite; daDire: DaDireFallite[] } {
  const spento = attivi ? {} : { spento: true as const }
  if (!prima) return { stato: { dal: adesso, viste: [], per: {}, nuove: [], ...spento }, daDire: [] }
  const viste = new Map(prima.viste), per = { ...prima.per }, nuove = [...prima.nuove]
  // Un giro fallito mentre erano spenti può essere letto dopo che si sono riaccesi: conta la sua ora.
  const zittoFino = attivi && prima.spento ? adesso : prima.zittoFino
  for (const g of [...giri].sort((x, y) => (x.quando ?? 0) - (y.quando ?? 0))) {
    if (g.quando === null || g.quando < prima.dal) continue
    const nota = viste.has(g.id)
    viste.set(g.id, g.quando)
    if (nota) continue
    nuove.push(adesso)
    if (!attivi || (zittoFino !== undefined && g.quando <= zittoFino)) continue
    const c = Object.hasOwn(per, g.automazione) ? per[g.automazione] : null
    per[g.automazione] = { ultima: c?.ultima ?? 0, quante: (c?.quante ?? 0) + 1, nome: g.nome, bot: g.bot, perche: g.perche }
  }
  if (!attivi) for (const [id, c] of Object.entries(per)) per[id] = { ...c, quante: 0 }
  const daDire: DaDireFallite[] = []
  for (const [id, c] of Object.entries(per)) {
    if (adesso - c.ultima < INSIEME_MS) continue
    if (!c.quante) {
      // Passati i dieci minuti senza altri guasti non c'è più niente da ricordare.
      delete per[id]
      continue
    }
    daDire.push({ nome: c.nome, bot: c.bot, perche: c.perche, quante: c.quante })
    per[id] = { ...c, ultima: adesso, quante: 0 }
  }
  // Si dimenticano i più vecchi per ora, e `dal` li copre.
  const inOrdine = [...viste].sort((x, y) => x[1] - y[1]), tolte = inOrdine.slice(0, -MASSIMO_GIRI)
  const dal = tolte.length ? Math.max(prima.dal, tolte[tolte.length - 1][1] + 1) : prima.dal
  return { stato: { dal, viste: inOrdine.slice(-MASSIMO_GIRI), per, nuove: nuove.slice(-MASSIMO_NUOVE), ...spento, ...(zittoFino === undefined ? {} : { zittoFino }) }, daDire }
}

export function testoFallite(fallite: DaDireFallite[], nome = NOME, lingua: LinguaPannello = 'en'): Avviso {
  const P = parole(lingua)
  return {
    title: P.automazioniFallite(nome, fallite.length),
    body: conResto(fallite.map((f) => P.fallita(corto(f.nome, 60), corto(f.bot, 40), P.perche[f.perche] ?? P.perche.spedizione, f.quante)), P.altre)
  }
}

/** Quello che del `quadro` riguarda i solleciti: da quando aspetta la più vecchia, di chi è, e quante sono. */
export const sollecitoDi = (tardi: (Attesa & { dal: number })[]): Quadro['sollecito'] => (tardi[0] ? { dal: tardi[0].dal, chi: tardi[0].chi, titolo: tardi[0].titolo, quante: tardi.length } : undefined)
