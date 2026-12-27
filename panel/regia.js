// La colla del pannello: chiede il quadro al worker, lo ridisegna quando cambia e inoltra i clic.
// Tutto l'HTML viene da viste.js. Il pannello non chiama mai la rete né la CLI: parla solo col worker.
import { automazioni } from './automazioni.js'
import * as V from './viste.js'
import { T } from './testi.js'
import { avviaColori, sezioneColori } from './colors.js'
import { sezioneModelli, PREF_MODELLI } from './models.js'
import { cassetto } from './cassetto.js'
import { dipingi, FESTA_ASPETTA_MS, FESTA_MS, finiti, PROVA_FUOCO_MS } from './effetti.js'
import { sezioneEspressioni } from './espressioni.js'
import * as TODO from './todo.js'
import { montaTrascina } from './trascina.js'
import { montaPrefs, conProvaFuoco, sezioneSollecito } from './prefs.js'
import { avviaLingua, sezioneLingua } from './lingua.js'

const api = globalThis.orca
const $ = (id) => document.getElementById(id)
const VISTE = { panoramica: V.panoramica, coda: V.coda, ufficio: V.ufficio, todo: TODO.vistaTodo, automazioni, contesto: V.contesto, incroci: V.incroci }

// Fermo: lo chiede il sistema («riduci movimento») oppure l'impostazione «Animations: off» del plugin, che
// arriva col quadro e mette la classe `fermo` sulla pagina (il CSS ferma tutto anche lì).
const diSistema = matchMedia('(prefers-reduced-motion: reduce)').matches
let fermo = diSistema
function animazioni(q) {
  fermo = diSistema || Boolean(q && q.fermo)
  document.documentElement.classList.toggle('fermo', fermo)
}

let quadro = null
// Il riquadro «[ prefs ]» (montato in fondo): un cambio di preferenza può arrivare prima che sia montato.
let prefs = null
let vista = 'panoramica'
// `aperte`: le voci della coda con la domanda aperta (per uid), così un ridisegno non le richiude.
// Della coda: `filtro` («oggi», «decidere», «corso», «previste»; vuoto: tutte), `progetto` (una corsia sola;
// undefined: tutte) e `chiuse`, le corsie richiuse, che restano nello storage del plugin (storage:own) tra una volta e l'altra.
// Dell'Office: `lista` (l'elenco di schede al posto della mappa) e `scelto` (l'avatar col menu aperto; `ordine`: le sue righe com'erano all'apertura; `menuTutte`: si vedono tutte).
// Della sandbox: `prova`, l'id della prova di cui è aperta la scheda (da qualsiasi vista).
// Della coda anche `pagine`: per uid, perché la pagina dell'item in Orca non si è aperta, fino al prossimo tentativo.
// Dell'Office anche `schedeBot`, le schede dei bot aperte o richiuse a mano (per id, nello storage del plugin: la chiave ha ancora il nome di quando stavano nella Overview), e `mostra`,
// la scheda a cui si è appena arrivati dal diagramma.
const scelte = { pagine: {}, scavalco: '', lista: false, scelto: '', ordine: null, menuTutte: false, tipo: '', fonte: '', nuovi: false, auto: '', tutti: false, stato: '', aperte: [], filtro: '', progetto: undefined, chiuse: [], prova: '', schedeBot: {}, mostra: '', todoNuova: '', todoChat: undefined, todoLegame: null, todoModifica: '', todoBozza: undefined, todoChiuse: false }
const CHIAVE_CHIUSE = 'coda.corsieChiuse'
const CHIAVE_SCHEDE = 'panoramica.schedeBot'
// Le cose da fare: solo nello storage del plugin (todo.js: `cassettoTodo`), montate in fondo.
let todo = null
// I messaggi letti: anche loro solo nello storage del plugin (viste.js: `lettiDa`).
let letti = null
// Piattaforma e modello sulle schede: mostrarli o no, in breve o per intero (models.js; nello storage del pannello).
let prefModelli = { ...PREF_MODELLI }
// Gli agenti avviati dai bot che sono appena nati, che hanno appena finito o che non ci sono più: per un
// attimo il diagramma li disegna con la loro animazione (viste.js: nasce, spegne, esce).
// `passati`: chi è appena entrato nella stanza Sandbox dell'Office, o ne è appena uscito.
const mosse = { nati: new Map(), spenti: new Map(), usciti: [], entrati: new Map(), partiti: [], passati: new Map() }
const DURA_MOSSA = 1400
// Le espressioni e gli effetti dell'Office: accesi o no (espressioni.js).
let espressioni = true
// I fuochi d'artificio di chi ha appena finito un item (effetti.js): `visti`, gli item del quadro di prima; `inAttesa`, quelli
// da festeggiare, che aspettano al massimo un minuto che si guardi la mappa; `inFesta`, quelli di adesso. Una volta sola.
const feste = { visti: null, inAttesa: [], inFesta: [] }
function annotaFiniti(q) {
  const { visti, festa } = finiti(feste.visti, q)
  feste.visti = visti
  feste.inAttesa.push(...festa.map((f) => ({ ...f, fino: Date.now() + FESTA_ASPETTA_MS })))
}
/** La mappa sta per essere disegnata: partono i fuochi in attesa. Coi movimenti o gli effetti spenti se ne vanno senza farsi vedere. */
function accendiFeste() {
  if (feste.inFesta.length || !feste.inAttesa.length) return
  const ora = Date.now(), pronte = feste.inAttesa.filter((f) => f.fino > ora)
  feste.inAttesa = []
  if (fermo || !espressioni || !pronte.length) return
  feste.inFesta = pronte
  setTimeout(() => { feste.inFesta = []; disegna() }, FESTA_MS + 100)
}
// Il fuoco di prova: cinque secondi sulla mappa dell'Office, poi si spegne da sé. Solo a schermo: niente dati, niente avvisi.
let timerProva = 0
function provaFuoco() {
  if (timerProva || !espressioni) return
  timerProva = setTimeout(() => { timerProva = 0; disegna(); prefs?.ridisegna() }, PROVA_FUOCO_MS)
  vista = 'ufficio'
  scelte.lista = false
  prefs?.chiudi()
  disegna()
  document.querySelector('.mappa')?.scrollIntoView({ block: 'nearest' })
}
let timerMosse = 0
// Il menu accanto a un avatar dell'Office, e l'elemento di cui si vede il fumetto (sotto, dove si disegnano).
const menu = document.createElement('div')
menu.className = 'menu-avatar'
menu.hidden = true
document.body.append(menu)
let sotto = null
const ultimo = { vista: '', fonti: '', schede: '', piede: '', prova: '' }
let timerAvviso = 0

// L'HTML di ogni riquadro all'ultimo disegno, già letto dal browser: `rattoppa` lo confronta con quello nuovo.
const modelli = new Map()
// Le cose da fare si riordinano trascinandole (trascina.js).
const trascina = montaTrascina({ posa: (id, davanti) => void cambiaTodo((l) => TODO.posa(l, id, davanti)), fine: () => disegna() })
function leggi(html) {
  const t = document.createElement('template')
  if (!t.content) return null
  t.innerHTML = html
  return t.content
}
/**
 * Porta i figli di `vivo` (nella pagina) da `prima` a `dopo`, due letture dello stesso riquadro: dove i due
 * modelli sono uguali il nodo vivo non si tocca (tiene quello che gli è stato messo dopo: le classi dei lampi,
 * la foto caricata, un <details> aperto, un'animazione a metà); dove cambia un attributo o un testo si cambia
 * quello; dove cambia la forma si sostituisce il pezzo. Falso se `vivo` non ha più i figli di `prima`: chi
 * chiama riscrive tutto.
 */
function rattoppa(vivo, prima, dopo) {
  const a = prima.childNodes, b = dopo.childNodes, v = vivo.childNodes
  if (v.length !== a.length || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i], z = v[i]
    if (x.isEqualNode(y)) continue
    if (x.nodeName !== y.nodeName || z.nodeName !== x.nodeName) {
      vivo.replaceChild(document.importNode(y, true), z)
      continue
    }
    if (y.nodeType !== 1) {
      z.nodeValue = y.nodeValue
      continue
    }
    for (const { name, value } of y.attributes) if (x.getAttribute(name) !== value) z.setAttribute(name, value)
    for (const { name } of x.attributes) if (!y.hasAttribute(name)) z.removeAttribute(name)
    if (!rattoppa(z, x, y)) z.replaceChildren(...[...y.childNodes].map((n) => document.importNode(n, true)))
  }
  return true
}

function metti(el, html, chiave) {
  // Ridisegna solo se cambia: uno scorrimento o un fuoco non saltano a ogni giro.
  if (ultimo[chiave] === html) return
  ultimo[chiave] = html
  // Un ridisegno non deve far perdere il punto: restano lo scorrimento dei riquadri che si scorrono
  // e il fuoco della tastiera, ritrovati per chiave.
  const scorsi = [...el.querySelectorAll('[data-scorre]')].map((r) => [r.dataset.scorre, r.scrollTop])
  const fuoco = el.contains(document.activeElement) ? document.activeElement.dataset.k : ''
  // Si toccano solo i nodi cambiati: quelli uguali restano dove sono, con le loro animazioni in corso. Se il
  // riquadro non è più quello dell'ultimo disegno (o il browser non ha <template>), si riscrive per intero.
  const nuovo = leggi(html), vecchio = modelli.get(chiave)
  if (!nuovo || !vecchio || !rattoppa(el, vecchio, nuovo)) el.innerHTML = html
  if (nuovo) modelli.set(chiave, nuovo)
  else modelli.delete(chiave)
  for (const [nome, alto] of scorsi) for (const r of el.querySelectorAll('[data-scorre]')) if (r.dataset.scorre === nome) r.scrollTop = alto
  if (fuoco) [...el.querySelectorAll('[data-k]')].find((x) => x.dataset.k === fuoco && x.getClientRects().length)?.focus({ preventScroll: true })
  if (chiave === 'vista' && !menu.contains(sotto)) nascondiFumetto()
  if (chiave === 'vista') mostraScavalchi()
  // Una foto profilo che non si è caricata non viene ritentata a ogni giro: resta l'icona disegnata.
  for (const f of el.querySelectorAll('[data-foto]')) if (rotte.has(sorgente(f))) f.classList.add('rotta')
  vesti(el)
  misura(el)
  if (chiave === 'vista') dipingi(el)
}

/**
 * Le misure che viste.js scrive in `data-g` («x:12 y:40 l:230») diventano variabili del CSS (--x, --y, --l)
 * sull'elemento: la pagina non ammette `style=` nell'HTML (style-src 'self'), ma da qui si può.
 * Servono ai fili accesi del diagramma, che sono strisce HTML messe e girate dal CSS.
 */
const misurati = new WeakMap()
function misura(el) {
  for (const p of el.querySelectorAll('[data-g]')) {
    const g = p.dataset.g
    if (misurati.get(p) === g) continue
    misurati.set(p, g)
    for (const coppia of g.split(' ')) {
      const [nome, valore] = coppia.split(':')
      if (/^[a-z]+$/.test(nome) && /^-?[\d.]+$/.test(valore)) p.style.setProperty('--' + nome, valore)
    }
  }
}

// Foto profilo: se il file di una mascotte non si carica, al suo posto resta l'icona disegnata.
const rotte = new Set()
const sorgente = (f) => { const i = f.querySelector('img, image'); return i ? i.getAttribute('src') || i.getAttribute('href') : '' }
document.addEventListener('error', (evento) => {
  const f = evento.target instanceof Element ? evento.target.closest('[data-foto]') : null
  if (!f) return
  rotte.add(sorgente(f))
  f.classList.add('rotta')
}, true)

// ---------- le immagini caricate dei bot (avatar.png nella casa del bot) ----------
// Nel quadro c'è solo l'impronta del file: l'immagine arriva dal worker con regia.foto, una volta per
// impronta, e resta qui. viste.js lascia il posto vuoto (data-sua: l'id del bot; data-impronta) e `vesti` lo riempie.
const sue = new Map()
const chieste = new Map()
const guaste = new Set()
const IMMAGINE = /^data:image\/(png|jpeg|svg\+xml);base64,[A-Za-z0-9+/=]+$/
function vesti(el) {
  for (const f of el.querySelectorAll('[data-sua]')) {
    const { sua: id, impronta } = f.dataset
    const s = sue.get(id)
    if (s?.impronta !== impronta) {
      void chiedi(id, impronta)
      continue
    }
    const i = f.querySelector('img, image')
    i.setAttribute(i.localName === 'image' ? 'href' : 'src', s.url)
    f.classList.remove('rotta')
  }
}
async function chiedi(id, impronta) {
  if (chieste.get(id) === impronta) return
  chieste.set(id, impronta)
  try {
    const r = await api.plugin.request('regia.foto', { bot: id })
    if (!r || typeof r.url !== 'string' || !IMMAGINE.test(r.url)) return
    sue.set(id, { impronta: String(r.impronta), url: r.url })
    vesti(document)
  } catch {
    // Il worker non risponde: resta l'icona, e si riprova al prossimo ridisegno.
    chieste.delete(id)
  }
}
// Un'immagine caricata che il browser non riesce a mostrare: quel bot resta con l'icona disegnata.
const senzaGuaste = (q) => (guaste.size ? { ...q, bot: q.bot.map((b) => (b.fotoSua && guaste.has(b.id + '\n' + b.fotoSua.impronta) ? { ...b, fotoSua: null } : b)) } : q)
document.addEventListener('error', (evento) => {
  // Il simbolo di un fornitore che non si carica non c'entra con la foto del bot che gli sta sopra.
  const f = evento.target instanceof Element && !evento.target.closest('.marchio') ? evento.target.closest('[data-sua]') : null
  if (!f) return
  guaste.add(f.dataset.sua + '\n' + f.dataset.impronta)
  disegna()
}, true)

/** Un quadro nuovo: si parte coi letti la prima volta, e le chat dove si è appena scritto sono lette (viste.js). */
let lettiDi = null
function guardaLetti() {
  if (!letti || !quadro || lettiDi === quadro) return
  const q = lettiDi = quadro
  void letti.cambia((v) => V.lettiAlGiro(q, v))
}
/** Un quadro nuovo: gli item previsti entrano tra le cose da fare, e quelli che non lo sono più si spuntano (todo.js). */
let previstiDi = null
function guardaPrevisti() {
  if (!todo || !quadro || previstiDi === quadro) return
  previstiDi = quadro
  void todo.previsti(V.nellaLingua(quadro), Date.now())
}
/** Quanti pixel ha il diagramma della Overview, a passi di 8: si dispone su quella misura. 0: il pannello non si vede. */
function larghezzaDiagramma() {
  const el = $('vista'), stile = getComputedStyle(el)
  const px = el.clientWidth - parseFloat(stile.paddingLeft) - parseFloat(stile.paddingRight) - 14
  return px > 0 ? Math.floor(px / 8) * 8 : 0
}
// Il pannello si allarga o si stringe: il diagramma si ridispone, e le scritte della mappa dell'Office tornano alla loro
// misura, al massimo una volta per fotogramma. `rattoppa` cambia solo quelle: fuoco, fuochi e Zzz non ripartono.
// `largaVista`: la larghezza dell'ultimo disegno. Le altre viste, e l'elenco dell'Office, non ne dipendono.
let largaVista = 0, ridisponi = 0
const segueLarghezza = () => vista === 'panoramica' || (vista === 'ufficio' && !scelte.lista)
if (globalThis.ResizeObserver) new ResizeObserver(() => {
  if (ridisponi || !segueLarghezza()) return
  ridisponi = requestAnimationFrame(() => {
    ridisponi = 0
    const adesso = larghezzaDiagramma()
    if (adesso && adesso !== largaVista && segueLarghezza()) disegna()
  })
}).observe($('vista'))
function disegna() {
  // Una riga in mano resta in mano: si ridisegna quando la si lascia.
  if (!quadro || trascina.attivo()) return
  guardaLetti()
  guardaPrevisti()
  // Le poche frasi fisse che il worker scrive nei dati vanno nella lingua scelta; i clic lavorano sul quadro com'è.
  disegnaQuadro(V.nellaLingua(quadro), Date.now())
}
function disegnaQuadro(quadro, ora) {
  // Se il file di stato è stato tolto, una vista che non ha più la sua scheda torna alla Overview. Se per un giro non si
  // legge, o non porta più il dato di nessuno, no: la vista resta e dice perché, e torna com'era quando torna lui.
  const schede = V.schede(quadro, TODO.daFare(todo?.valore ?? []).length)
  if (quadro.fonti.motore.spento && !schede.some(([id]) => id === vista)) vista = 'panoramica'
  // Intanto la sua scheda resta, al suo posto: se no nessuna è selezionata, e Overlaps scivola dove stava Context.
  if (vista === 'contesto' && !schede.some(([id]) => id === vista)) schede.splice(5, 0, ['contesto', T.contesto.tab, 0, ''])
  metti($('fonti'), V.fonti(quadro, ora), 'fonti')
  metti(
    $('schede'),
    schede
      .map(([id, nome, n, tono]) => `<button role="tab" type="button" data-vista="${id}" class="${tono === 'guasto' ? 'amb guasto' : tono ? 'amb' : ''}" aria-selected="${id === vista}">${nome}<span class="conta">${n}</span></button>`)
      .join('<span class="p" aria-hidden="true">·</span>'),
    'schede'
  )
  metti($('scr'), V.piede(quadro, ora, letti?.valore), 'piede')
  const q = { ...senzaGuaste(quadro), prefModelli }
  if (vista === 'ufficio' && !scelte.lista && !document.hidden) accendiFeste()
  metti($('vista'), VISTE[vista](q, ora, { ...scelte, todo: todo?.valore ?? [], letti: letti?.valore, nati: [...mosse.nati.keys()], spenti: [...mosse.spenti.keys()], usciti: mosse.usciti, entrati: [...mosse.entrati.keys()], partiti: mosse.partiti, passati: [...mosse.passati.keys()], espressioni, feste: feste.inFesta, provaFuoco: Boolean(timerProva), larghezza: (largaVista = larghezzaDiagramma()) }), 'vista')
  disegnaMenu(q, ora)
  // Un menu già toccato non segue più l'attributo `selected`: gli si dice qual è la chat scelta.
  for (const menu of document.querySelectorAll('[data-todo-chat]')) if (menu.value !== menu.dataset.sceltaDi) menu.value = menu.dataset.sceltaDi
  // La scheda della prova scelta sta sotto ogni vista: dal vivo finché gira, col registro quando è finita.
  const prova = scelte.prova ? (quadro.sandbox?.prove ?? []).find((p) => p.id === scelte.prova) : null
  if (prova) copiaProva = prova
  if ($('prova')) metti($('prova'), scelte.prova ? V.schedaProva(quadro, ora, { prova: scelte.prova, registro: registri.get(scelte.prova), copia: copiaProva }) : '', 'prova')
  if (scelte.prova && (!prova || prova.stato === 'finita')) void chiediRegistro(scelte.prova)
  // La scheda delle automazioni è sotto gli occhi: i giri falliti fin qui sono visti, e il segno se ne va.
  if (vista === 'automazioni' && quadro.falliteNuove && !document.hidden && visteFino !== quadro.quando) {
    visteFino = quadro.quando
    void api.plugin.request('regia.automazioniViste', { fino: quadro.quando }).catch(() => {})
  }
}
let visteFino = 0

// ---------- la sandbox: il registro di una prova, e il lampo a ogni tentativo bloccato ----------
// Il registro la sandbox lo scrive solo a prova finita: lo si chiede al worker allora, per id della prova.
// Se non c'è ancora si riprova qualche volta (la prova può essere finita un attimo prima del file).
const registri = new Map()
const tentativi = new Map()
const chiestoIl = new Map()
let copiaProva = null
async function chiediRegistro(id) {
  const fatti = tentativi.get(id) ?? 0
  if (registri.get(id)?.stato === 'pronto' || registri.get(id)?.attesa || fatti >= 4 || Date.now() - (chiestoIl.get(id) ?? 0) < 1500) return
  chiestoIl.set(id, Date.now())
  tentativi.set(id, fatti + 1)
  registri.set(id, { ...registri.get(id), attesa: true })
  let r
  try {
    r = await api.plugin.request('regia.registro', { prova: id })
  } catch {
    r = null
  }
  registri.set(id, r && r.stato === 'pronto' && typeof r.testo === 'string' ? { stato: 'pronto', nome: String(r.nome ?? ''), testo: r.testo } : fatti + 1 >= 4 || r?.stato === 'sconosciuta' ? { stato: 'manca' } : {})
  if (r?.stato === 'sconosciuta') tentativi.set(id, 4)
  if (scelte.prova !== id) return
  disegna()
  // La scheda cresce col registro: resta in vista.
  if (registri.get(id).stato === 'pronto') $('scheda-prova')?.scrollIntoView({ block: 'nearest', behavior: fermo ? 'auto' : 'smooth' })
}
/** Quanti tentativi bloccati aveva ogni prova all'ultimo quadro. */
const bloccatiPrima = new Map()
const DURA_LAMPO = 950
let timerLampo = 0
/**
 * Un tentativo bloccato in più (rete, file, limiti): un lampo rosso sulla stanza, sul lucchetto e sul
 * conteggio di quella prova. Con «riduci movimento» niente lampo: cambia solo il numero.
 */
function lampeggia(q) {
  const scattate = new Set()
  for (const p of q.sandbox?.prove ?? []) {
    const prima = bloccatiPrima.get(p.id)
    bloccatiPrima.set(p.id, p.bloccati)
    if (prima !== undefined && p.bloccati > prima && p.stato !== 'finita') scattate.add(p.id)
  }
  for (const id of bloccatiPrima.keys()) if (!(q.sandbox?.prove ?? []).some((p) => p.id === id)) bloccatiPrima.delete(id)
  if (fermo || !scattate.size) return
  for (const el of document.querySelectorAll('[data-blocchi]')) {
    if (el.dataset.blocchi !== '*' && !scattate.has(el.dataset.blocchi)) continue
    el.classList.remove('lampo-r')
    void el.getBoundingClientRect()
    el.classList.add('lampo-r')
  }
  clearTimeout(timerLampo)
  timerLampo = setTimeout(() => { for (const el of document.querySelectorAll('.lampo-r')) el.classList.remove('lampo-r') }, DURA_LAMPO)
}
/** Gli agenti che in un quadro stanno nella stanza Sandbox, per chiave (anche gli ospiti). */
const nellaSandbox = (q) => {
  if (!q?.sandbox) return new Set()
  const s = V.inSandbox(q)
  return new Set([...s.perAgente.keys(), ...s.deiBot.map((x) => 'bot:' + x.bot.id), ...s.sciolte.map((p) => 'prova:' + p.id)])
}

function avviso(testo) {
  const el = $('avviso')
  el.textContent = testo
  el.hidden = !testo
  clearTimeout(timerAvviso)
  if (testo) timerAvviso = setTimeout(() => avviso(''), 6000)
}

/** Chi sono i figli dei bot in un quadro, per chiave. */
const figliIn = (q) => new Map((q?.bot ?? []).flatMap((b) => (b.figli ?? []).map((f) => [f.chiave, { ...f, bot: b.nome }])))
/** Gli agenti dell'Office in un quadro, per chiave, ognuno con la sua stanza. */
const agentiIn = (q) => new Map((q?.progetti ?? []).flatMap((p) => p.agenti.map((a) => [V.chiaveAgente(a, p.nome), { ...a, chiave: V.chiaveAgente(a, p.nome), progetto: p.nome }])))
/**
 * Tra un quadro e il successivo: chi è nato, chi ha appena finito, chi è sparito. Con «riduci movimento»
 * non si anima niente: i nodini compaiono e spariscono e basta. Al primo quadro nessuno «nasce».
 */
function muovi(prima, dopo) {
  if (fermo || !prima) return
  const c = Date.now() + DURA_MOSSA, vecchi = figliIn(prima), nuovi = figliIn(dopo)
  for (const [k, f] of nuovi) {
    const era = vecchi.get(k)
    if (!era) mosse.nati.set(k, c)
    else if (era.stato !== f.stato && (f.stato === 'finito' || f.stato === 'fermo')) mosse.spenti.set(k, c)
  }
  for (const [k, f] of vecchi) if (!nuovi.has(k)) mosse.usciti.push({ ...f, fino: c })
  mosse.usciti = mosse.usciti.filter((u) => !nuovi.has(u.chiave)).slice(-24)
  // Lo stesso per gli agenti nelle stanze dell'Office: chi arriva entra, chi non c'è più esce.
  const erano = agentiIn(prima), sono = agentiIn(dopo)
  for (const k of sono.keys()) if (!erano.has(k)) mosse.entrati.set(k, c)
  for (const [k, a] of erano) if (!sono.has(k)) mosse.partiti.push({ ...a, fino: c })
  mosse.partiti = mosse.partiti.filter((u) => !sono.has(u.chiave)).slice(-24)
  // Chi entra nella stanza Sandbox o ne esce compare lì (o di nuovo nella sua stanza) con un'animazione sua.
  const fuori = nellaSandbox(prima), dentro = nellaSandbox(dopo)
  for (const k of dentro) if (!fuori.has(k)) mosse.passati.set(k, c)
  for (const k of fuori) if (!dentro.has(k)) mosse.passati.set(k, c)
  if (!mosse.nati.size && !mosse.spenti.size && !mosse.usciti.length && !mosse.entrati.size && !mosse.partiti.length && !mosse.passati.size) return
  clearTimeout(timerMosse)
  timerMosse = setTimeout(posa, DURA_MOSSA + 50)
}
/** Finita l'animazione, nodini e avatar tornano fermi e quelli spariti se ne vanno. */
function posa() {
  const ora = Date.now()
  for (const m of [mosse.nati, mosse.spenti, mosse.entrati, mosse.passati]) for (const [k, fino] of m) if (fino <= ora) m.delete(k)
  mosse.usciti = mosse.usciti.filter((u) => u.fino > ora)
  mosse.partiti = mosse.partiti.filter((u) => u.fino > ora)
  disegna()
  if (mosse.nati.size || mosse.spenti.size || mosse.usciti.length || mosse.entrati.size || mosse.partiti.length || mosse.passati.size) timerMosse = setTimeout(posa, 300)
}

/**
 * Quanto aspetta il pannello un quadro. Il primo giro legge tutto, un comando della CLI dopo l'altro: dove ogni comando
 * costa secondi (Windows, tanti bot, un server lontano) i 30 secondi di default non bastano, e il pannello diceva che il
 * worker non rispondeva mentre stava solo leggendo.
 */
const ATTESA_QUADRO_MS = 120_000

async function carica(nome = 'regia.quadro') {
  try {
    const prima = quadro
    quadro = await api.plugin.request(nome, { timeoutMs: ATTESA_QUADRO_MS })
    // Una lingua scelta altrove (un altro pannello, la finestra fuori da Orca) arriva col quadro: si segue la più recente.
    lingue?.segui(quadro?.linguaScelta)
    animazioni(quadro)
    muovi(prima, quadro)
    annotaFiniti(quadro)
    disegna()
    lampeggia(quadro)
  } catch (errore) {
    // Resta scritto nei log del plugin (`orca plugin logs`): un errore qui non deve passare in silenzio.
    console.error('[panel]', errore)
    if (!quadro) $('vista').innerHTML = `<p class="niente">${T.pannello.workerDown(V.e(errore?.code || errore?.message || T.pannello.errorWord))}</p>`
    else avviso(T.pannello.workerDownStale)
  }
}


// ---------- andare a una scheda: si scorre fin lì e la si evidenzia un attimo ----------
const spegni = new WeakMap()
function lampo(el) {
  clearTimeout(spegni.get(el))
  el.classList.remove('lampo')
  void el.offsetWidth
  el.classList.add('lampo')
  spegni.set(el, setTimeout(() => el.classList.remove('lampo'), 1800))
}

/** Quanto spazio lasciare sopra a dove si arriva: la testata resta ferma in alto. */
function sottoTestata() {
  const testa = document.querySelector('.testa')
  return (getComputedStyle(testa).position === 'sticky' ? testa.offsetHeight : 0) + 12
}
/** `dove`: «coda» (la vista Queue, da capo e senza filtri), «recenti» (i messaggi recenti nella Overview) o «bot:Nome» (la sua scheda nell'Office). */
function vai(dove) {
  if (dove === 'coda') {
    vista = 'coda'
    scelte.filtro = ''
    scelte.progetto = undefined
    disegna()
    scrollTo({ top: 0, behavior: fermo ? 'auto' : 'smooth' })
    const cima = $('decidi')
    if (!cima) return true
    lampo(cima)
    cima.focus({ preventScroll: true })
    return true
  }
  if (dove === 'recenti') {
    // Dal numero dei non letti: si vedono solo loro.
    vista = 'panoramica'
    scelte.fonte = 'chat'
    scelte.tipo = ''
    scelte.nuovi = true
    disegna()
    const titolo = $('recenti')
    if (!titolo) return false
    scrollTo({ top: Math.max(0, titolo.getBoundingClientRect().top + scrollY - sottoTestata()), behavior: fermo ? 'auto' : 'smooth' })
    lampo(titolo)
    titolo.focus({ preventScroll: true })
    return true
  }
  const nome = dove.startsWith('bot:') ? dove.slice(4) : ''
  // Le schede dei bot stanno nell'Office, sotto le stanze.
  vista = 'ufficio'
  // Se la sua scheda è richiusa si apre: ci si è andati per leggerla.
  scelte.mostra = quadro?.bot.find((b) => b.nome === nome)?.id ?? ''
  disegna()
  const scheda = [...document.querySelectorAll('[data-bot]')].find((x) => x.dataset.bot === nome)
  if (!scheda) return false
  scrollTo({ top: Math.max(0, scheda.getBoundingClientRect().top + scrollY - sottoTestata()), behavior: fermo ? 'auto' : 'smooth' })
  lampo(scheda)
  scheda.focus({ preventScroll: true })
  return true
}

/** «Answer in Orca»: la pagina dell'item. Se si apre altro, o niente, lo dice la sua carta. */
async function apriPagina(d) {
  let esito
  try {
    esito = await api.plugin.request('regia.apri', JSON.parse(d.apri))
  } catch (errore) {
    // Il worker non ha risposto, quindi non l'ha scritto lui: la riga nel log la lascia il pannello.
    console.error('[panel] open item', errore)
    esito = { aperto: false }
  }
  const { [d.pagina]: _, ...resto } = scelte.pagine
  const perche = esito?.motivo || (esito?.aperto ? '' : T.pannello.cannotOpen)
  scelte.pagine = perche ? { ...resto, [d.pagina]: perche } : resto
  disegna()
}

async function apriInOrca(d) {
  let esito
  try {
    esito = await api.plugin.request('regia.apri', JSON.parse(d.apri))
  } catch {
    esito = { aperto: false }
  }
  if (esito.aperto) {
    if (esito.motivo) avviso(V.motivo(esito.motivo))
    return
  }
  // Orca non lo trova: se l'elemento ha un ripiego (la scheda del bot qui nel pannello) si va lì.
  if (d.ripiego && vai(d.ripiego)) avviso(T.pannello.openChatFallback)
  else avviso(V.motivo(esito.motivo) || T.pannello.cannotOpen)
}

/** Ridisegna e salva quali schede dei bot sono aperte e quali richiuse. */
function ricordaSchede() {
  disegna()
  void api.storage?.set(CHIAVE_SCHEDE, scelte.schedeBot).catch(() => {})
}

// ---------- le cose da fare ----------
const nuovoId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
async function aggiungiTodo(voce) {
  let entrata = false
  const id = nuovoId(), ora = Date.now()
  const salvato = await todo.cambia((l) => {
    const dopo = TODO.aggiungi(l, { id, ...voce }, ora)
    entrata = dopo !== l
    return dopo
  })
  if (!salvato) avviso(T.todo.notSaved)
  else if (!entrata) avviso(T.todo.full)
  return salvato && entrata
}
/** Un tasto della vista «To do», o «aggiungi» da un'altra vista. Il testo resta qui: niente va al worker, ai log o a un bot. */
const cambiaTodo = async (fai) => { if (!(await todo?.cambia(fai))) avviso(T.todo.notSaved) }
async function faTodo(azione, id) {
  if (!todo || !quadro) return
  const cambia = cambiaTodo
  if (azione === 'aggiungi') {
    const casella = $('todo-nuova'), testo = casella?.value ?? ''
    casella?.focus()
    if (!testo.trim()) return
    // La chat scelta si è chiusa: il testo resta, e la si sceglie di nuovo (o nessuna).
    const { chat, scaduta } = TODO.legameNuovo(quadro, scelte.todoChat, scelte.todoLegame)
    if (scaduta) {
      avviso(T.todo.pickAgain)
      $('todo-chat')?.focus()
      return
    }
    scelte.todoNuova = casella.value = ''
    if (!(await aggiungiTodo({ testo, chat }))) {
      // Non è entrata: il testo torna dov'era, se intanto non se n'è scritto un altro.
      const adesso = $('todo-nuova')
      if (!scelte.todoNuova) scelte.todoNuova = testo
      if (adesso && !adesso.value) adesso.value = testo
    }
  } else if (azione === 'da-voce' || azione === 'da-chat') {
    const v = TODO.daAltrove(V.nellaLingua(quadro), azione.slice(3), id)
    if (!v) avviso(T.todo.notOpen)
    else if (await aggiungiTodo(v)) avviso(T.todo.addedToast)
  } else if (azione === 'spunta') {
    // Quello che si vuole si decide qui, da quello che si vede: se intanto si è spuntata da sola, resta fatta.
    const fatta = todo.valore.find((v) => v.id === id)?.fatta === null ? Date.now() : null
    await cambia((l) => TODO.spunta(l, id, fatta))
  } else if (azione === 'elimina') await cambia((l) => TODO.togli(l, id))
  else if (azione === 'pulisci') await cambia(TODO.pulisciFatte)
  else if (azione === 'fatte') {
    scelte.todoChiuse = !scelte.todoChiuse
    disegna()
  } else if (azione === 'modifica') {
    scelte.todoModifica = id
    scelte.todoBozza = scelte.todoModificaChat = scelte.todoModificaLegame = undefined
    disegna()
    const casella = document.querySelector('[data-todo-in="modifica"]')
    casella?.focus()
    casella?.select()
  } else if (azione === 'salva' || azione === 'lascia') {
    const testo = document.querySelector('[data-todo-in="modifica"]')?.value ?? ''
    // Vuoto non è una modifica: si resta lì a scrivere. Per togliere la voce c'è il suo tasto.
    if (azione === 'salva' && !testo.trim()) return
    const voce = todo.valore.find((v) => v.id === id)
    const nuovo = voce ? TODO.legameModificato(quadro, voce, scelte.todoModificaChat, scelte.todoModificaLegame) : null
    // La chat appena scelta si è chiusa: si resta lì, e se ne sceglie un'altra (o nessuna).
    if (azione === 'salva' && nuovo?.scaduta) {
      avviso(T.todo.pickAgain)
      document.querySelector('[data-todo-chat="modifica"]')?.focus()
      return
    }
    scelte.todoModifica = ''
    scelte.todoBozza = scelte.todoModificaChat = scelte.todoModificaLegame = undefined
    disegna()
    if (azione === 'salva') await cambia((l) => TODO.ricollega(TODO.riscrivi(l, id, testo), id, nuovo ? nuovo.chat : null))
    ;[...document.querySelectorAll('[data-todo="modifica"]')].find((x) => x.dataset.id === id)?.focus()
  }
}
// L'ordine: si trascina la riga, o col fuoco sulla maniglia le frecce su e giù. Si salva subito.
document.addEventListener('keydown', (evento) => {
  const maniglia = evento.target instanceof Element ? evento.target.closest('[data-maniglia]') : null
  if (!maniglia || (evento.key !== 'ArrowUp' && evento.key !== 'ArrowDown')) return
  evento.preventDefault()
  void cambiaTodo((l) => TODO.sposta(l, maniglia.dataset.id, evento.key === 'ArrowUp' ? -1 : 1))
})
// Il testo a metà si tiene da parte: se il riquadro si riscrive, torna.
document.addEventListener('input', (evento) => {
  const quale = evento.target instanceof HTMLInputElement ? evento.target.dataset.todoIn : ''
  if (quale === 'nuova') scelte.todoNuova = evento.target.value
  else if (quale === 'modifica') scelte.todoBozza = evento.target.value
})
document.addEventListener('change', (evento) => {
  if (evento.target instanceof HTMLSelectElement && 'todoChat' in evento.target.dataset) {
    if (evento.target.dataset.todoChat === 'modifica') {
      const voce = todo?.valore.find((v) => v.id === evento.target.dataset.id)
      scelte.todoModificaChat = evento.target.value
      scelte.todoModificaLegame = quadro && voce ? TODO.legameModificato(quadro, voce, scelte.todoModificaChat, scelte.todoModificaLegame).chat : null
      disegna()
      return
    }
    scelte.todoChat = evento.target.value
    scelte.todoLegame = quadro ? TODO.legameNuovo(quadro, scelte.todoChat, scelte.todoLegame).chat : null
    disegna()
  }
})
// Invio aggiunge o salva, Esc lascia com'era. L'Invio che conferma una parola in un metodo di scrittura (il cinese, il
// giapponese) non conta: è `isComposing`, o il codice 229 in WebKit.
document.addEventListener('keydown', (evento) => {
  const quale = evento.target instanceof HTMLInputElement ? evento.target.dataset.todoIn : evento.target instanceof HTMLSelectElement && evento.target.dataset.todoChat === 'modifica' ? 'modifica' : ''
  if (!quale || evento.isComposing || evento.keyCode === 229) return
  if (evento.key === 'Enter') {
    evento.preventDefault()
    void faTodo(quale === 'nuova' ? 'aggiungi' : 'salva', evento.target.dataset.id)
  } else if (evento.key === 'Escape' && quale === 'modifica') void faTodo('lascia', evento.target.dataset.id)
})

document.addEventListener('click', async (evento) => {
  // Il lucchetto, la stanza Sandbox, «N in sandbox» e «N blocked» aprono la scheda di quella prova; un altro
  // clic sullo stesso, o la ✕, la chiude. Viene prima di tutto: un lucchetto può stare dentro un altro tasto.
  const sbx = evento.target instanceof Element ? evento.target.closest('[data-prova]') : null
  // Un clic fuori dal menu di un avatar lo chiude, e poi fa quello che fa. Su un altro avatar con un menu, passa a lui.
  if (scelte.scelto && !menu.contains(evento.target) && (sbx || !evento.target.closest?.('[data-scegli]'))) chiudiMenu()
  if (sbx) {
    nascondiFumetto()
    const id = sbx.dataset.prova
    scelte.prova = scelte.prova === id ? '' : id
    if (scelte.prova) {
      tentativi.delete(scelte.prova)
      chiestoIl.delete(scelte.prova)
    }
    disegna()
    if (scelte.prova) $('scheda-prova')?.scrollIntoView({ block: 'nearest', behavior: fermo ? 'auto' : 'smooth' })
    return
  }
  const el = evento.target instanceof Element ? evento.target.closest('button, [data-apri], [data-vai], [data-vista], [data-scegli], [data-nessuno], [data-scavalco]') : null
  if (!el) return
  const d = el.dataset
  nascondiFumetto()
  // Un messaggio premuto è letto, e lo è anche una chat aperta da qualsiasi altro punto del pannello.
  if (d.letta) void letti?.cambia((v) => V.segnaLetti(v, [[d.letta, Number(d.lettaOra)]]))
  else if (d.apri && !d.pagina) {
    const chat = JSON.parse(d.apri).chat, c = chat && quadro?.conversazioni?.find((x) => x.id === chat)
    if (c) void letti?.cambia((v) => V.segnaLetti(v, [['c:' + c.id, c.quando]]))
  }
  // «Show the other N»: il menu resta aperto con tutte le righe, e il fuoco va alla prima di quelle nuove.
  if ('menuTutte' in d) {
    const prima = new Set([...menu.querySelectorAll('button')].map((x) => x.dataset.k))
    scelte.menuTutte = true
    disegna()
    return [...menu.querySelectorAll('button')].find((x) => !prima.has(x.dataset.k))?.focus()
  }
  // Una riga del menu di un avatar: si apre, e il menu ha finito.
  if (menu.contains(el)) chiudiMenu(true)
  if (d.pagina) {
    await apriPagina(d)
  } else if (d.todo) {
    await faTodo(d.todo, d.id)
  } else if ('scavalco' in d) {
    // Il cartellino di chi ha scavalcato: un clic tiene accesa la sua linea nell'albero, un altro la spegne.
    scelte.scavalco = scelte.scavalco === d.scavalco ? '' : d.scavalco
    disegna()
  } else if (el.id === 'aggiorna') {
    el.disabled = true
    await carica('regia.aggiorna')
    el.disabled = false
  } else if (d.vista) {
    vista = d.vista in VISTE ? d.vista : 'panoramica'
    // Dal diagramma si arriva all'Ufficio anche già filtrato su chi aspetta.
    if ('stato' in d) {
      scelte.stato = d.stato
    }
    disegna()
    scrollTo(0, 0)
  } else if (d.vai) {
    vai(d.vai)
  } else if ('scegli' in d) {
    // Un avatar da cui si aprono più cose: un clic le elenca accanto a lui, un altro chiude.
    if (scelte.scelto === d.scegli) return chiudiMenu(true)
    scelte.scelto = d.scegli
    scelte.ordine = null
    scelte.menuTutte = false
    scelte.prova = ''
    disegna()
    menu.querySelector('ul').scrollTop = 0
    menu.querySelector('button')?.focus({ preventScroll: true })
  } else if ('nessuno' in d) {
    avviso(T.ufficio.noTab)
  } else if ('ufficioLista' in d) {
    scelte.lista = Boolean(d.ufficioLista)
    disegna()
  } else if ('filtroCoda' in d) {
    // Si somma alla corsia scelta nel menu; solo «Show the whole queue» toglie tutti e due.
    scelte.filtro = d.filtroCoda
    if ('tuttaCoda' in d) scelte.progetto = undefined
    disegna()
  } else if ('corsia' in d) {
    scelte.chiuse = scelte.chiuse.includes(d.corsia) ? scelte.chiuse.filter((p) => p !== d.corsia) : [...scelte.chiuse, d.corsia]
    disegna()
    // Le corsie richiuse si ricordano. Se lo storage non risponde, valgono fino alla chiusura del pannello.
    void api.storage?.set(CHIAVE_CHIUSE, scelte.chiuse).catch(() => {})
  } else if ('schedaBot' in d) {
    // La scheda di un bot si apre o si richiude, e si ricorda (se lo storage non risponde, fino alla chiusura del pannello).
    scelte.mostra = ''
    scelte.schedeBot = { ...scelte.schedeBot, [d.schedaBot]: el.getAttribute('aria-expanded') !== 'true' }
    ricordaSchede()
  } else if ('schedeBot' in d) {
    scelte.mostra = ''
    scelte.schedeBot = Object.fromEntries((quadro?.bot ?? []).map((b) => [b.id, Boolean(d.schedeBot)]))
    ricordaSchede()
  } else if (d.voce) {
    scelte.aperte = scelte.aperte.includes(d.voce) ? scelte.aperte.filter((u) => u !== d.voce) : [...scelte.aperte, d.voce]
    disegna()
  } else if ('filtroTipo' in d) {
    // Un tipo è solo della posta tra agenti: tolto, si torna a quello che si vedeva.
    scelte.tipo = d.filtroTipo
    scelte.nuovi = false
    disegna()
  } else if ('soloNuovi' in d) {
    scelte.nuovi = Boolean(d.soloNuovi)
    scelte.tipo = ''
    disegna()
  } else if ('filtroFonte' in d) {
    scelte.fonte = d.filtroFonte
    scelte.tipo = ''
    // «Non letti» vale per tutto e per le chat: tra gli agenti non c'è, e si spegne.
    if (d.filtroFonte === 'agenti') scelte.nuovi = false
    disegna()
  } else if ('filtroAuto' in d) {
    scelte.auto = d.filtroAuto
    disegna()
  } else if ('lettiTutti' in d) {
    const q = quadro
    if (q) await letti?.cambia((v) => V.segnaTutti(q, v))
  } else if ('tutti' in d) {
    scelte.tutti = Boolean(d.tutti)
    disegna()
  } else if ('filtroStato' in d) {
    scelte.stato = d.filtroStato
    disegna()
  } else if (d.apri) {
    disegna()
    await apriInOrca(d)
  }
})

// Il filtro per progetto è un menu: una corsia sola, oppure tutte.
document.addEventListener('change', (evento) => {
  const el = evento.target instanceof HTMLSelectElement && 'filtroProgetto' in evento.target.dataset ? evento.target : null
  if (!el) return
  scelte.progetto = el.value === '·tutti' ? undefined : el.value
  disegna()
})

// Il menu «Paired servers» in fondo alla Overview: quali server abbinati leggere, salvato dal worker nello storage
// del plugin. Cambiarlo non manda niente a nessun bot; il giro che il worker fa subito dopo porta i dati nuovi.
document.addEventListener('change', async (evento) => {
  const el = evento.target instanceof HTMLSelectElement && 'serverScelto' in evento.target.dataset ? evento.target : null
  if (!el || !quadro) return
  el.disabled = true
  let r
  try {
    r = await api.plugin.request('regia.server', { server: el.value })
  } catch (errore) {
    r = { errore: errore?.code || errore?.message || T.pannello.errorWord }
  }
  if (r && 'serverScelto' in r) {
    const { serverScelto: _, ...senza } = quadro
    quadro = r.serverScelto ? { ...senza, serverScelto: r.serverScelto } : senza
  } else avviso(T.server.failed(V.motivo(r?.errore) || T.pannello.errorWord))
  // Il menu si ridisegna sempre: con la scelta nuova, o con quella di prima se non è cambiata.
  ultimo.vista = ''
  disegna()
})

// Da tastiera: i nodi del diagramma non sono <button>, quindi Invio e Spazio li premono qui.
document.addEventListener('keydown', (evento) => {
  if (scelte.scelto && ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Tab'].includes(evento.key)) return giraMenu(evento)
  if (evento.key === 'Escape') {
    if (scelte.scelto) return chiudiMenu(true)
    if (scelte.prova) { scelte.prova = ''; disegna() }
    else if (scelte.scavalco) { scelte.scavalco = ''; disegna() }
    return nascondiFumetto()
  }
  if (evento.key !== 'Enter' && evento.key !== ' ') return
  const el = evento.target instanceof Element && evento.target.matches('[role="button"]:not(button)') ? evento.target : null
  if (!el) return
  evento.preventDefault()
  el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
})

// ---------- chi ha scavalcato: la sua linea nell'albero, al passaggio del mouse e col fuoco da tastiera ----------
// Nell'albero dei team chi è fuori regola ha un cartellino sulla carta, e le sue linee stanno spente nello strato
// (viste.js: albero). Si accendono mentre il mouse è sulla sua carta o sul cartellino, e mentre uno dei due ha il
// fuoco della tastiera; il clic sul cartellino le tiene accese (`scelte.scavalco`, che disegna viste.js).
const scavalcoSotto = { mouse: '', fuoco: '' }
const scavalcoDi = (bersaglio) => {
  const el = bersaglio instanceof Element ? bersaglio.closest('[data-scavalca], [data-scavalco]') : null
  return el ? el.dataset.scavalca || el.dataset.scavalco || '' : ''
}
function mostraScavalchi() {
  for (const el of document.querySelectorAll('.fuori-di')) el.classList.toggle('sopra', el.dataset.fuori === scavalcoSotto.mouse || el.dataset.fuori === scavalcoSotto.fuoco)
}
function scavalcoCambia(da, bot) {
  if (scavalcoSotto[da] === bot) return
  scavalcoSotto[da] = bot
  mostraScavalchi()
}
document.addEventListener('pointerover', (evento) => { if (evento.pointerType !== 'touch') scavalcoCambia('mouse', scavalcoDi(evento.target)) })
document.addEventListener('pointerleave', () => scavalcoCambia('mouse', ''))
document.addEventListener('focusin', (evento) => scavalcoCambia('fuoco', evento.target instanceof Element && evento.target.matches(':focus-visible') ? scavalcoDi(evento.target) : ''))
document.addEventListener('focusout', () => scavalcoCambia('fuoco', ''))

// ---------- il menu accanto a un avatar dell'Office ----------
// Sta fuori dalla vista, sopra tutto: non sposta niente. Si ridisegna coi dati come il resto (`metti`), nell'ordine che aveva.
const ancoraMenu = () => [...document.querySelectorAll('.avatar[data-k]')].find((x) => x.dataset.k === 'av:' + scelte.scelto && x.getClientRects().length)
function disegnaMenu(quadro, ora) {
  const cose = scelte.scelto && vista === 'ufficio' && !scelte.lista && ancoraMenu() ? V.daAprire(quadro, ora, scelte.scelto) : null
  // L'avatar non si vede più (è uscito, un filtro, un'altra vista), o non c'è più niente da aprire: il menu se ne va con lui.
  if (!cose || !(cose.sola || cose.menu)) scelte.scelto = ''
  menu.hidden = !scelte.scelto
  if (menu.hidden) return metti(menu, '', 'menu')
  scelte.ordine ??= V.ordineMenu(cose.righe)
  metti(menu, V.menuAvatar({ nome: cose.nome, ...V.righeMenu(cose.righe, scelte.ordine, scelte.menuTutte) }, ora), 'menu')
  posaMenu()
}
/** Sotto l'avatar; se non ci sta sopra, o dove c'è più posto; sempre tra la testata e la riga in fondo. */
function posaMenu() {
  const el = ancoraMenu()
  if (menu.hidden || !el) return
  const r = (el.querySelector('.presa') || el).getBoundingClientRect(), lista = menu.querySelector('ul')
  const alto = document.querySelector('.testa').getBoundingClientRect().bottom + 6, basso = document.querySelector('.piede').getBoundingClientRect().top - 6
  if (r.bottom < alto || r.top > basso) return chiudiMenu()
  const serve = Math.min(380, menu.offsetHeight - lista.clientHeight + lista.scrollHeight), sotto = basso - r.bottom - 4, sopra = r.top - 4 - alto
  const giu = serve <= sotto || sotto >= sopra, posto = Math.max(giu ? sotto : sopra, Math.min(160, basso - alto)), a = Math.min(serve, posto)
  menu.style.maxHeight = posto < 380 ? posto + 'px' : ''
  menu.style.top = Math.max(alto, Math.min(giu ? r.bottom + 4 : r.top - 4 - a, basso - a)) + 'px'
  menu.style.left = Math.max(6, Math.min(r.left - 6, document.documentElement.clientWidth - menu.offsetWidth - 6)) + 'px'
}
function chiudiMenu(torna = false) {
  const el = torna ? ancoraMenu() : null
  scelte.scelto = ''
  disegna()
  el?.focus({ preventScroll: true })
  nascondiFumetto()
}
/** Le frecce, Inizio, Fine e Tab girano tra le righe del menu, e dall'ultima si torna alla prima. */
function giraMenu(evento) {
  const righe = [...menu.querySelectorAll('button')], qui = righe.indexOf(document.activeElement), n = righe.length
  evento.preventDefault()
  const su = evento.key === 'ArrowUp' || (evento.key === 'Tab' && evento.shiftKey)
  righe[evento.key === 'Home' ? 0 : evento.key === 'End' ? n - 1 : su ? (qui < 1 ? n : qui) - 1 : (qui + 1) % n]?.focus()
}
addEventListener('scroll', () => posaMenu(), { passive: true })
addEventListener('resize', () => posaMenu())

// ---------- il riquadro al passaggio del mouse (e col fuoco da tastiera) ----------
// Il testo è in data-info, una riga per riga: la prima fa da titolo. Si scrive con textContent.
const fumetto = document.createElement('div')
fumetto.className = 'fumetto'
fumetto.setAttribute('role', 'tooltip')
fumetto.hidden = true
document.body.append(fumetto)

function nascondiFumetto() {
  sotto = null
  fumetto.hidden = true
}
function mettiFumetto(x, y, sopraDi = y) {
  const l = fumetto.offsetWidth, a = fumetto.offsetHeight
  if (menu.contains(sotto)) {
    // Di una riga del menu: fuori dal menu, dove ci sta, per non coprire le altre.
    const m = menu.getBoundingClientRect(), r = sotto.getBoundingClientRect()
    const aLato = m.right + 6 + l <= innerWidth - 4 ? m.right + 6 : m.left - 6 - l >= 4 ? m.left - 6 - l : null
    fumetto.style.left = (aLato ?? Math.max(4, Math.min(m.left, innerWidth - l - 4))) + 'px'
    fumetto.style.top = Math.max(4, aLato !== null ? Math.min(r.top, innerHeight - a - 4) : m.bottom + 6 + a <= innerHeight - 4 ? m.bottom + 6 : m.top - 6 - a) + 'px'
    return
  }
  const giu = y + 16 + a <= innerHeight - 4
  fumetto.style.left = Math.max(4, Math.min(x + 12, innerWidth - l - 4)) + 'px'
  fumetto.style.top = Math.max(4, giu ? y + 16 : sopraDi - a - 10) + 'px'
}
function mostraFumetto(el) {
  if (sotto === el) return
  sotto = el
  fumetto.replaceChildren(...el.dataset.info.split('\n').map((riga, i) => {
    const r = document.createElement(i ? 'span' : 'b')
    r.textContent = riga
    if (riga.startsWith(T.click)) r.className = 'fa'
    return r
  }))
  fumetto.hidden = false
}
// Col menu di un avatar aperto parlano solo le sue righe: il fumetto di un altro avatar lo coprirebbe.
const conInfo = (bersaglio) => (bersaglio instanceof Element && (!scelte.scelto || menu.contains(bersaglio)) ? bersaglio.closest('[data-info]') : null)
document.addEventListener('pointermove', (evento) => {
  if (evento.pointerType === 'touch') return
  const el = conInfo(evento.target)
  if (!el) return void (sotto && !sotto.matches(':focus-visible') && nascondiFumetto())
  mostraFumetto(el)
  mettiFumetto(evento.clientX, evento.clientY)
})
document.addEventListener('pointerleave', nascondiFumetto)
document.addEventListener('focusin', (evento) => {
  const el = conInfo(evento.target)
  if (!el || !el.matches(':focus-visible')) return
  mostraFumetto(el)
  const r = el.getBoundingClientRect()
  mettiFumetto(r.left + r.width / 2 - fumetto.offsetWidth / 2 - 12, r.bottom - 8, r.top)
})
document.addEventListener('focusout', nascondiFumetto)
addEventListener('scroll', nascondiFumetto, { passive: true })

// A pagina nascosta (un'altra scheda, la finestra ridotta a icona, lo schermo spento) non si legge e non si
// disegna: un avviso di dati nuovi resta segnato, e al ritorno si richiede il quadro una volta.
let nascosta = document.visibilityState === 'hidden'
let arretrato = false
api.plugin.on('regia.cambiato', () => {
  if (nascosta) arretrato = true
  else void carica()
})
// Un comando di Orca («show the Queue») porta a una vista. Vale anche a pagina nascosta: la si trova al ritorno.
async function prendiVista() {
  const chiesta = V.vistaDa(await api.plugin.request('regia.vista').catch(() => null))
  if (!chiesta) return
  vista = chiesta
  disegna()
  scrollTo(0, 0)
}
api.plugin.on('regia.vista', () => void prendiVista())

// Come nella prova 2: l'orologio in fondo. Il segno di chi lavora che gira (/ - \ |) lo fa il CSS (`.gira`), e
// con prefers-reduced-motion resta fermo.
// Il conto alla rovescia della cache scende ogni secondo; a zero la riga si ridisegna («fredda»).
// Con prefers-reduced-motion i numeri non scorrono: si aggiornano quando si ridisegna la vista.
const orologio = () => {
  $('orol').textContent = new Date().toTimeString().slice(0, 8)
  // «aggiornato 3 s fa»: l'età dei dati scorre ogni secondo, anche tra un quadro e l'altro.
  if (quadro) metti($('fonti'), V.fonti(quadro, Date.now()), 'fonti')
  if (fermo) return
  const ora = Date.now()
  let scaduta = false
  for (const el of document.querySelectorAll('[data-scade]')) {
    const resta = (Number(el.dataset.scade) - ora) / 1000
    if (resta <= 0) scaduta = true
    else el.textContent = V.conto(resta)
  }
  if (scaduta) disegna()
}
// I due timer della pagina: l'orologio, e ogni mezzo minuto un ridisegno («da 4 min», «tra 15 h» si aggiornano
// da soli, senza nuove letture). Girano solo a pagina visibile.
let timer = []
function avviaTimer() {
  fermaTimer()
  timer = [setInterval(orologio, 1000), setInterval(disegna, 30_000)]
}
function fermaTimer() {
  for (const t of timer) clearInterval(t)
  timer = []
}
function cambiaVisibilita() {
  nascosta = document.visibilityState === 'hidden'
  document.documentElement.classList.toggle('nascosta', nascosta)
  if (nascosta) return fermaTimer()
  avviaTimer()
  orologio()
  if (arretrato) {
    arretrato = false
    void carica()
  } else disegna()
}
document.addEventListener('visibilitychange', cambiaVisibilita)
orologio()
if (!nascosta) avviaTimer()
document.documentElement.classList.toggle('nascosta', nascosta)

// ---------- la lingua: si sceglie nel riquadro «[ prefs ]» ----------
// Le parole fisse della pagina (index.html le ha in inglese) si riscrivono a ogni cambio di lingua; il
// resto lo ridisegna `disegna`, che prende tutto da `T`.
function vestiPagina() {
  const scrivi = (id, testo) => { const el = $(id); if (el && el.textContent !== testo) el.textContent = testo }
  const titolo = document.querySelector('.barra h1')
  if (titolo && titolo.textContent !== T.pannello.heading) titolo.textContent = T.pannello.heading
  $('aggiorna')?.setAttribute('aria-label', T.pannello.refresh)
  if ($('aggiorna')) $('aggiorna').title = T.pannello.refreshTitle
  $('schede')?.setAttribute('aria-label', T.pannello.views)
  for (const el of document.querySelectorAll('.scheletro')) el.textContent = T.pannello.reading
  if (!quadro) scrivi('scr', T.pannello.loading)
}
/** La lingua è cambiata: la pagina, il riquadro «[ prefs ]» e la vista si riscrivono, senza ricaricare. */
function linguaCambiata() {
  nascondiFumetto()
  vestiPagina()
  prefs?.lingua()
  disegna()
}
let lingue = null
lingue = avviaLingua(api, { cambiata: linguaCambiata })
vestiPagina()
async function cambiaLingua(scelta) {
  if (!lingue || scelta === lingue.scelta()) return
  const salva = lingue.scegli(scelta)
  linguaCambiata()
  const r = await salva
  if (!r.ok) avviso(T.lingua.failed(V.motivo(r.errore) || T.pannello.errorWord))
}

// Il template di colore: si legge prima del primo disegno, così il pannello parte coi colori giusti. Una scelta fatta
// altrove (un'altra finestra del pannello) arriva da sola: il CSS cambia subito e, se il riquadro «[ prefs ]» è aperto,
// la sezione «colors» si ridisegna col radio giusto. Uno storage lento non tiene fermo il primo disegno più di 400 ms.
const colori = avviaColori(api, { cambiato: () => prefs?.ridisegna() })
// Lo stesso per la lingua scelta: se il worker tarda, si parte da quella del browser o del sistema, e la sua arriva dopo.
await Promise.race([Promise.all([colori.pronto, lingue.pronto]), new Promise((fatto) => setTimeout(fatto, 400))])

// Le corsie richiuse l'ultima volta.
try {
  const salvate = await api.storage?.get(CHIAVE_CHIUSE)
  if (Array.isArray(salvate)) scelte.chiuse = salvate.filter((p) => typeof p === 'string').slice(0, 60)
} catch {
  // Lo storage non risponde: le corsie partono tutte aperte.
}
// Le schede dei bot aperte o richiuse a mano l'ultima volta.
try {
  const salvate = await api.storage?.get(CHIAVE_SCHEDE)
  if (salvate && typeof salvate === 'object' && !Array.isArray(salvate)) scelte.schedeBot = Object.fromEntries(Object.entries(salvate).filter(([, v]) => typeof v === 'boolean').slice(0, 200))
} catch {
  // Lo storage non risponde: aperte solo quelle di chi lavora o aspetta.
}

// L'ingranaggio della barra: una sezione per argomento (prefs.js), ognuna con le sue preferenze salvate.
const sezModelli = await sezioneModelli({ storage: api.storage, cambiate: (p, daFuori) => { prefModelli = p; disegna(); if (daFuori) prefs?.ridisegna() } })
prefModelli = sezModelli.pref
// La sezione «colors»: il template si vede subito (scegli lo mette su <html> prima di salvarlo), quindi il riquadro si
// ridisegna col radio nuovo; se il salvataggio non riesce torna quello di prima, il riquadro si rimette a posto e lo
// si dice.
const coloriPref = {
  id: 'colori',
  disegna: () => sezioneColori(colori.attuale(), T.colori),
  cambia: (el) => {
    if (el.dataset.pref !== 'colori') return false
    void colori.scegli(el.value).then((r) => {
      if (r.ok) return
      avviso(T.colori.failed(r.errore || T.pannello.errorWord))
      prefs?.ridisegna()
    })
    return true
  }
}
const linguaPref = {
  id: 'lingua',
  disegna: () => sezioneLingua(lingue.scelta(), T.lingua),
  cambia: (el) => {
    if (el.dataset.pref !== 'lingua') return false
    void cambiaLingua(el.value)
    return true
  }
}
// Dopo quanto ricordare quello che aspetta: la scelta la tiene il worker, che avvisa anche a pannello chiuso.
const sollecitoPref = {
  id: 'sollecito',
  disegna: () => sezioneSollecito(quadro?.sollecitoMinuti ?? 30, T.sollecito),
  cambia: (el) => {
    if (el.dataset.pref !== 'sollecito') return false
    void api.plugin
      .request('regia.sollecito', { minuti: Number(el.value) })
      .catch((e) => ({ errore: String(e?.message ?? e) }))
      .then((r) => {
        if (r?.errore) avviso(T.sollecito.failed(V.motivo(r.errore) || T.pannello.errorWord))
        else if (quadro) quadro.sollecitoMinuti = r.sollecitoMinuti
        prefs?.ridisegna()
      })
    return false
  }
}
// La sezione «office»: le espressioni degli avatar sulla mappa.
const sezEspressioni = await sezioneEspressioni({ storage: api.storage, cambiate: (v, daFuori) => { espressioni = v; disegna(); if (daFuori) prefs?.ridisegna() } })
espressioni = sezEspressioni.vedi
Object.assign(sezEspressioni.sezione, conProvaFuoco(sezEspressioni.sezione, { stato: () => ({ accese: espressioni, brucia: Boolean(timerProva) }), prova: provaFuoco }))
todo = await TODO.cassettoTodo({ storage: api.storage, turno: TODO.conTurno((x) => api.plugin.request('regia.turno', x, { timeoutMs: 3000 })), cambiate: () => disegna(), nuovoId })
letti = await cassetto({ storage: api.storage, chiave: V.CHIAVE_LETTI, pulisci: V.lettiDa, cambiate: () => disegna() })
// Gli item fissati delle versioni di prima: non si leggono più, e si buttano.
for (const vecchia of ['fissati', 'scelte.bot', 'scelte.inviate']) void api.storage?.delete?.(vecchia)?.catch(() => {})
prefs = montaPrefs({ tasto: $('prefs'), riquadro: $('pref-riquadro'), sezioni: [linguaPref, sollecitoPref, sezEspressioni.sezione, sezModelli.sezione, coloriPref] })

// Il pannello si apre sulla Panoramica: il diagramma dei flussi è la prima cosa che si vede. Se l'ha aperto un comando, sulla sua vista.
await prendiVista()
await carica()
