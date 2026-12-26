// Le automazioni di Orca: la loro regola detta a parole, quante volte girano ancora oggi e la vista «Automations».
// Solo da leggere: da qui non se ne crea, non se ne cambia e non se ne lancia nessuna.
import { T } from './testi.js'
import { azApri, chatDi, comeSiLegge, durata, e, giornoOra, nomeBreve, suServer, tra } from './viste.js'

// ---------- la regola di un orario ----------
const GIORNI = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
const NOMI_GIORNI = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const NOMI_MESI = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

/** Un campo di cron: i valori che comprende, in ordine. Null: non si capisce. `passo`: è scritto «ogni N» su tutto il campo. */
function campo(t, min, max, nomi = [], base = 0) {
  const valore = (x) => (nomi.includes(x.toUpperCase()) ? nomi.indexOf(x.toUpperCase()) + base : /^\d{1,2}$/.test(x) ? Number(x) : NaN)
  const dentro = new Set()
  for (const pezzo of t.split(',')) {
    const m = /^(\*|[\w]+(?:-[\w]+)?)(?:\/(\d{1,2}))?$/.exec(pezzo)
    if (!m || m[2] === '0' || m[2] === '00') return null
    const [da, a] = m[1] === '*' ? [min, max] : m[1].split('-').map(valore)
    const fine = a ?? (m[2] ? max : da)
    if (!(da >= min && fine <= max && da <= fine)) return null
    for (let v = da; v <= fine; v += Number(m[2] || 1)) dentro.add(v)
  }
  return { valori: [...dentro].sort((x, y) => x - y), tutti: t === '*', passo: Number(/^\*\/(\d+)$/.exec(t)?.[1] ?? 0) }
}
const TUTTI = { valori: [], tutti: true, passo: 0 }
const soli = (valori) => ({ valori: [...new Set(valori)].sort((x, y) => x - y), tutti: false, passo: 0 })

/** Una regola di Orca (cron a cinque campi, o RRULE) nei suoi campi. Null: una forma che non si conosce. */
export function leggiRegola(r) {
  const t = String(r ?? '').trim()
  if (/^(RRULE:)?FREQ=/i.test(t)) {
    const p = Object.fromEntries(t.replace(/^RRULE:/i, '').toUpperCase().split(';').filter(Boolean).map((x) => x.split('=')))
    const numeri = (x, max) => (/^\d{1,2}(,\d{1,2})*$/.test(x ?? '') && x.split(',').every((n) => Number(n) <= max) ? soli(x.split(',').map(Number)) : null)
    if (Object.keys(p).some((k) => !['FREQ', 'BYHOUR', 'BYMINUTE', 'BYDAY'].includes(k) && !(k === 'INTERVAL' && p[k] === '1'))) return null
    const minuti = numeri(p.BYMINUTE ?? '0', 59), ore = p.FREQ === 'HOURLY' ? TUTTI : numeri(p.BYHOUR, 23)
    const giorni = p.BYDAY ? p.BYDAY.split(',').map((g) => GIORNI.indexOf(g)) : null
    if (!minuti || !ore || !['HOURLY', 'DAILY', 'WEEKLY'].includes(p.FREQ) || (p.FREQ === 'WEEKLY' && !giorni) || giorni?.includes(-1)) return null
    return { minuti, ore, giorniMese: TUTTI, mesi: TUTTI, giorni: giorni ? soli(giorni) : TUTTI }
  }
  const c = t.split(/\s+/)
  if (c.length !== 5) return null
  const minuti = campo(c[0], 0, 59), ore = campo(c[1], 0, 23), giorniMese = campo(c[2], 1, 31), mesi = campo(c[3], 1, 12, NOMI_MESI, 1), giorni = campo(c[4], 0, 7, NOMI_GIORNI)
  if (!minuti || !ore || !giorniMese || !mesi || !giorni) return null
  // La domenica si scrive 0 o 7.
  if (!giorni.tutti) giorni.valori = soli(giorni.valori.map((g) => g % 7)).valori
  if (giorni.valori.length === 7) giorni.tutti = true
  return { minuti, ore, giorniMese, mesi, giorni }
}

const due = (n) => String(n).padStart(2, '0')
/** Valori uno dopo l'altro, senza buchi: il primo e l'ultimo. */
const diFila = (v) => (v.length > 2 && v.at(-1) - v[0] === v.length - 1 ? [v[0], v.at(-1)] : null)

/** A che ora, a parole. Null: troppe ore diverse per dirle. */
function quandoNelGiorno({ minuti: m, ore: h }) {
  const R = T.automazioni.regola, fascia = h.tutti || h.valori.length === 24 ? '' : diFila(h.valori) ? R.between(`${due(h.valori[0])}:00`, `${due(h.valori.at(-1))}:59`) : null
  if (m.tutti || m.passo === 1) return fascia === null ? null : R.everyMinutes(1) + fascia
  if (m.passo && 60 % m.passo === 0) return fascia === null ? null : R.everyMinutes(m.passo) + fascia
  const minuti = m.valori.map(due)
  if (h.passo > 1 && 24 % h.passo === 0) return R.everyHours(h.passo, minuti)
  if (!h.tutti && h.valori.length * minuti.length <= 6) return R.times(h.valori.flatMap((o) => minuti.map((x) => `${due(o)}:${x}`)))
  return fascia === null || minuti.length > 6 ? null : R.everyHours(1, minuti) + fascia
}

/** La regola di un'automazione, a parole; una che non si sa dire resta com'è scritta. Senza una regola: a richiesta. */
export function regola(r) {
  if (!r) return T.tempo.onDemand
  const c = leggiRegola(r), ora = c && quandoNelGiorno(c)
  if (!ora) return T.automazioni.regola.custom(r)
  const R = T.automazioni.regola, g = c.giorni.valori
  const settimana = c.giorni.tutti ? '' : g.join() === '1,2,3,4,5' ? R.weekdays : g.join() === '0,6' ? R.weekend : R.days(g)
  const mese = c.giorniMese.tutti ? '' : R.monthDays(c.giorniMese.valori)
  const mesi = c.mesi.tutti ? '' : R.months(c.mesi.valori)
  // Con tutti e due i giorni cron gira quando ne vale uno qualsiasi.
  const giorni = mese && settimana ? R.either(mese, settimana) : mese || settimana
  const spesso = !c.minuti.valori.length || c.ore.tutti || c.ore.passo > 1 || c.minuti.tutti || c.minuti.passo
  return R.join(mesi, giorni || (spesso ? '' : R.everyDay), ora)
}

// ---------- quante volte ancora oggi ----------
const orologi = new Map()
/** Di quanti ms l'ora di un fuso è avanti su UTC in quel momento. Un fuso che non si conosce: quello di qui. */
function scarto(ms, fuso) {
  const qui = () => -new Date(ms).getTimezoneOffset() * 60_000
  if (!fuso) return qui()
  try {
    if (!orologi.has(fuso)) orologi.set(fuso, new Intl.DateTimeFormat('en-US', { timeZone: fuso, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }))
    const p = Object.fromEntries(orologi.get(fuso).formatToParts(ms).map((x) => [x.type, Number(x.value)]))
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / 60_000) * 60_000
  } catch {
    return qui()
  }
}

/** Quante volte gira ancora oggi (il giorno di chi guarda), dalla prossima in poi. Un evento non si può prevedere: vale zero. */
export function ancoraOggi(a, ora) {
  const fine = new Date(ora).setHours(24, 0, 0, 0)
  if (!a.attiva || !a.prossima || a.prossima >= fine) return 0
  const c = a.unaVolta ? null : leggiRegola(a.regola)
  if (!c) return 1
  const vale = (x, v) => x.tutti || x.valori.includes(v)
  let n = 0
  for (let t = Math.floor(Math.max(a.prossima, ora - 60_000) / 60_000) * 60_000, qui = 0, ultimaOra = NaN; t < fine; t += 60_000) {
    // Lo scarto dal fuso cambia al massimo allo scoccare di un quarto d'ora.
    const quarto = Math.floor(t / 900_000)
    if (quarto !== ultimaOra) [qui, ultimaOra] = [scarto(t, a.fusoOre), quarto]
    const d = new Date(t + qui)
    if (!vale(c.minuti, d.getUTCMinutes()) || !vale(c.ore, d.getUTCHours()) || !vale(c.mesi, d.getUTCMonth() + 1)) continue
    const mese = vale(c.giorniMese, d.getUTCDate()), giorno = vale(c.giorni, d.getUTCDay())
    if (c.giorniMese.tutti || c.giorni.tutti ? mese && giorno : mese || giorno) n++
  }
  return Math.max(n, 1)
}

// ---------- le parole di una automazione ----------
const FONTI = { webhook: 'Webhook', github: 'GitHub', gitlab: 'GitLab', slack: 'Slack', linear: 'Linear', telegram: 'Telegram', line: 'LINE', discord: 'Discord', email: 'Email' }
/** Un evento che la fa partire: da dove viene e cosa succede. Una parola che non si conosce resta quella di Orca. */
const evento = (x) => T.automazioni.onEvent(FONTI[x.fonte] || x.fonte, Object.hasOwn(T.automazioni.events, x.evento) ? T.automazioni.events[x.evento] : x.evento)
/** Come parte: gli eventi, l'orario (col fuso, se è stato scelto), o tutti e due. Testo semplice. */
export function comeParte(a) {
  const eventi = (a.eventi || []).map(evento)
  const orario = a.regola ? regola(a.regola) + (a.fuso ? T.automazioni.zone(a.fuso) : '') : ''
  return [...eventi, ...(orario ? [orario] : [])].join(T.automazioni.or) || (a.unaVolta ? T.automazioni.atTime : T.tempo.onDemand)
}

/** Giorno e ora; di oggi si dice «oggi», perché qui un'ora da sola può essere di un giorno qualsiasi. */
const ilGiorno = (ms, ora) => (new Date(ms).toDateString() === new Date(ora).toDateString() ? T.automazioni.today(giornoOra(ms, ora)) : giornoOra(ms, ora))

const SETTE_GIORNI = 7 * 86_400_000
const fallitaDaPoco = (a, ora) => (a.fallite || []).filter((t) => ora - t < SETTE_GIORNI)
const perche = (x) => T.automazioni.why[x.perche] || T.automazioni.why.spedizione
/** Il testo dell'errore non arriva qui: si dice dove leggerlo. */
const dettagli = (a) => `<span class="auto-perche">${T.automazioni.details} <code>orca automations runs --id ${e(a.id)}</code></span>`

/** Il numero sulla scheda: quante sono accese; in rosso quanti giri sono falliti da quando la si è guardata, se ce ne sono. */
export const scheda = (q) => {
  const accese = (q.automazioni || []).filter((a) => a.attiva)
  return q.falliteNuove ? ['automazioni', T.schede.automations, `✗ ${q.falliteNuove}`, 'guasto'] : ['automazioni', T.schede.automations, accese.length, '']
}

/**
 * La riga «next» della scheda di un bot: la prossima a orario, o quella che un evento fa partire. Null: niente di acceso.
 */
export function prossimaDelBot(b, ora) {
  const accese = b.automazioni.filter((a) => a.attiva)
  const a = accese.filter((x) => x.prossima).sort((x, y) => x.prossima - y.prossima)[0] || accese[0]
  if (!a) return null
  return `${e(a.nome)}${a.prossima ? ` <b class="num">${tra(a.prossima, ora)}</b>` : ''} <span class="muto">· ${e(a.unaVolta ? T.automazioni.once : a.regola ? regola(a.regola) : comeParte(a))}${a.controlloPrima ? ` · ${T.bot.runsOnlyIfNeeded}` : ''}${accese.length > 1 ? ` · ${T.bot.andMore(accese.length - 1)}` : ''}</span>`
}

/** Com'è andato un giro: il segno e la parola, col suo colore. */
function andato(x) {
  const A = T.automazioni
  const [k, segno, parola] = { riuscita: ['finito', '✓', A.ok], fallita: ['errore', '✗', A.failed], saltata: ['aspetta', '–', A.skipped], inCorso: ['lavoro', '/', A.running] }[x.stato]
  return `<span class="auto-esito c-${k} vivo">${segno} ${parola}</span>`
}
/** L'ultimo giro di tutti: di quale automazione, e quando. Undefined: non ne è mai girata una. */
const ultimoGiro = (tutte) => tutte.map((a) => ({ a, quando: a.esito?.quando ?? a.ultima })).filter((x) => x.quando).sort((x, y) => y.quando - x.quando)[0]

function esito(a, ora) {
  const x = a.esito, A = T.automazioni
  if (!x) return a.ultima ? `${ilGiorno(a.ultima, ora)} <span class="muto">· ${A.resultUnknown}</span>` : `<span class="muto">${A.never}</span>`
  const quando = x.quando ? `<span class="num">${ilGiorno(x.quando, ora)}</span> <span class="muto">(${T.tempo.ago(durata((ora - x.quando) / 1000))})</span> ` : ''
  const motivo = x.stato === 'fallita' || x.stato === 'saltata' ? `<span class="auto-perche">${e(perche(x))}</span>${x.stato === 'fallita' ? dettagli(a) : ''}` : ''
  // L'ultimo giro è andato bene, ma da poco ce n'è stato uno che no.
  const prima = x.stato !== 'fallita' && a.guasto && fallitaDaPoco(a, ora).length ? `<span class="auto-perche c-errore"><span class="vivo">${A.failedBefore(fallitaDaPoco(a, ora).length, ilGiorno(a.guasto.quando, ora))}</span> ${e(perche(a.guasto))}</span>${dettagli(a)}` : ''
  return `${quando}${andato(x)}${motivo}${prima}`
}

function doveGira(a, b) {
  const A = T.automazioni, d = a.dove || { modo: 'nuova' }
  const chat = d.chat && b ? chatDi(b, d.chat) : d.modo === 'home' && b ? chatDi(b) : null
  const nome = d.modo === 'chat' ? d.titolo || A.where.chat : A.where[d.modo] || A.where.nuova
  return chat ? `<button type="button" class="collega"${azApri(chat)} title="${T.tabellone.openChat}">${e(nome)} ›</button>` : e(nome)
}

/** Quanto è lungo un testo su una riga sola, in pixel, nel carattere delle carte: un segno cinese è largo quasi il doppio. */
const pixel = (t) => [...t].reduce((n, x) => n + (/[\u1100-\u11ff\u2e80-\ud7ff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]|[\u{1f000}-\u{3ffff}]/u.test(x) ? 11.6 : 7), 0)
/** Il collegamento alla chat dell'ultimo giro; vuoto: quel giro non ne ha una, o il suo bot non c'è più. `k`: dove sta, per il fuoco. */
function chatDelGiro(a, b, k) {
  const apre = b && a.risultato?.chat ? azApri(chatDi(b, a.risultato.chat)) : ''
  return apre ? `<button type="button" class="collega"${apre} data-k="${k}:${e(a.id)}">${T.automazioni.openRunChat} ›</button>` : ''
}

/**
 * Cos'ha risposto il bot nell'ultimo giro, e la chat di quel giro. Senza la risposta resta solo la chat; vuoto: la riga non
 * c'è. Tre righe, e il resto si apre: il CSS tiene o toglie «Show more» secondo la lunghezza e la larghezza della carta.
 */
function risultato(a, b) {
  const { testo = null, chat = null } = a.risultato || {}, A = T.automazioni
  if (!chat) return ''
  const collega = chatDelGiro(a, b, 'auto-ris')
  if (!testo) return collega
  const n = pixel(testo), lungo = n <= 500 ? '' : n <= 900 ? ' medio' : n <= 1400 ? ' lungo' : ' tanto'
  const piu = lungo ? `<details class="ris-piu"><summary data-k="auto-piu:${e(a.id)}"><span class="ris-apri">${A.showMore}</span><span class="ris-chiudi">${A.showLess}</span></summary></details>` : ''
  return `<div class="ris${lungo}"><p class="ris-t">${e(testo)}</p>${piu || collega ? `<div class="ris-sotto">${piu}${collega}</div>` : ''}</div>`
}

function carta(a, b, ora) {
  const A = T.automazioni, k = !a.attiva ? 'fermo' : a.esito?.stato === 'fallita' ? 'errore' : a.esito?.stato === 'inCorso' ? 'lavoro' : 'finito'
  const riga = (nome, valore) => `<tr><th scope="row">${nome}</th><td>${valore}</td></tr>`
  const entro = a.unaVolta?.entro && a.eventi?.length ? ` <span class="muto">· ${A.orBy(ilGiorno(a.unaVolta.entro, ora))}</span>` : ''
  const prossima = !a.attiva ? '' : a.prossima ? `<b class="num">${ilGiorno(a.prossima, ora)}</b> <span class="muto">· ${tra(a.prossima, ora)}</span>${a.controlloPrima ? ` <span class="muto">· ${T.bot.runsOnlyIfNeeded}</span>` : ''}` : a.eventi?.length ? '' : `<span class="muto">${A.noNext}</span>`
  const ris = risultato(a, b)
  return `<article class="auto box c-${k}${a.attiva ? '' : ' spenta tratt'}"><div class="auto-testa"><h3 class="auto-nome">${e(a.nome)}</h3>${a.unaVolta ? `<span class="etichetta c-aspetta vivo">${A.once}</span>` : ''}<span class="etichetta${a.attiva ? ' c-finito vivo' : ''}">${a.attiva ? A.on : A.off}</span></div>
    <table class="tab"><tbody>${riga(A.rows.trigger, e(comeParte(a)) + entro)}${prossima ? riga(A.rows.next, prossima) : ''}${riga(A.rows.last, esito(a, ora))}${ris ? riga(A.rows.result, ris) : ''}${riga(A.rows.where, doveGira(a, b))}</tbody></table></article>`
}

/** In cima: quale è girata per ultima, com'è andata e la sua chat, quante volte girano ancora oggi, qual è la prossima, se di recente qualcosa è fallito. */
function somma(tutte, ora, bot) {
  const A = T.automazioni, accese = tutte.filter((a) => a.attiva)
  const oggi = accese.reduce((n, a) => n + ancoraOggi(a, ora), 0)
  const aEvento = accese.filter((a) => !a.prossima && a.eventi?.length).length
  const prima = accese.filter((a) => a.prossima).sort((x, y) => x.prossima - y.prossima)[0]
  const ultima = ultimoGiro(tutte)
  const chat = ultima ? chatDelGiro(ultima.a, bot.find((b) => b.id === ultima.a.botId), 'auto-ultimo') : ''
  const guaste = tutte.filter((a) => fallitaDaPoco(a, ora).length), quante = guaste.reduce((n, a) => n + fallitaDaPoco(a, ora).length, 0)
  const voce = (nome, valore, sotto, k = '', poi = '') => `<div class="${k}"><dt>${nome}</dt><dd><b>${valore}</b>${sotto ? `<span class="muto">${sotto}</span>` : ''}${poi}</dd></div>`
  return `<dl class="auto-somma">${ultima ? voce(A.sum.last, e(ultima.a.nome), `${ilGiorno(ultima.quando, ora)} · ${T.tempo.ago(durata((ora - ultima.quando) / 1000))}`, '', (ultima.a.esito ? andato(ultima.a.esito) : '') + (chat ? `<span>${chat}</span>` : '')) : voce(A.sum.last, A.never)}${voce(A.sum.today, A.sum.times(oggi), aEvento ? A.sum.plusEvents(aEvento) : '')}${voce(A.sum.next, prima ? e(prima.nome) : A.sum.nothingNext, prima ? `${ilGiorno(prima.prossima, ora)} · ${tra(prima.prossima, ora)}` : '')}${voce(A.sum.failures, quante ? A.sum.failed(quante) : A.sum.noFailures, guaste.map((a) => e(a.nome)).join(A.sum.comma), quante ? 'c-errore vivo' : '')}</dl>`
}

/** La vista «Automations»: il riassunto, poi un gruppo per bot, nell'ordine dei bot; in ogni gruppo le spente in fondo. */
export function automazioni(q, ora, vista = {}) {
  const A = T.automazioni, tutte = q.automazioni || []
  if (!tutte.length) return `<h2>${A.title}</h2><p class="niente">${q.automazioniIgnote ? A.unread : q.fonti.cli.ok ? `${A.none}<br><span class="muto">${A.noneHow}</span>` : A.cliSilent}</p>`
  const spente = tutte.filter((a) => !a.attiva).length
  const filtro = spente && (vista.auto === 'accese' || vista.auto === 'spente') ? vista.auto : ''
  const viste = tutte.filter((a) => !filtro || a.attiva === (filtro === 'accese'))
  const ordine = (x, y) => Number(y.attiva) - Number(x.attiva) || (x.prossima ?? Infinity) - (y.prossima ?? Infinity) || x.nome.localeCompare(y.nome)
  const noti = new Set(q.bot.map((b) => b.id))
  const gruppi = [
    ...q.bot.map((b) => ({ b, nome: nomeBreve(b), sue: viste.filter((a) => a.botId === b.id) })),
    { b: null, nome: A.noBot, sue: viste.filter((a) => !a.botId) },
    { b: null, nome: A.goneBot, sue: viste.filter((a) => a.botId && !noti.has(a.botId)) }
  ].filter((g) => g.sue.length)
  const tasto = (id, nome, n) => `<button type="button" data-filtro-auto="${id}" data-k="auto:${id || 'tutte'}" aria-pressed="${filtro === id}"><i></i>${nome} <b>${n}</b></button>`
  return `<h2>${A.title} <small class="num">${tutte.length}</small></h2>
    ${q.automazioniIgnote ? `<p class="come c-aspetta vivo">${A.stale}</p>` : ''}${somma(tutte, ora, q.bot)}
    ${spente ? `<div class="filtri legenda" role="group" aria-label="${A.filterLabel}">${tasto('', T.coda.all, tutte.length)}${tasto('accese', A.on, tutte.length - spente)}${tasto('spente', A.off, spente)}</div>` : ''}
    ${gruppi.map((g) => `<h2 class="auto-bot">${g.b ? suServer(g.b) : ''}${e(g.nome)} <small class="num">${g.sue.length}</small></h2><div class="auto-lista">${g.sue.sort(ordine).map((a) => carta(a, g.b, ora)).join('')}</div>`).join('') || `<p class="niente">${A.noneHere}</p>`}
    ${comeSiLegge(A.help)}`
}
