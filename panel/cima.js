// In cima: le chat più recenti di tutti i bot, da aprire con un clic (Overview e Flows), e gli item fissati (ogni vista tranne «Automations»).
// Un item fissato resta finché non lo si toglie: nello storage del plugin c'è di quale item si parla e l'ultima cosa che se
// ne sapeva (titolo, stato), mai quello che il bot ha detto.
import { T } from './testi.js'
import { azApri, chatDi, chiaveIcona, e, fa, info, nomeBreve, ritratto, segno, STATO_ITEM, chiave, suaDi, suServer, titoloPulito } from './viste.js'

export const CHIAVE_FISSATI = 'fissati'
export const MASSIMO_FISSATI = 5
const QUANTE_CHAT = 5

/** Le chat aperte di tutti i bot, dalla più recente. */
export const chatRecenti = (q, quante = QUANTE_CHAT) => [...(q.conversazioni ?? [])].sort((x, y) => (y.quando ?? 0) - (x.quando ?? 0)).slice(0, quante)

// ---------- gli item fissati ----------
export const chiaveItem = (b, i) => `${b.id}:${i.uid}`
/** Il bot e l'item (se è ancora aperto) di una chiave `<id del bot>:<uid>`, e com'è finito se è chiuso. */
export function itemDi(q, k) {
  const b = q.bot.find((x) => String(k).startsWith(x.id + ':'))
  const uid = b ? String(k).slice(b.id.length + 1) : ''
  return { b, i: b?.item.find((x) => x.uid === uid), esito: b?.esiti?.[uid] }
}
const testo = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '')
/** Quello che c'è nello storage, ridotto a voci buone. */
export const fissatiDa = (x) => (Array.isArray(x) ? x : []).filter((p) => p && typeof p === 'object' && typeof p.k === 'string' && p.k).slice(0, MASSIMO_FISSATI)
  .map((p) => ({ k: p.k.slice(0, 200), bot: testo(p.bot, 80), titolo: testo(p.titolo, 200), stato: testo(p.stato, 30), chat: testo(p.chat, 120), quando: typeof p.quando === 'number' ? p.quando : null }))

const foto = (q, b, i) => ({ k: chiaveItem(b, i), bot: b.nome, titolo: titoloPulito(q, b, i), stato: i.stato, chat: i.chat ?? '', quando: i.ultimaAttivita ?? null })
/** Fissa un item, o lo toglie. `esito`: «fissato», «tolto», «pieno» (ce ne sono già cinque) o «manca» (non è più tra gli aperti). */
export function commuta(lista, q, k) {
  if (lista.some((p) => p.k === k)) return { lista: lista.filter((p) => p.k !== k), esito: 'tolto' }
  if (lista.length >= MASSIMO_FISSATI) return { lista, esito: 'pieno' }
  const { b, i } = itemDi(q, k)
  return i ? { lista: [...lista, foto(q, b, i)], esito: 'fissato' } : { lista, esito: 'manca' }
}
const CHIUSO = ['done', 'canceled', 'closed']
/**
 * Lo stato di un item fissato: quello di adesso se è aperto, com'è finito se è chiuso, e l'ultimo che si sapeva quando i dati
 * mancano. «sparito» solo quando Orca risponde e quell'item, che non risultava chiuso, non c'è più.
 */
export function statoFissato(p, q) {
  const { b, i, esito } = itemDi(q, p.k)
  if (i) return i.stato
  if (esito) return esito[0]
  if (CHIUSO.includes(p.stato)) return p.stato
  return q.fonti.cli.ok && (b ? b.esiti && !b.soloMotore : true) ? 'sparito' : p.stato
}
/** Le foto nello storage, rimesse in pari col quadro. La stessa lista se non cambia niente: non si riscrive. */
export function aggiornaFissati(lista, q) {
  let cambiata = false
  const nuova = lista.map((p) => {
    const { b, i, esito } = itemDi(q, p.k)
    const n = i ? foto(q, b, i) : esito && CHIUSO.includes(esito[0]) && esito[0] !== p.stato ? { ...p, stato: esito[0], quando: esito[1] ?? p.quando } : p
    // L'ora da sola non vale una scrittura: a schermo c'è quella del quadro.
    if (n === p || ['titolo', 'stato', 'chat', 'bot'].every((c) => n[c] === p[c])) return p
    cambiata = true
    return n
  })
  return cambiata ? nuova : lista
}

const PUNTINA = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 1h4v1H7.5v3L9 6.5V7.5H6.5V11h-1V7.5H3V6.5L4.5 5V2H4z"/></svg>'
const LISTA = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1 2h6v1H1zM1 5h6v1H1zM1 8h4v1H1zM8.5 6h1v2h2v1h-2v2h-1V9h-2V8h2z"/></svg>'
/** Il tasto che fissa un item in cima, o lo toglie. `dove`: per ritrovare il fuoco quando lo stesso item è in due posti. */
export const tastoFissa = (k, titolo, fissati = [], dove = '') => {
  if (!k) return ''
  const su = fissati.some((p) => p.k === k), dice = su ? T.cima.unpin : T.cima.pin
  return `<button type="button" class="atto fissa" data-fissa="${e(k)}" data-k="fissa:${dove}:${e(k)}" aria-pressed="${su}" aria-label="${e(`${dice}: ${titolo}`)}" title="${dice}">${PUNTINA}</button>`
}
/** Il tasto che mette tra le cose da fare una voce della coda (`voce`) o una chat (`chat`). */
export const tastoDaFare = (tipo, id, titolo, dove = '') => (id ? `<button type="button" class="atto" data-todo="da-${tipo}" data-id="${e(id)}" data-k="todo-da:${dove}:${e(id)}" aria-label="${e(`${T.todo.addFrom}: ${titolo}`)}" title="${T.todo.addFrom}">${LISTA}</button>` : '')

// ---------- come si vedono ----------
const faccia = (b, nome) => (b ? ritratto({ nome: b.nome, ico: chiaveIcona(b), bot: true, foto: b.foto, sua: suaDi(b), emoji: b.emoji ?? null }) : ritratto({ nome, bot: true }))

function chip(c, q) {
  const b = q.bot.find((x) => x.id === c.bot), nome = b ? nomeBreve(b) : c.nome
  const aspetta = Boolean(c.aspetta || b?.item.some((i) => i.stato === 'needs_you' && i.chat === c.id))
  const segni = [aspetta ? ['aspetta', T.stato.waitingOnYou] : null, c.inCorso ? ['lavoro', T.stato.working] : null].filter(Boolean)
  const dice = [`${nome}${c.titolo ? ` · ${c.titolo}` : ''}`, ...segni.map(([, t]) => t)].join(', ')
  return `<li><button type="button" class="chip${segni.length ? ` c-${segni[0][0]}` : ''}"${azApri(chatDi(b, c.id), 'bot:' + c.nome)} data-k="recente:${e(c.id)}" aria-label="${e(dice)}" title="${e(dice)}">${faccia(b, c.nome)}<span class="taglia">${e(c.titolo || nome)}</span>${segni.map(([k]) => `<span class="c-${k}">${segno(k)}</span>`).join('')}</button></li>`
}

function fissato(p, q, ora) {
  const { b, i, esito } = itemDi(q, p.k), stato = statoFissato(p, q)
  const [nome, parola] = stato === 'sparito' ? ['fermo', T.cima.gone] : stato === 'canceled' ? ['fermo', T.cima.canceled] : stato === 'done' || stato === 'closed' ? ['finito', T.cima.done] : STATO_ITEM[stato] || ['fermo', stato]
  const k = chiave(nome), chat = i ? i.chat : p.chat
  const c = chat ? (q.conversazioni ?? []).find((x) => x.id === chat) : null
  const quando = i ? Math.max(i.ultimaAttivita ?? 0, c?.quando ?? 0) || null : (esito?.[1] ?? p.quando)
  const bersaglio = b && (stato !== 'sparito' || chat) ? chatDi(b, chat) : null
  const titolo = i ? titoloPulito(q, b, i) : p.titolo
  // Due righe: come sta e cos'è, poi di chi è, da quando e l'ultima cosa detta. Intero, si legge passandoci sopra.
  const chi = b ? nomeBreve(b) : p.bot, da = quando ? T.cima.updated(fa(quando, ora)) : '', detto = c?.risposta || T.cima.nothingSaid
  const dentro = `<span class="fis-1"><span class="vivo">${segno(k)} ${e(parola)}</span><span class="fis-t taglia">${e(titolo)}</span></span>
      <span class="fis-2 taglia">${b ? suServer(b) : ''}${e(chi)}${da ? ` · <span class="num">${da}</span>` : ''} · <span class="fis-d">${e(detto)}</span></span>`
  const tutto = info(titolo, `${parola} · ${chi}${da ? ` · ${da}` : ''}`, c?.risposta ? T.cima.lastSaid + c.risposta : detto)
  return `<li class="fis c-${k}${stato === 'sparito' ? ' sparito' : ''}">${bersaglio ? `<button type="button" class="fis-r"${azApri(bersaglio, 'bot:' + b.nome)} data-k="fis:${e(p.k)}"${tutto}>${dentro}</button>` : `<div class="fis-r"${tutto}>${dentro}</div>`}
      <button type="button" class="atto fissa" data-fissa="${e(p.k)}" data-k="togli:${e(p.k)}" aria-pressed="true" aria-label="${e(`${T.cima.unpin}: ${titolo}`)}" title="${T.cima.unpin}">${PUNTINA}</button></li>`
}

/** Le due fasce in cima. Quella che non ha niente non c'è. `vista.recenti` falso: senza le chat. */
export function cima(q, ora, vista = {}) {
  const chat = vista.recenti === false ? [] : chatRecenti(q), lista = vista.fissati ?? []
  return `${chat.length ? `<nav class="recenti-c" aria-label="${T.cima.recent}"><ul>${chat.map((c) => chip(c, q)).join('')}</ul></nav>` : ''}${lista.length ? `<section class="fissati" aria-label="${T.cima.pinned}"><ul>${lista.map((p) => fissato(p, q, ora)).join('')}</ul></section>` : ''}`
}
