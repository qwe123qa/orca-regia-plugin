// Quali messaggi recenti non sono letti. Sta da solo, senza import, perché lo usano in due: il pannello (viste.js) e il
// worker (src/worker.ts, per la barra di stato). Così il numero è uno solo.

// I messaggi letti: `{ da, voci }`, nello storage del plugin (chiave `letti`). Tutto quello che è di `da` o di prima è letto;
// `voci` dice, per «c:<id chat>» o «p:<id messaggio>», fino a che ora si è letto. Solo id e ore: mai un testo.
// `da` null: non si è ancora partiti (la prima volta), e niente è da leggere.
export const CHIAVE_LETTI = 'letti'
const MASSIMO_LETTI = 500
const oraBuona = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0

/** Oltre il limite escono le voci più vecchie, e `da` avanza fino a loro: restano lette. */
function accorcia({ da, voci }) {
  const vive = Object.entries(voci).filter(([, n]) => n > (da ?? 0)).sort((x, y) => y[1] - x[1])
  return { da: vive.length > MASSIMO_LETTI ? vive[MASSIMO_LETTI][1] : da, voci: Object.fromEntries(vive.slice(0, MASSIMO_LETTI)) }
}
/** Da quello che c'è nello storage, qualunque cosa sia, a un registro buono. */
export function lettiDa(x) {
  const voci = x && typeof x.voci === 'object' && x.voci && !Array.isArray(x.voci) ? x.voci : {}
  return accorcia({ da: oraBuona(x?.da) ? x.da : null, voci: Object.fromEntries(Object.entries(voci).filter(([k, n]) => /^[cp]:/.test(k) && oraBuona(n))) })
}
const nuova = (letti, k, quando) => Boolean(letti && letti.da !== null && oraBuona(quando) && quando > Math.max(letti.da, letti.voci[k] ?? 0))
/** L'ultima parola di quella chat è del bot: non sta rispondendo, e una risposta c'è. */
const parlaIlBot = (c) => Boolean(c.risposta) && !c.inCorso
/** Le voci da leggere, `[chiave, ora]`: le chat dove ha parlato per ultimo il bot, e la posta degli agenti (non quella di Orca). */
export const daLeggere = (q, letti) => [
  ...(q?.conversazioni || []).filter(parlaIlBot).map((c) => ['c:' + c.id, c.quando]),
  ...(q?.messaggi || []).filter((m) => m.da.ruolo !== 'sistema').map((m) => ['p:' + m.id, m.quando])
].filter(([k, quando]) => nuova(letti, k, quando))

/** Quanti messaggi recenti non sono letti. `q`: il quadro; `letti`: il registro (`lettiDa` di quello che c'è nello storage). */
export const nonLetti = (q, letti) => daLeggere(q, letti).length
/** Il registro con quelle voci lette (`[chiave, ora]`); se lo erano già, lo stesso oggetto. */
export function segnaLetti(letti, coppie) {
  const mancano = coppie.filter(([k, quando]) => oraBuona(quando) && quando > Math.max(letti.da ?? 0, letti.voci[k] ?? 0))
  return mancano.length ? accorcia({ da: letti.da, voci: { ...letti.voci, ...Object.fromEntries(mancano) } }) : letti
}
export const segnaTutti = (q, letti) => segnaLetti(letti, daLeggere(q, letti))
/**
 * A ogni quadro nuovo. La prima volta che Orca risponde si parte da lì: quello che c'è già è letto. Poi, dove l'ultima
 * parola è di chi usa il pannello, quella chat è letta fin lì.
 */
export function lettiAlGiro(q, letti) {
  const chat = q.conversazioni || []
  if (letti.da === null) return q.fonti.cli.ok ? accorcia({ da: Math.max(q.quando, ...[...chat, ...q.messaggi].map((x) => x.quando ?? 0)), voci: letti.voci }) : letti
  return segnaLetti(letti, chat.filter((c) => c.origine === 'persona' && !parlaIlBot(c)).map((c) => ['c:' + c.id, c.quando]))
}
