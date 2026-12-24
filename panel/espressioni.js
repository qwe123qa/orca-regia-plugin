// Le espressioni degli avatar nella mappa dell'Office: chi aspetta da troppo dorme (Zzz), chi ha appena finito alza la
// mano, chi è in errore fuma. Qui c'è chi ne ha una e com'è disegnata; la mappa la mette al suo posto (viste.js) e il CSS
// la muove, con transform e opacity e basta. Funzioni pure, tranne la sezione delle preferenze in fondo.
import { T } from './testi.js'

/** Per quanto tiene la mano alzata chi ha appena finito. */
export const MANO_MS = 60_000
/** La soglia di chi dorme, quando il promemoria è spento o non si sa (minuti). */
const SOGLIA = 30
export const sogliaSonno = (q) => q.sollecitoMinuti || SOGLIA

/** Da quando qualcosa di questo avatar aspetta chi usa il pannello. Di un bot contano gli item e tutte le sue chat. Null: niente. */
function aspettaDa(a, bot, q, progetto) {
  const via = a.server ? `"${a.server}"` : ''
  const sue = (q.attese || []).filter((t) =>
    t.origine === 'item' ? a.bot && bot && t.chiave.startsWith(`${via}item:${bot.id}:`) : a.bot ? t.chi === a.nome && t.chiave.startsWith(`${via}agente:`) : t.chiave === `${via}agente:${progetto}:${a.terminale ?? a.nome}`)
  // `dal` è l'ora del promemoria: la stessa, così chi dorme e la riga in fondo dicono lo stesso tempo.
  const ore = sue.map((t) => t.dal ?? t.da).filter((x) => typeof x === 'number')
  if (ore.length) return Math.min(...ore)
  return a.stato !== 'aspetta te' ? null : (a.da ?? (typeof a.daSecondi === 'number' ? q.quando - a.daSecondi * 1000 : null))
}

/**
 * L'espressione di un avatar, una sola: l'errore, poi il sonno, poi la mano alzata. Null: nessuna. Chi ha uno stato non
 * aggiornato, chi sta uscendo e gli ospiti della sandbox non ne hanno. `mani`: chi ha appena finito (`maniAlzate`);
 * `occupato`: è un bot coi worker ancora al lavoro, quindi non ha finito.
 */
export function espressioneDi(a, { bot = null, q, ora, progetto = '', mani = [], occupato = false }) {
  if (a.statoVecchio || a.esce || a.ospite) return null
  if (a.stato === 'errore') return { k: 'fuma' }
  const dal = aspettaDa(a, bot, q, progetto)
  if (dal !== null && ora - dal >= sogliaSonno(q) * 60_000) return { k: 'dorme', da: (ora - dal) / 1000 }
  if (mani.includes(a.chiave) && (a.stato === 'fermo' || a.stato === 'finito') && !occupato) return { k: 'mano' }
  return null
}

/**
 * Chi ha la mano alzata, e fino a quando, dopo un quadro nuovo: chi nel quadro di prima lavorava e adesso ha finito.
 * `prima` e `dopo`: gli agenti per chiave (`prima` null: il pannello si è appena aperto, e nessuno la alza). Se si sa quando
 * ha finito si conta da lì: a chi ha finito da un pezzo, mentre il pannello era nascosto, la mano non si alza.
 */
export function maniAlzate(prima, dopo, mani, ora, passati = 0) {
  const nuove = new Map()
  for (const [k, a] of dopo) {
    if (a.stato !== 'fermo' && a.stato !== 'finito') continue
    const finito = prima?.get(k)?.stato === 'al lavoro'
    const da = typeof a.da === 'number' ? Math.min(a.da, ora) : ora - passati
    const fino = finito ? da + MANO_MS : (mani.get(k) ?? 0)
    if (fino > ora) nuove.set(k, fino)
  }
  return nuove
}

// ---------- i disegni, a pixel ----------
const FORME = {
  zeta: ['111111', '000110', '001100', '011000', '111111'],
  mano: ['0101010', '0101010', '0111110', '1111110', '1111110', '0111110', '0011100', '0011100', '0011100'],
  sbuffo: ['01100', '11110', '11111', '01111']
}
/** Una forma come tracciato, un rettangolo per ogni fila di pixel. */
const tracciato = (righe) => righe.flatMap((r, y) => [...r.matchAll(/1+/g)].map((m) => `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`)).join('')
const disegno = (f, classe = '') => `<svg${classe ? ` class="${classe}"` : ''} viewBox="0 0 ${FORME[f][0].length} ${FORME[f].length}" aria-hidden="true"><path d="${tracciato(FORME[f])}"/></svg>`
/** Un pezzo nello strato sopra la mappa: dove sta e quanto è largo, nelle misure della mappa. */
const pezzo = (classe, f, x, y, l) => `<i class="esp-v ${classe}" data-g="x:${Math.round(x * 10) / 10} y:${Math.round(y * 10) / 10} lw:${l} lh:${Math.round(((l * FORME[f].length) / FORME[f][0].length) * 10) / 10}">${disegno(f)}</i>`

/**
 * L'espressione sull'avatar in (x, y), largo `s`. Alla scrivania c'è posto intorno; sul divano resta sull'angolo dell'avatar,
 * senza toccare i vicini. Non cambia la misura di niente: sta sopra la mappa.
 */
export function espressioneViva(esp, { x, y, s, seduto }) {
  if (esp.k === 'dorme') return (seduto ? [[s + 2.5, 2, 5], [s + 3.5, -5.5, 6.5], [s + 4, -14.5, 8]] : [[s - 9, 1.5, 5], [s - 4, -3.5, 6]]).map(([dx, dy, l], i) => pezzo(`zeta z${i}`, 'zeta', x + dx, y + dy, l)).join('')
  if (esp.k === 'mano') return seduto ? pezzo('mano', 'mano', x + s - 2, y - 7, 9) : pezzo('mano', 'mano', x + s - 5, y - 3.5, 7)
  // Accanto alla nuvoletta «!», che resta: il fumo sale dalla testa.
  return [[-12, -6, 8], [-4, -10, 9], [-11, -14.5, 7]].map(([dx, dy, l], i) => pezzo(`sbuffo f${i}`, 'sbuffo', x + s / 2 + dx, y + dy, l)).join('')
}
/** Le parole: le stesse nel fumetto della mappa, nella scheda e nell'elenco. `attesa`: lo stato dice già da quanto aspetta. */
export const parolaEspressione = (esp, durata, attesa = false) => (!esp ? '' : esp.k === 'dorme' ? (attesa ? T.espressioni.asleep : T.espressioni.asleepFor(durata(esp.da))) : esp.k === 'mano' ? T.espressioni.handUp : T.espressioni.smoking)
/** Le tre voci della legenda. */
export const legendaEspressioni = () => [['aspetta', 'zeta', T.espressioni.legend.asleep], ['finito', 'mano', T.espressioni.legend.handUp], ['errore', 'sbuffo', T.espressioni.legend.smoking]].map(([k, f, t]) => `\n      <span class="c-${k}">${disegno(f, 'esp-l')}${t}</span>`).join('')

// ---------- la preferenza ----------
/** Nello storage del pannello, come quelle dei modelli: è di chi guarda. Tutto quello che non è `false` vale acceso. */
export const CHIAVE_ESPRESSIONI = 'ufficio.espressioni'
/** La sezione «office» del riquadro «[ prefs ]». Uno storage che non risponde vale acceso; `cambiate(vedi)` ridisegna. */
export async function sezioneEspressioni({ storage, cambiate }) {
  let vedi = true
  const leggi = async () => (await storage?.get(CHIAVE_ESPRESSIONI)) !== false
  try {
    vedi = await leggi()
  } catch {
    // Lo storage non risponde: accese.
  }
  try {
    storage?.onDidChange?.((cambio) => {
      if (cambio && typeof cambio.key === 'string' && cambio.key !== CHIAVE_ESPRESSIONI) return
      leggi().then((v) => v !== vedi && cambiate((vedi = v), true)).catch(() => {})
    })
  } catch {
    // Un Orca senza questo evento: la scelta fatta altrove arriva alla prossima apertura.
  }
  return {
    vedi,
    sezione: {
      id: 'espressioni',
      disegna: () => `<fieldset class="pref"><legend class="pref-t">${T.espressioni.prefsHead}</legend><label class="pref-r"><input type="checkbox"${vedi ? ' checked' : ''} data-pref="espressioni"><span>${T.espressioni.show}</span></label></fieldset>`,
      cambia: (el) => {
        if (el.dataset.pref !== 'espressioni') return false
        vedi = el.checked
        try {
          void storage?.set(CHIAVE_ESPRESSIONI, vedi)?.catch?.(() => {})
        } catch {
          // Non si salva: vale fino alla chiusura.
        }
        cambiate(vedi)
        return true
      }
    }
  }
}
