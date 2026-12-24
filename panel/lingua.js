// La lingua del pannello: la sezione «language» del riquadro «[ prefs ]», e dove resta la scelta. Le parole stanno in
// testi.js (inglese, la lingua di base) e testi.zh-TW.js (cinese tradizionale, Taiwan); qui si decide quale mostrare.
//
// Si sceglie una lingua, o «la stessa di Orca» (`SEGUI_ORCA`, quella di partenza): cinese tradizionale se Orca è in
// cinese, qualunque sia, e inglese in ogni altro caso (`linguaDiSistema`).
//
// Dove resta la scelta: la tiene il worker (`regia.lingua`), nello storage del plugin, come `{ lingua, quando }`.
// Così vale dopo un riavvio, e per ogni pannello aperto: il worker la rimette in ogni quadro (`q.linguaScelta`), e un
// pannello che ne vede una più recente della sua la segue. Dove lo stesso pannello si mostra anche fuori da Orca, il
// worker la tiene anche in un file condiviso, e le due parti restano sulla stessa lingua. Una copia sta anche nel
// browser (localStorage, dove c'è), solo per partire subito nella lingua giusta senza aspettare il worker.
//
// Il cambio è immediato e senza ricaricare: `impostaLingua` cambia le parole di `T` sul posto, e regia.js ridisegna.
//
// Pura all'import, come viste.js: niente DOM e niente `orca` finché non si chiama `avviaLingua`.
import { LINGUE, SEGUI_ORCA, impostaLingua, lingua, linguaDiSistema, linguaValida, sceltaDiLingua } from './testi.js'

/** La chiave della copia nel browser. */
export const CHIAVE_LINGUA = 'regia.lingua'

const e = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/** Una scelta com'è nel quadro, nella risposta del worker o nella copia del browser, controllata. Null: non è una scelta. */
export function sceltaValida(x) {
  if (!x || typeof x !== 'object') return null
  const { quando } = x, l = sceltaDiLingua(x.lingua)
  return l && typeof quando === 'number' && Number.isFinite(quando) && quando > 0 ? { lingua: l, quando } : null
}

/** La sezione del riquadro «[ prefs ]»: un radio per lingua, e «la stessa di Orca». `t` è il blocco `lingua` di testi.js. */
export function sezioneLingua(scelta, t) {
  const voce = (l) => `<label class="pref-r"><input type="radio" name="pref-lingua" value="${e(l)}"${l === scelta ? ' checked' : ''} data-pref="lingua"><span${linguaValida(l) ? ` lang="${e(l)}"` : ''}>${e(t.names[l])}</span></label>`
  return `<fieldset class="pref"><legend class="pref-t">${e(t.label)}</legend><div class="pref-colori" role="radiogroup" aria-label="${e(t.label)}">${[...LINGUE, SEGUI_ORCA].map(voce).join('')}</div></fieldset>`
}

/** La copia nel browser: può non esserci (un pannello senza localStorage), e allora non si legge e non si scrive. */
function copiaDelBrowser(deposito) {
  return {
    leggi() {
      try {
        return sceltaValida(JSON.parse(deposito.getItem(CHIAVE_LINGUA) ?? 'null'))
      } catch {
        return null
      }
    },
    scrivi(scelta) {
      try {
        deposito.setItem(CHIAVE_LINGUA, JSON.stringify(scelta))
      } catch {
        // Senza copia: la lingua giusta arriva dal worker, un attimo dopo.
      }
    }
  }
}
const depositoDelBrowser = () => {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/**
 * Mette la lingua di partenza (su `T` e su <html lang>), chiede al worker quella scelta, e dà `scegli` e `segui`.
 * `cambiata(lingua)` si chiama ogni volta che la lingua a schermo cambia senza `scegli`: la risposta del worker
 * all'avvio, o una scelta fatta in un altro pannello.
 * Restituisce `{ pronto, attuale, scelta, scegli, segui }`: `attuale()` è la lingua a schermo, `scelta()` quella scelta
 * (una lingua, o `SEGUI_ORCA`); `pronto` si risolve quando il worker ha risposto (o non risponde).
 */
export function avviaLingua(api, { radice = globalThis.document?.documentElement, cambiata = () => {}, sistema = () => linguaDiSistema(api?.locale ? [api.locale] : undefined), deposito = depositoDelBrowser(), adesso = Date.now } = {}) {
  const copia = copiaDelBrowser(deposito ?? { getItem: () => null, setItem: () => {} })
  // L'istante della scelta che si sta seguendo: 0 finché non se ne conosce una.
  let quando = 0
  let scelta = SEGUI_ORCA
  const metti = (voluta) => {
    scelta = voluta
    const cambia = impostaLingua(voluta === SEGUI_ORCA ? diPartenza() : voluta)
    if (radice) radice.lang = lingua()
    return cambia
  }
  const diPartenza = () => (linguaValida(sistema()) ? sistema() : LINGUE[0])
  const salvata = copia.leggi()
  if (salvata) quando = salvata.quando
  metti(salvata ? salvata.lingua : SEGUI_ORCA)

  /**
   * Una scelta arrivata dal worker (in un quadro, o in una sua risposta): si segue solo se è più recente di quella
   * che si ha, così un quadro letto prima dell'ultimo clic non riporta indietro la lingua. True se la lingua è cambiata.
   */
  function segui(scelta, avvisa = true) {
    const s = sceltaValida(scelta)
    if (!s || s.quando <= quando) return false
    quando = s.quando
    copia.scrivi(s)
    if (!metti(s.lingua)) return false
    if (avvisa) cambiata(lingua())
    return true
  }

  const pronto = (async () => {
    try {
      const r = await api?.plugin?.request?.('regia.lingua', {})
      segui(r?.linguaScelta)
      // Orca dice la sua lingua (`orca.locale`) col suo saluto, che può arrivare dopo la partenza di questo modulo ma
      // sempre prima di una risposta: da qui è quella vera. Vale se si segue Orca, e il worker, che non ha un modo
      // suo di saperla, la usa per la barra di stato e gli avvisi.
      if (scelta === SEGUI_ORCA && metti(SEGUI_ORCA)) cambiata(lingua())
      void Promise.resolve(api.plugin.request('regia.lingua', { sistema: diPartenza() })).catch(() => {})
    } catch {
      // Il worker non risponde: resta la lingua di partenza, e quella scelta arriva col primo quadro.
    }
  })()

  /**
   * Mette subito la lingua scelta e la fa salvare al worker. Se il salvataggio non riesce la lingua resta a schermo
   * (e nella copia del browser): `ok` è falso e `errore` dice perché, così lo si può dire.
   */
  async function scegli(l) {
    if (sceltaDiLingua(l) !== l) return { ok: false, errore: String(l) }
    // Da adesso un quadro più vecchio di questo clic non conta.
    quando = Math.max(adesso(), quando + 1)
    metti(l)
    copia.scrivi({ lingua: l, quando })
    try {
      const r = await api.plugin.request('regia.lingua', { lingua: l })
      const s = sceltaValida(r?.linguaScelta)
      if (!s) return { ok: false, errore: typeof r?.errore === 'string' ? r.errore : '' }
      // L'ora del worker è quella che vedono anche gli altri pannelli: si tiene quella, se è la stessa scelta.
      if (s.lingua === scelta && s.quando > quando) {
        quando = s.quando
        copia.scrivi(s)
      }
      return { ok: true }
    } catch (errore) {
      return { ok: false, errore: errore?.code || errore?.message || String(errore) }
    }
  }
  return { pronto, attuale: lingua, scelta: () => scelta, scegli, segui }
}
