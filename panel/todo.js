// Le cose da fare: un elenco di chi usa il pannello, ognuna col collegamento alla chat di cui parla. Sta solo nello storage del
// plugin: il pannello lo legge e lo scrive da sé, il worker non lo vede, non finisce nei log e non arriva a nessun bot.
// Gli item previsti (planned) ci entrano da soli, se restano fermi e senza un worker: li mette il pannello (`prossimoGiro`), un pannello alla volta (`conTurno`).
import { T } from './testi.js'
import { mancano, oggiDi, pronte, scadenzaDa, settimana, trovaData } from './scadenze.js'
import { azApri, chatDi, e, fa, giornoOra, nomeBreve, titoloPulito } from './viste.js'

export const CHIAVE_TODO = 'todo'
/** Da quanto un item dev'essere previsto, e fermo, per entrare da solo: appena nati lo sono tutti, per i secondi prima che un worker li prenda. */
export const ATTESA_PREVISTO_MS = 5 * 60_000
/** Il valore di `auto` nelle voci messe da sole con questa regola. `true`: messe dalle versioni di prima, senza attesa; si riguardano una volta. */
const REGOLA_AUTO = 2
const MASSIMO_TESTO = 300, MASSIME = 300, CHAT_PER_BOT = 6

const testo = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '')
const pulito = (x) => testo(x, MASSIMO_TESTO).replace(/\s+/g, ' ').trim()
/** La scadenza di una voce, se è una data che esiste: una rovinata è come non averla. */
const conScade = (x) => { const scade = scadenzaDa(x); return scade ? { scade } : {} }
/** Quello che c'è nello storage, ridotto a voci buone. */
export const todoDa = (x) => (Array.isArray(x) ? x : []).filter((v) => v && typeof v === 'object' && typeof v.id === 'string' && v.id && pulito(v.testo)).slice(0, MASSIME)
  .map((v) => ({ id: v.id.slice(0, 60), testo: pulito(v.testo), nata: typeof v.nata === 'number' ? v.nata : 0, fatta: typeof v.fatta === 'number' ? v.fatta : null, chat: v.chat && typeof v.chat === 'object' && typeof v.chat.id === 'string' && v.chat.id ? { id: v.chat.id.slice(0, 120), bot: testo(v.chat.bot, 120), nome: testo(v.chat.nome, 80), titolo: testo(v.chat.titolo, 120) } : null, ...(typeof v.item === 'string' && v.item ? { item: v.item.slice(0, 200) } : {}), ...conScade(v.scade), ...((v.auto === true || v.auto === REGOLA_AUTO) && typeof v.item === 'string' && v.item ? { auto: v.auto } : {}) }))

export const daFare = (lista) => lista.filter((v) => v.fatta === null)
export const fatte = (lista) => lista.filter((v) => v.fatta !== null).sort((x, y) => y.fatta - x.fatta)

// ---------- le modifiche: da una lista alla prossima, la stessa se non cambia niente ----------
export const aggiungi = (lista, { id, testo: t, chat = null, item = '', auto = false, scade = null }, ora) => (pulito(t) && lista.length < MASSIME ? [...lista, { id, testo: pulito(t), nata: ora, fatta: null, chat, ...(item ? { item } : {}), ...conScade(scade), ...(item && auto ? { auto: REGOLA_AUTO } : {}) }] : lista)
export const riscrivi = (lista, id, t) => (pulito(t) && lista.some((v) => v.id === id && v.testo !== pulito(t)) ? lista.map((v) => (v.id === id ? { ...v, testo: pulito(t) } : v)) : lista)
/** Un altro collegamento per una voce (null: nessuno). La stessa chat: il collegamento resta com'è. */
export const ricollega = (lista, id, chat) => (lista.some((v) => v.id === id && (v.chat?.id ?? '') !== (chat?.id ?? '')) ? lista.map((v) => (v.id === id ? { ...v, chat } : v)) : lista)
/** Un'altra scadenza per una voce (null: nessuna). Il posto nell'elenco non cambia. */
export function scadenza(lista, id, scade) {
  const nuova = scadenzaDa(scade), v = lista.find((x) => x.id === id)
  if (!v || (v.scade?.giorno === nuova?.giorno && v.scade?.ore === nuova?.ore)) return lista
  const { scade: _, ...resto } = v
  return lista.map((x) => (x === v ? { ...resto, ...conScade(nuova) } : x))
}
/** Il tono della scheda «To do»: `passata` se una cosa da fare è scaduta, se no `oggi` se una scade oggi, se no `domani`. Le fatte non contano. */
export function tonoScadenze(lista, ora) {
  const toni = daFare(lista).filter((v) => v.scade).map((v) => mancano(v.scade, ora).tono)
  return ['passata', 'oggi', 'domani'].find((t) => toni.includes(t)) ?? ''
}
/**
 * La data in quello che si sta scrivendo. `rifiutata`: il pezzo che chi scrive ha tolto premendo l'anteprima. `prima`: il testo
 * della voce che si riscrive; una data che c'era già lì, lasciata nel testo, non si prende.
 */
export function dataScritta(testo, ora, rifiutata = '', prima = '') {
  const t = trovaData(pulito(testo), ora)
  return t && t.pezzo !== rifiutata && t.pezzo !== trovaData(prima, ora)?.pezzo ? t : null
}
export const togli = (lista, id) => (lista.some((v) => v.id === id) ? lista.filter((v) => v.id !== id) : lista)
/** Fatta (`fatta`: quando) o da fare (null). È dove deve arrivare, non un rovescio: rifatta su un elenco già così non cambia niente. */
export const spunta = (lista, id, fatta) => (lista.some((v) => v.id === id && (v.fatta === null) !== (fatta === null)) ? lista.map((v) => (v.id === id ? { ...v, fatta } : v)) : lista)
export const pulisciFatte = (lista) => (fatte(lista).length ? daFare(lista) : lista)
/** Una posizione più su (-1) o più giù (1), tra quelle ancora da fare. */
export function sposta(lista, id, passo) {
  const aperte = daFare(lista), i = aperte.findIndex((v) => v.id === id), altra = aperte[i + passo]
  if (i < 0 || !altra) return lista
  return lista.map((v) => (v.id === id ? altra : v.id === altra.id ? aperte[i] : v))
}

/** La voce `id` davanti a `davanti` (vuoto: in fondo), tra quelle ancora da fare. */
export function posa(lista, id, davanti) {
  const aperte = daFare(lista), mia = aperte.find((v) => v.id === id), altre = aperte.filter((v) => v.id !== id)
  const dove = davanti ? altre.findIndex((v) => v.id === davanti) : altre.length
  if (!mia || dove < 0) return lista
  altre.splice(dove, 0, mia)
  if (altre.every((v, i) => v === aperte[i])) return lista
  return lista.map((v) => (v.fatta === null ? altre.shift() : v))
}

// ---------- da un item o da una chat ----------
/** La chiave di un item: `<id del bot>:<uid>`. */
export const chiaveItem = (b, i) => `${b.id}:${i.uid}`
/** Il bot e l'item (se è ancora aperto) di una chiave. */
export function itemDi(q, k) {
  const b = q.bot.find((x) => String(k).startsWith(x.id + ':'))
  return { b, i: b?.item.find((x) => chiaveItem(b, x) === String(k)) }
}
const LISTA = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1 2h6v1H1zM1 5h6v1H1zM1 8h4v1H1zM8.5 6h1v2h2v1h-2v2h-1V9h-2V8h2z"/></svg>'
/** Il tasto che mette tra le cose da fare una voce della coda (`voce`) o una chat (`chat`). */
export const tastoDaFare = (tipo, id, titolo, dove = '') => (id ? `<button type="button" class="atto" data-todo="da-${tipo}" data-id="${e(id)}" data-k="todo-da:${dove}:${e(id)}" aria-label="${e(`${T.todo.addFrom}: ${titolo}`)}" title="${T.todo.addFrom}">${LISTA}</button>` : '')

// ---------- le chat collegate ----------
/** Dalla più recente. */
const inOrdine = (chat) => [...chat].sort((x, y) => (y.quando ?? 0) - (x.quando ?? 0))
const legame = (q, c) => {
  const b = q.bot.find((x) => x.id === c.bot)
  return { id: c.id, bot: c.bot, nome: b ? nomeBreve(b) : c.nome, titolo: c.titolo }
}
/** Il collegamento a una chat aperta, per id. Null: non c'è. */
export const legameDi = (q, id) => {
  const c = id ? (q.conversazioni ?? []).find((x) => x.id === id) : null
  return c ? legame(q, c) : null
}
/** La chat proposta per una cosa nuova: l'ultima in cui ha scritto una persona. Vuoto: nessuna. */
export const chatProposta = (q) => inOrdine((q.conversazioni ?? []).filter((c) => c.origine === 'persona'))[0]?.id ?? ''
/**
 * Le chat tra cui scegliere, un gruppo per bot: i bot nell'ordine di Orca (quello di `q.bot`, la sua barra laterale), di ognuno
 * le ultime sei, dalla più recente. Le chiuse nel quadro non ci sono. Quella scelta, se non è tra queste, la aggiunge `vistaTodo`.
 */
const daScegliere = (q) => q.bot
  .map((b) => ({ nome: nomeBreve(b), chat: inOrdine((q.conversazioni ?? []).filter((c) => c.bot === b.id)).slice(0, CHAT_PER_BOT).map((c) => legame(q, c)) }))
  .filter((g) => g.chat.length)
/** La chat scelta nel menu: quella toccata da chi usa il pannello (vuoto: nessuna), anche se intanto si è chiusa; mai toccato, la proposta. */
export const chatScelta = (q, scelta) => (typeof scelta === 'string' ? scelta : chatProposta(q))
/**
 * Il collegamento di una cosa nuova. `legame`: com'era la chat quando la si è scelta, per quando non è più tra quelle del
 * quadro. `scaduta`: la chat scelta non si può più aprire, e si sceglie di nuovo: non se ne prende un'altra al suo posto.
 */
export function legameNuovo(q, scelta, legame = null) {
  const id = chatScelta(q, scelta), chat = legameDi(q, id) ?? (id && legame?.id === id ? legame : null)
  return { chat, scaduta: Boolean(id) && (!chat || scaduta(chat, q)) }
}
/** Il collegamento di una voce che si riscrive, come `legameNuovo`. Non toccato resta il suo, anche se la chat si è chiusa. */
export function legameModificato(q, v, scelta, legame = null) {
  const suo = v.chat?.id ?? '', id = typeof scelta === 'string' ? scelta : suo
  return { id, ...(id === suo ? { chat: v.chat, scaduta: false } : legameNuovo(q, id, legame)) }
}
/** Una cosa da fare da un item (`voce`, la sua chiave) o da una chat (`chat`, il suo id): il testo e il collegamento. Null: non c'è più. */
export function daAltrove(q, tipo, id) {
  if (tipo === 'chat') {
    const c = (q.conversazioni ?? []).find((x) => x.id === id)
    return c ? { testo: c.titolo || c.richiesta || c.nome, chat: legame(q, c) } : null
  }
  const { b, i } = itemDi(q, id)
  if (!i) return null
  return { testo: titoloPulito(q, b, i), chat: i.chat ? (legameDi(q, i.chat) ?? { id: i.chat, bot: b.id, nome: nomeBreve(b), titolo: '' }) : null, item: chiaveItem(b, i) }
}
/** La chat collegata non si può più aprire: Orca risponde e tra quelle aperte del suo bot non c'è. */
export function scaduta(chat, q) {
  const b = q.bot.find((x) => x.id === chat.bot)
  if (!q.fonti.cli.ok || b?.soloMotore) return false
  return !b || Boolean(b.chatAperte && !b.chatAperte.includes(chat.id))
}

// ---------- gli item previsti, messi da soli ----------
// Una voce porta `item` (la chiave dell'item da cui viene) e, se l'ha messa il pannello da solo, `auto`. In una chiave a parte,
// `todoAuto`, quali item sono già stati messi, `{ <chiave>: quando }`: solo id e ore. Così uno tolto a mano non torna.
export const CHIAVE_AUTO = 'todoAuto'
const MASSIMI_AUTO = 500
/** Oltre queste voci non se ne mettono altre da sole: il posto che resta è di chi scrive a mano. */
const POSTO_AUTO = 250
export const autoDa = (x) => Object.fromEntries((x && typeof x === 'object' && !Array.isArray(x) ? Object.entries(x) : []).filter(([k, n]) => k.length <= 200 && typeof n === 'number' && Number.isFinite(n) && n > 0).sort((x, y) => y[1] - x[1]).slice(0, MASSIMI_AUTO))

/**
 * Un item, per la sua chiave: «previsto», «via» (di sicuro non lo è più), o null: non si sa, e allora non si tocca niente.
 * Chi manca è via solo se Orca dice com'è finito, o se in questo quadro gli item di quel bot si sono letti tutti (`itemLetti`).
 */
export function statoPrevisto(q, k) {
  if (!q.fonti.cli.ok || q.fonti.cli.parziale) return null
  const { b, i } = itemDi(q, k)
  if (!b || b.soloMotore || b.server?.vecchio) return null
  if (i) return i.stato === 'planned' ? 'previsto' : 'via'
  const esito = b.esiti?.[String(k).slice(b.id.length + 1)]?.[0]
  if (esito === 'planned') return null
  if (/^(done|closed|cancell?ed)$/.test(esito ?? '')) return 'via'
  return (q.itemLetti ?? []).includes(b.id) ? 'via' : null
}

/** Un worker ci lavora: una consegna in corso, o partita e non ancora chiusa (per esempio aspetta una risposta). */
const conWorker = (i) => i.consegne.some((c) => c.stato === 'working' || (c.inizio !== null && c.fine === null))
/** Da quando è fermo: l'ultima modifica, che Orca segna anche quando cambia lo stato; se no la nascita. Null: Orca non lo dice. */
const fermoDa = (i) => i.ultimaAttivita ?? i.nato ?? null
/** L'ora a cui il quadro dice il vero: quella della lettura. Un pannello appena aperto può ricevere un quadro di minuti fa, e intanto l'item è partito. */
const oraDelQuadro = (q, ora) => Math.min(ora, q.fonti.cli.quando ?? ora)
/** Da quando il pannello vede previsti (`visti`, per chiave) gli item di cui Orca non dà nessuna ora. Uno che non lo è più ricomincia. */
export function segnaVisti(q, visti, ora) {
  for (const k of visti.keys()) if (statoPrevisto(q, k) === 'via') visti.delete(k)
  for (const b of q.bot) for (const i of b.item) {
    const k = chiaveItem(b, i)
    if (fermoDa(i) === null && !visti.has(k) && statoPrevisto(q, k) === 'previsto') visti.set(k, oraDelQuadro(q, ora))
  }
}
/** Un previsto che entra da solo: nessun worker ci lavora, ed è fermo da `ATTESA_PREVISTO_MS`. */
function daMettere(q, k, ora, visti) {
  const { i } = itemDi(q, k), letto = oraDelQuadro(q, ora)
  return statoPrevisto(q, k) === 'previsto' && !conWorker(i) && letto - (fermoDa(i) ?? visti.get(k) ?? letto) >= ATTESA_PREVISTO_MS
}

/**
 * Un giro: i previsti nuovi (`daMettere`) entrano in fondo, e le voci messe da sole il cui item non è più previsto si spuntano. Una voce
 * spuntata qui perde `auto`: se la si riapre a mano resta aperta. Le voci scritte a mano non si toccano. `lista` e `messi`
 * tornano gli stessi oggetti se non cambia niente. Prima, una volta sola, le voci messe da sole dalle versioni di prima: resta
 * chi entrerebbe anche adesso, gli altri escono, e si scorda che c'erano; di chi non si sa si aspetta di saperlo.
 */
export function prossimoGiro(q, lista, messi, ora, nuovoId, visti = new Map()) {
  if (!q.fonti.cli.ok || q.fonti.cli.parziale) return { lista, messi }
  let dopo = lista
  const vecchie = lista.filter((v) => v.auto === true && statoPrevisto(q, v.item) !== null)
  if (vecchie.length) {
    const fuori = new Set(vecchie.filter((v) => !daMettere(q, v.item, ora, visti)))
    dopo = lista.filter((v) => !fuori.has(v)).map((v) => (vecchie.includes(v) ? { ...v, auto: REGOLA_AUTO } : v))
    const chiavi = new Set([...fuori].map((v) => v.item))
    if (Object.keys(messi).some((k) => chiavi.has(k))) messi = Object.fromEntries(Object.entries(messi).filter(([k]) => !chiavi.has(k)))
  }
  if (dopo.some((v) => v.auto && statoPrevisto(q, v.item) === 'via')) {
    dopo = dopo.map((v) => {
      if (!v.auto || statoPrevisto(q, v.item) !== 'via') return v
      const { auto: _, ...resto } = v
      return { ...resto, fatta: v.fatta ?? ora }
    })
  }
  const previsti = q.bot.flatMap((b) => b.item.map((i) => chiaveItem(b, i))).filter((k) => k.length <= 200 && daMettere(q, k, ora, visti))
  const nuovi = {}
  for (const k of previsti.slice(0, MASSIMI_AUTO)) {
    if (Object.hasOwn(messi, k)) continue
    const v = daAltrove(q, 'voce', k)
    // Già messo a mano. Le voci di prima non hanno `item`: si riconoscono dal testo e dalla chat.
    const cera = dopo.some((x) => x.item === k || (!x.item && x.testo === pulito(v.testo) && (x.chat?.id ?? '') === (v.chat?.id ?? '')))
    if (!cera) {
      const con = dopo.length < POSTO_AUTO ? aggiungi(dopo, { id: nuovoId(), ...v, auto: true }, ora) : dopo
      // Non c'è posto: niente segno, si riprova quando se ne fa.
      if (con === dopo) continue
      dopo = con
    }
    nuovi[k] = ora
  }
  if (!Object.keys(nuovi).length) return { lista: dopo, messi }
  // Oltre il limite escono prima quelli che non sono più previsti, poi quelli di cui non si sa, i più vecchi per primi.
  const peso = (k) => ({ previsto: 2, via: 0 })[statoPrevisto(q, k)] ?? 1
  const tutti = Object.entries({ ...messi, ...nuovi }).map(([k, n]) => [k, n, peso(k)]).sort((x, y) => y[2] - x[2] || y[1] - x[1])
  return { lista: dopo, messi: Object.fromEntries(tutti.slice(0, MASSIMI_AUTO).map(([k, n]) => [k, n])) }
}

// ---------- chi scrive: uno alla volta ----------
/** Il worker dà il turno per 5 secondi: chi scrive da solo oltre questi non scrive più. */
const TURNO_BUONO_MS = 2000
/**
 * `chiedi({ id, lascia? })` chiede il turno al worker, che lo dà a un pannello alla volta e non sa per cosa. Senza turno una
 * modifica a mano si salva lo stesso (come prima che ci fosse); quella che si fa da sola (`obbligo`) no: ci riprova il giro dopo.
 */
export const conTurno = (chiedi) => async (fai, obbligo = false) => {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  let dato = false
  try {
    dato = (await chiedi({ id }))?.dato === true
  } catch {
    // Il worker non risponde.
  }
  const da = Date.now()
  try {
    return dato || !obbligo ? await fai(() => !obbligo || Date.now() - da < TURNO_BUONO_MS) : false
  } finally {
    void Promise.resolve().then(() => chiedi({ id, lascia: true })).catch(() => {})
  }
}

/**
 * L'elenco nello storage, come un cassetto (cassetto.js), ma con più finestre aperte nessuna copre l'altra: ogni modifica si
 * vede subito, e si salva nel suo turno rifacendola su quello che c'è nello storage in quel momento.
 */
export async function cassettoTodo({ storage, turno, cambiate = () => {}, nuovoId }) {
  // `certo`: l'ultimo elenco che si sa salvato.
  let valore = [], certo = valore, letto = false, giro = 0, inVolo = 0, fila = Promise.resolve(), messi = null, gira = false
  const visti = new Map()
  const leggi = async () => {
    const mio = giro, dentro = todoDa(await storage.get(CHIAVE_TODO))
    if (letto && (mio !== giro || inVolo)) return false
    valore = certo = dentro
    return (letto = true)
  }
  const rileggi = () => leggi().then((nuovo) => nuovo && cambiate()).catch(() => {})
  try {
    await leggi()
  } catch {
    // Lo storage non risponde: si riprova alla prima modifica, e fino ad allora non si scrive.
  }
  try {
    storage?.onDidChange?.((cambio) => {
      if (cambio && typeof cambio.key === 'string' && cambio.key !== CHIAVE_TODO) return
      void rileggi()
    })
  } catch {
    // Un Orca senza questo evento: le modifiche fatte altrove arrivano alla prossima lettura.
  }
  return {
    get valore() { return valore },
    /** `fai`: da un elenco al prossimo (lo stesso: niente da fare); si può chiamare due volte. Torna false se non si è salvato, e allora l'elenco torna quello che c'è nello storage. */
    async cambia(fai) {
      try {
        if (!letto) await leggi()
        const nuovo = fai(valore)
        if (nuovo === valore) return true
        valore = nuovo
        giro++
        inVolo++
        cambiate()
        let salvato = null
        const scrivi = fila.then(() => turno(async () => {
          const dentro = todoDa(await storage.get(CHIAVE_TODO)), poi = fai(dentro)
          if (poi !== dentro) await storage.set(CHIAVE_TODO, poi)
          salvato = certo = poi
        })).finally(() => inVolo--)
        fila = scrivi.catch(() => {})
        await scrivi
        if (!inVolo && salvato) {
          valore = salvato
          giro++
          cambiate()
        }
        return true
      } catch {
        // Con altre modifiche in volo ci pensa l'ultima: riparte anche lei da quello che c'è nello storage.
        if (letto && !inVolo) {
          const mio = giro
          await leggi().catch(() => {
            // Non si può nemmeno rileggere: vale l'ultimo elenco che si sa salvato.
            if (mio === giro && !inVolo) valore = certo
          })
          cambiate()
        }
        return false
      }
    },
    /** A ogni quadro nuovo: i previsti (`prossimoGiro`). Il turno si chiede solo se c'è qualcosa da scrivere. */
    async previsti(q, ora) {
      if (q.fonti.cli.ok && !q.fonti.cli.parziale) segnaVisti(q, visti, ora)
      if (!letto || gira || !q.fonti.cli.ok) return
      if (messi) {
        const p = prossimoGiro(q, valore, messi, ora, nuovoId, visti)
        if (p.lista === valore && p.messi === messi) return
      }
      gira = true
      try {
        await turno(async (buono) => {
          const lista = todoDa(await storage.get(CHIAVE_TODO)), prima = autoDa(await storage.get(CHIAVE_AUTO))
          const p = prossimoGiro(q, lista, prima, ora, nuovoId, visti)
          if (!buono()) return
          // Prima l'elenco: se ci si ferma a metà, al giro dopo la voce c'è già e si segna soltanto.
          if (p.lista !== lista) await storage.set(CHIAVE_TODO, p.lista)
          if (p.messi !== prima) await storage.set(CHIAVE_AUTO, p.messi)
          messi = p.messi
        }, true)
        await rileggi()
      } catch {
        // Lo storage non risponde: ci riprova il giro dopo.
      } finally {
        gira = false
      }
    }
  }
}

// ---------- la vista ----------
const nomeChat = (c) => `${c.nome}${c.titolo ? ` · ${c.titolo}` : ''}`
function collegata(chat, q) {
  if (!chat) return ''
  if (scaduta(chat, q)) return `<span class="todo-chat scaduta"><span class="taglia">${e(nomeChat(chat))}</span> <b>${T.todo.linkGone}</b></span>`
  const b = q.bot.find((x) => x.id === chat.bot), adesso = legameDi(q, chat.id)
  return `<button type="button" class="collega todo-chat taglia"${azApri(chatDi(b, chat.id))} title="${T.tabellone.openChat}">${e(nomeChat(adesso ?? chat))} ›</button>`
}
/** Le voci del menu delle chat, uguali per una cosa nuova e per una che si riscrive: nessuna, i gruppi, e sempre quella scelta. */
function opzioni(q, scelta, chat, chiusa) {
  const gruppi = daScegliere(q)
  // La chat scelta sta sempre nel menu: anche quando non è più tra le recenti, e quando si è chiusa, col segno che lo dice.
  const inPiu = scelta && (chiusa || !gruppi.some((g) => g.chat.some((c) => c.id === scelta))) ? `${chiusa ? `${T.todo.linkGone}${chat ? ' · ' : ''}` : ''}${chat ? nomeChat(chat) : ''}` : ''
  const opzione = (id, t) => `<option value="${e(id)}"${id === scelta ? ' selected' : ''}>${e(t)}</option>`
  return `${opzione('', T.todo.noLink)}${inPiu ? opzione(scelta, inPiu) : ''}${gruppi.map((g) => `<optgroup label="${e(g.nome)}">${g.chat.filter((c) => !inPiu || c.id !== scelta).map((c) => opzione(c.id, nomeChat(c))).join('')}</optgroup>`).join('')}`
}
/** Il menu per cambiare la chat di una voce. */
function menuModifica(v, q, vista) {
  const { id, chat } = legameModificato(q, v, vista.todoModificaChat, vista.todoModificaLegame), chiusa = Boolean(id) && (!chat || scaduta(chat, q))
  return `<label class="scegli"><span class="suono">${T.todo.linkTo}</span><select data-todo-chat="modifica" data-id="${e(v.id)}" data-k="todo-chat:${e(v.id)}"${chiusa ? ' class="scaduta"' : ''} data-scelta-di="${e(id)}">${opzioni(q, id, chat, chiusa)}</select></label>`
}
// ---------- la scadenza ----------
const giornoIntero = (giorno, conAnno = true) => {
  const [anno, mese, g] = giorno.split('-').map(Number)
  return T.todo.dayOf(T.tempo.date(g, mese - 1, conAnno ? anno : 0), T.todo.weekdays[settimana(giorno)])
}
const conOre = (t, scade) => (scade.ore ? `${t} · ${scade.ore}` : t)
/** «2 days left», «due today · 15:00», «1 day overdue». */
function quantoManca(scade, ora) {
  const { giorni, tono } = mancano(scade, ora), t = T.todo
  return conOre(tono === 'passata' ? (giorni ? t.overdue(-giorni) : t.overdueToday) : giorni === 0 ? t.dueToday : giorni === 1 ? t.dueTomorrow : t.daysLeft(giorni), scade)
}
/** Il tasto della scadenza: quanto manca, o quello discreto per metterla. Di una cosa fatta dice solo il giorno, senza colore. */
function tastoData(v, ora, aperto) {
  const { scade } = v, fatta = v.fatta !== null, nata = T.todo.added(giornoOra(v.nata, ora))
  const parole = !scade ? T.todo.setDate : fatta ? conOre(T.todo.dueOn(giornoIntero(scade.giorno, false)), scade) : quantoManca(scade, ora)
  const intera = scade ? conOre(giornoIntero(scade.giorno), scade) : ''
  const tono = scade && !fatta ? mancano(scade, ora).tono : ''
  return `<button type="button" class="todo-data num${scade ? '' : ' da-mettere'}${tono ? ` ${tono}` : ''}" data-todo="data" data-id="${e(v.id)}" data-k="todo-data:${e(v.id)}" aria-expanded="${aperto}" aria-label="${e(`${T.todo.dueDate}: ${scade ? `${parole}, ${intera}` : T.todo.setDate}. ${v.testo}`)}" title="${e(scade ? `${intera}\n${nata}` : T.todo.dueDate)}">${e(parole)}</button>`
}
/** Le scelte della scadenza, sotto la riga e non sopra la pagina: così nessun bordo le taglia. Le pronte tengono l'ora scritta nel campo. */
function sceltaData(v, ora) {
  const id = e(v.id), oggi = oggiDi(ora)
  return `<div class="todo-date" role="group" aria-label="${e(`${T.todo.dueDate}: ${v.testo}`)}" data-ferma data-date="${id}"><span class="todo-pronte">${pronte(ora).map(([nome, giorno]) => `<button type="button" class="tasto" data-todo="giorno" data-id="${id}" data-giorno="${giorno}" data-k="todo-giorno:${id}:${nome}" aria-pressed="${v.scade?.giorno === giorno}" title="${e(giornoIntero(giorno, giorno.slice(0, 4) !== oggi.slice(0, 4)))}">${T.todo[nome]} <small class="num">${T.todo.shortDay(...giorno.split('-').slice(1).map(Number))}</small></button>`).join('')}</span>
      <span class="todo-campi"><label><span>${T.todo.pickDate}</span><input type="date" data-campo="giorno" data-k="todo-campo-giorno:${id}" min="2000-01-01" max="2099-12-31" value="${v.scade?.giorno ?? ''}"></label><label><span>${T.todo.pickTime}</span><input type="time" data-campo="ore" data-k="todo-campo-ore:${id}" value="${v.scade?.ore ?? ''}"></label><button type="button" class="tasto" data-todo="giorno" data-id="${id}" data-k="todo-giorno:${id}:campi">${T.todo.setIt}</button>${v.scade ? `<button type="button" class="tasto" data-todo="senza-data" data-id="${id}" data-k="todo-senza:${id}">${T.todo.clearDate}</button>` : ''}</span></div>`
}
/** L'anteprima della data letta mentre si scrive: un clic la rifiuta, e la frase resta intera. Il posto c'è sempre. */
const anteprima = (quale, trovata, ora) => `<div class="todo-presa" role="status">${trovata ? `<button type="button" data-todo="rifiuta-data" data-id="${quale}" data-k="todo-rifiuta:${quale}" title="${T.todo.dropDate}">${e(`${T.todo.dueDate}: ${conOre(giornoIntero(trovata.scade.giorno, trovata.scade.giorno.slice(0, 4) !== oggiDi(ora).slice(0, 4)), trovata.scade)}`)} <span aria-hidden="true">✕</span><span class="suono">${T.todo.dropDate}</span></button>` : ''}</div>`

const SEGNI = {
  spunta: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.4 13.1 1.5 8.2l1.9-1.9 3 3 6.2-6.2 1.9 1.9z"/></svg>',
  modifica: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11.4 1.2l3.4 3.4-8.9 8.9L1.2 14.8l1.3-4.7zM10 4.6l1.4 1.4 1-1L11 3.6z"/></svg>',
  elimina: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 1.9 8 6.4l4.5-4.5 1.6 1.6L9.6 8l4.5 4.5-1.6 1.6L8 9.6l-4.5 4.5-1.6-1.6L6.4 8 1.9 3.5z"/></svg>',
  lascia: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.2 1.6v3.2h4.1a4.4 4.4 0 0 1 0 8.8H4.6v-2h5.7a2.4 2.4 0 0 0 0-4.8H6.2V10L1.4 5.8z"/></svg>',
  maniglia: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 2h2.4v2.4H4.5zM9.1 2h2.4v2.4H9.1zM4.5 6.8h2.4v2.4H4.5zM9.1 6.8h2.4v2.4H9.1zM4.5 11.6h2.4V14H4.5zM9.1 11.6h2.4V14H9.1z"/></svg>'
}
const atto = (azione, v, segno, dice) => `<button type="button" class="atto" data-todo="${azione}" data-id="${e(v.id)}" data-k="todo-${azione}:${e(v.id)}" aria-label="${e(`${dice}: ${v.testo}`)}" title="${dice}">${segno}</button>`

function voce(v, q, ora, vista, i = 0, quante = 0) {
  const fatta = v.fatta !== null, modifica = vista.todoModifica === v.id
  return `<li class="todo-v${fatta ? ' fatta' : ''}"${fatta ? '' : ` data-riga="${e(v.id)}"`}>${fatta ? '' : `<button type="button" class="maniglia" data-maniglia data-id="${e(v.id)}" data-k="todo-maniglia:${e(v.id)}" aria-label="${e(T.todo.moveOf(v.testo, i + 1, quante))}" title="${T.todo.move}">${SEGNI.maniglia}</button>`}<button type="button" class="todo-spunta" role="checkbox" aria-checked="${fatta}" data-todo="spunta" data-id="${e(v.id)}" data-k="todo-spunta:${e(v.id)}" aria-label="${e(v.testo)}">${fatta ? SEGNI.spunta : ''}</button>
      <div class="todo-c">${modifica ? `<input type="text" class="todo-in" data-todo-in="modifica" data-id="${e(v.id)}" data-k="todo-in:${e(v.id)}" maxlength="${MASSIMO_TESTO}" value="${e(vista.todoBozza ?? v.testo)}" aria-label="${T.todo.edit}" autocomplete="off">${anteprima('modifica', dataScritta(vista.todoBozza ?? v.testo, ora, vista.todoBozzaNoData, v.testo), ora)}` : `<span class="todo-t">${e(v.testo)}</span>`}<span class="todo-s">${modifica ? menuModifica(v, q, vista) : collegata(v.chat, q)}${v.auto && !fatta ? `<span class="todo-previsto" title="${T.todo.autoAdded}">${T.stato.planned}</span>` : ''}${v.scade ? '' : `<span class="num" title="${giornoOra(v.nata, ora)}">${T.todo.added(fa(v.nata, ora))}</span>`}${tastoData(v, ora, vista.todoData === v.id)}</span></div>
      <span class="atti">${modifica ? atto('salva', v, SEGNI.spunta, T.todo.save) + atto('lascia', v, SEGNI.lascia, T.todo.cancel) : atto('modifica', v, SEGNI.modifica, T.todo.edit) + atto('elimina', v, SEGNI.elimina, T.todo.remove)}</span>${vista.todoData === v.id ? sceltaData(v, ora) : ''}</li>`
}

/**
 * La vista «To do». Tre pezzi sempre presenti (la riga per scrivere, quelle da fare, quelle fatte): un ridisegno mentre si
 * scrive tocca solo i pezzi cambiati, e il testo a metà resta. `vista`: `todo` (l'elenco), `todoNuova` e `todoBozza` (i testi a
 * metà), `todoChat` (la chat scelta nel menu) e `todoLegame` (com'era), `todoModifica` (quale si sta riscrivendo), `todoModificaChat` e `todoModificaLegame` (la chat scelta per quella), `todoChiuse` (le fatte, richiuse),
 * `todoData` (di quale si sceglie la scadenza), `todoNoData` e `todoBozzaNoData` (la data letta e rifiutata).
 */
export function vistaTodo(q, ora, vista = {}) {
  const lista = vista.todo ?? [], aperte = daFare(lista), finite = fatte(lista), scelta = chatScelta(q, vista.todoChat)
  const nuova = legameNuovo(q, vista.todoChat, vista.todoLegame)
  return `<section class="todo-nuova" aria-label="${T.todo.add}"><h2>${T.todo.title} <small class="num">${aperte.length}</small></h2>
      <div class="todo-riga"><input type="text" class="todo-in" id="todo-nuova" data-todo-in="nuova" data-k="todo-nuova" maxlength="${MASSIMO_TESTO}" value="${e(vista.todoNuova ?? '')}" placeholder="${T.todo.placeholder}" aria-label="${T.todo.placeholder}" autocomplete="off">
      <label class="scegli"><span class="suono">${T.todo.linkTo}</span><select id="todo-chat" data-todo-chat data-k="todo-chat"${nuova.scaduta ? ' class="scaduta" aria-invalid="true"' : ''} data-scelta-di="${e(scelta)}">${opzioni(q, scelta, nuova.chat, nuova.scaduta)}</select></label>
      <button type="button" class="tasto" data-todo="aggiungi" data-k="todo-aggiungi">${T.todo.add}</button></div>${anteprima('nuova', dataScritta(vista.todoNuova ?? '', ora, vista.todoNoData), ora)}<p class="todo-avviso" role="status">${nuova.scaduta ? T.todo.pickAgain : ''}</p></section>
    <section class="todo-aperte" aria-label="${T.todo.title}">${aperte.length ? `<ol class="todo-l">${aperte.map((v, i) => voce(v, q, ora, vista, i, aperte.length)).join('')}</ol>` : `<div class="quieto"><b>${T.todo.empty}</b><span>${T.todo.emptyHint}</span></div>`}</section>
    <section class="todo-fatte" aria-label="${T.todo.completed}">${finite.length ? `<div class="todo-ft"><button type="button" class="corsia-testa" data-todo="fatte" data-k="todo-fatte" aria-expanded="${!vista.todoChiuse}"><span class="apre" aria-hidden="true">${vista.todoChiuse ? '▸' : '▾'}</span><span class="nome">${T.todo.completed}</span><span class="quanti num">${finite.length}</span></button><button type="button" class="collega" data-todo="pulisci" data-k="todo-pulisci">${T.todo.clear}</button></div>${vista.todoChiuse ? '' : `<ul class="todo-l">${finite.map((v) => voce(v, q, ora, vista)).join('')}</ul>`}` : ''}</section>`
}
