// Le cose da fare: un elenco di chi usa il pannello, ognuna col collegamento alla chat di cui parla. Sta solo nello storage del
// plugin: il pannello lo legge e lo scrive da sé, il worker non lo vede, non finisce nei log e non arriva a nessun bot.
import { T } from './testi.js'
import { azApri, chatDi, e, fa, giornoOra, nomeBreve, titoloPulito } from './viste.js'

export const CHIAVE_TODO = 'todo'
const MASSIMO_TESTO = 300, MASSIME = 300, CHAT_PER_BOT = 6

const testo = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '')
const pulito = (x) => testo(x, MASSIMO_TESTO).replace(/\s+/g, ' ').trim()
/** Quello che c'è nello storage, ridotto a voci buone. */
export const todoDa = (x) => (Array.isArray(x) ? x : []).filter((v) => v && typeof v === 'object' && typeof v.id === 'string' && v.id && pulito(v.testo)).slice(0, MASSIME)
  .map((v) => ({ id: v.id.slice(0, 60), testo: pulito(v.testo), nata: typeof v.nata === 'number' ? v.nata : 0, fatta: typeof v.fatta === 'number' ? v.fatta : null, chat: v.chat && typeof v.chat === 'object' && typeof v.chat.id === 'string' && v.chat.id ? { id: v.chat.id.slice(0, 120), bot: testo(v.chat.bot, 120), nome: testo(v.chat.nome, 80), titolo: testo(v.chat.titolo, 120) } : null }))

export const daFare = (lista) => lista.filter((v) => v.fatta === null)
export const fatte = (lista) => lista.filter((v) => v.fatta !== null).sort((x, y) => y.fatta - x.fatta)

// ---------- le modifiche: da una lista alla prossima, la stessa se non cambia niente ----------
export const aggiungi = (lista, { id, testo: t, chat = null }, ora) => (pulito(t) && lista.length < MASSIME ? [...lista, { id, testo: pulito(t), nata: ora, fatta: null, chat }] : lista)
export const riscrivi = (lista, id, t) => (pulito(t) && lista.some((v) => v.id === id && v.testo !== pulito(t)) ? lista.map((v) => (v.id === id ? { ...v, testo: pulito(t) } : v)) : lista)
/** Un altro collegamento per una voce (null: nessuno). La stessa chat: il collegamento resta com'è. */
export const ricollega = (lista, id, chat) => (lista.some((v) => v.id === id && (v.chat?.id ?? '') !== (chat?.id ?? '')) ? lista.map((v) => (v.id === id ? { ...v, chat } : v)) : lista)
export const togli = (lista, id) => (lista.some((v) => v.id === id) ? lista.filter((v) => v.id !== id) : lista)
export const spunta = (lista, id, ora) => (lista.some((v) => v.id === id) ? lista.map((v) => (v.id === id ? { ...v, fatta: v.fatta === null ? ora : null } : v)) : lista)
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
  return { testo: titoloPulito(q, b, i), chat: i.chat ? (legameDi(q, i.chat) ?? { id: i.chat, bot: b.id, nome: nomeBreve(b), titolo: '' }) : null }
}
/** La chat collegata non si può più aprire: Orca risponde e tra quelle aperte del suo bot non c'è. */
export function scaduta(chat, q) {
  const b = q.bot.find((x) => x.id === chat.bot)
  if (!q.fonti.cli.ok || b?.soloMotore) return false
  return !b || Boolean(b.chatAperte && !b.chatAperte.includes(chat.id))
}

// ---------- la vista ----------
const nomeChat = (c) => `${c.nome}${c.titolo ? ` · ${c.titolo}` : ''}`
function collegata(chat, q) {
  if (!chat) return ''
  if (scaduta(chat, q)) return `<span class="todo-chat scaduta"><span class="taglia">${e(nomeChat(chat))}</span> <b>${T.todo.linkGone}</b></span>`
  const b = q.bot.find((x) => x.id === chat.bot), adesso = legameDi(q, chat.id)
  return `<button type="button" class="collega todo-chat taglia"${azApri(chatDi(b, chat.id), 'bot:' + (b?.nome ?? chat.nome))} title="${T.tabellone.openChat}">${e(nomeChat(adesso ?? chat))} ›</button>`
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
      <div class="todo-c">${modifica ? `<input type="text" class="todo-in" data-todo-in="modifica" data-id="${e(v.id)}" data-k="todo-in:${e(v.id)}" maxlength="${MASSIMO_TESTO}" value="${e(vista.todoBozza ?? v.testo)}" aria-label="${T.todo.edit}" autocomplete="off">` : `<span class="todo-t">${e(v.testo)}</span>`}<span class="todo-s">${modifica ? menuModifica(v, q, vista) : collegata(v.chat, q)}<span class="num" title="${giornoOra(v.nata, ora)}">${T.todo.added(fa(v.nata, ora))}</span></span></div>
      <span class="atti">${modifica ? atto('salva', v, SEGNI.spunta, T.todo.save) + atto('lascia', v, SEGNI.lascia, T.todo.cancel) : atto('modifica', v, SEGNI.modifica, T.todo.edit) + atto('elimina', v, SEGNI.elimina, T.todo.remove)}</span></li>`
}

/**
 * La vista «To do». Tre pezzi sempre presenti (la riga per scrivere, quelle da fare, quelle fatte): un ridisegno mentre si
 * scrive tocca solo i pezzi cambiati, e il testo a metà resta. `vista`: `todo` (l'elenco), `todoNuova` e `todoBozza` (i testi a
 * metà), `todoChat` (la chat scelta nel menu) e `todoLegame` (com'era), `todoModifica` (quale si sta riscrivendo), `todoModificaChat` e `todoModificaLegame` (la chat scelta per quella), `todoChiuse` (le fatte, richiuse).
 */
export function vistaTodo(q, ora, vista = {}) {
  const lista = vista.todo ?? [], aperte = daFare(lista), finite = fatte(lista), scelta = chatScelta(q, vista.todoChat)
  const nuova = legameNuovo(q, vista.todoChat, vista.todoLegame)
  return `<section class="todo-nuova" aria-label="${T.todo.add}"><h2>${T.todo.title} <small class="num">${aperte.length}</small></h2>
      <div class="todo-riga"><input type="text" class="todo-in" id="todo-nuova" data-todo-in="nuova" data-k="todo-nuova" maxlength="${MASSIMO_TESTO}" value="${e(vista.todoNuova ?? '')}" placeholder="${T.todo.placeholder}" aria-label="${T.todo.placeholder}" autocomplete="off">
      <label class="scegli"><span class="suono">${T.todo.linkTo}</span><select id="todo-chat" data-todo-chat data-k="todo-chat"${nuova.scaduta ? ' class="scaduta" aria-invalid="true"' : ''} data-scelta-di="${e(scelta)}">${opzioni(q, scelta, nuova.chat, nuova.scaduta)}</select></label>
      <button type="button" class="tasto" data-todo="aggiungi" data-k="todo-aggiungi">${T.todo.add}</button></div><p class="todo-avviso" role="status">${nuova.scaduta ? T.todo.pickAgain : ''}</p></section>
    <section class="todo-aperte" aria-label="${T.todo.title}">${aperte.length ? `<ol class="todo-l">${aperte.map((v, i) => voce(v, q, ora, vista, i, aperte.length)).join('')}</ol>` : `<div class="quieto"><b>${T.todo.empty}</b><span>${T.todo.emptyHint}</span></div>`}</section>
    <section class="todo-fatte" aria-label="${T.todo.completed}">${finite.length ? `<div class="todo-ft"><button type="button" class="corsia-testa" data-todo="fatte" data-k="todo-fatte" aria-expanded="${!vista.todoChiuse}"><span class="apre" aria-hidden="true">${vista.todoChiuse ? '▸' : '▾'}</span><span class="nome">${T.todo.completed}</span><span class="quanti num">${finite.length}</span></button><button type="button" class="collega" data-todo="pulisci" data-k="todo-pulisci">${T.todo.clear}</button></div>${vista.todoChiuse ? '' : `<ul class="todo-l">${finite.map((v) => voce(v, q, ora, vista)).join('')}</ul>`}` : ''}</section>`
}
