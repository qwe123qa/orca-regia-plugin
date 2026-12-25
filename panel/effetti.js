// I due effetti della mappa dell'Office: i fuochi d'artificio nella stanza di un item appena finito, e le fiamme nelle
// stanze con un errore quando gli errori sono troppi. Pixel disegnati qui; li muove il CSS, con transform e opacity e basta,
// nello strato sopra la mappa: niente cambia posto o misura, e i nomi restano liberi.

/** Con quanti errori insieme le stanze prendono fuoco: da tre in su. */
export const ERRORI_FUOCO = 3
/** Quanto durano i fuochi d'artificio, e per quanto aspettano che si guardi la mappa. */
export const FESTA_MS = 2000
export const FESTA_ASPETTA_MS = 60_000
/** Un item chiuso da più di così (il pannello era nascosto) non si festeggia più. */
const FINITO_DA_POCO_MS = 3 * 60_000

/**
 * Chi festeggiare dopo un quadro nuovo: gli item visti aperti in questo pannello che adesso sono finiti (`done`, non
 * annullati). `visti`: quelli del quadro di prima; null: il pannello si è appena aperto, e non si festeggia niente. Un item
 * festeggiato resta segnato: riaperto e richiuso, non si ripete.
 */
export function finiti(visti, q) {
  const dopo = new Map(visti ?? []), festa = []
  for (const b of q.bot) {
    for (const i of b.item) {
      const k = `${b.id}:${i.uid}`
      if (dopo.get(k)?.fatto) continue
      const v = (q.coda?.voci ?? []).find((x) => (q.coda.diTutti ? x.uid === k : x.uid === i.uid && x.bot === b.nome))
      // Le stanze dove può stare, dalla più sicura: il progetto del titolo, poi dove ha lavorato il suo ultimo worker.
      const stanze = [v && !q.coda.diTutti ? v.progetto : '', v ? String(v.testo).split(' · ')[0] : '', i.stanza].filter(Boolean)
      dopo.set(k, { k, bot: b.nome, server: b.server?.via ?? '', stanze })
    }
  }
  for (const [k, x] of dopo) {
    if (x.fatto) continue
    const b = q.bot.find((y) => k.startsWith(y.id + ':'))
    if (!b || b.item.some((i) => `${b.id}:${i.uid}` === k)) continue
    const [stato, quando] = b.esiti?.[k.slice(b.id.length + 1)] ?? []
    if (stato === 'done') {
      if (visti && (typeof quando !== 'number' || q.quando - quando <= FINITO_DA_POCO_MS)) festa.push(x)
      dopo.set(k, { fatto: true })
    } else if (stato === 'canceled') dopo.delete(k)
  }
  return { visti: dopo, festa }
}

const r = (v) => Math.round(v * 10) / 10
const FIAMMA = [
  ['0001000', '0001100', '0011100', '0111100', '0111110', '1111110', '1111111', '1111111', '0111110'],
  ['0000000', '0000000', '0000000', '0001000', '0001100', '0011100', '0011100', '0111110', '0011100']
]
const tracciato = (righe, dx) => righe.flatMap((riga, y) => [...riga.matchAll(/1+/g)].map((m) => `M${dx + m.index} ${y}h${m[0].length}v1h-${m[0].length}z`)).join('')

/** Le fiamme lungo il muro in basso di una stanza (sotto i nomi, che finiscono più su): tre strisce che ardono sfalsate. */
export function fiamme(st) {
  const l = 12, n = Math.max(1, Math.floor((st.w - 4) / l)), x = st.x + (st.w - n * l) / 2, h = 10.8
  const quali = Array.from({ length: n }, (_, i) => i)
  return [0, 1, 2].map((k) => {
    const mie = quali.filter((i) => i % 3 === k)
    return mie.length ? `<i class="fiamma a${k}" data-g="x:${r(x)} y:${r(st.y + st.h - h + 0.5)} lw:${r(n * l)} lh:${h}"><svg viewBox="0 0 ${n * 7} 9" preserveAspectRatio="none" aria-hidden="true"><path d="${mie.map((i) => tracciato(FIAMMA[0], i * 7)).join('')}"/><path class="cuore" d="${mie.map((i) => tracciato(FIAMMA[1], i * 7)).join('')}"/></svg></i>` : ''
  }).join('')
}

const liscio = (t) => String(t ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
/** I tre colpi: dove stanno di fianco (parte della stanza, o passi dal bot) e quanto più in basso del primo scoppiano. */
const COLPI = [{ q: 0.18, dx: -34, giu: 16 }, { q: 0.86, dx: 34, giu: 0 }, { q: 0.5, dx: 0, giu: 52 }]
/** Quanto sale almeno un razzo, quanto in alto può scoppiare sulla mappa, e quanto resta lontano dai suoi lati. */
const SALITA = 46, CIMA = 40, LATO = 48
/**
 * Dove scoppiano i fuochi di un item, `[x, y, quanto è salito il razzo]`: dal pavimento della stanza del progetto, se no da
 * sopra il suo bot. Vuoto: né l'una né l'altro sono sulla mappa.
 */
export function centriFesta(f, stanze) {
  const nomi = f.stanze.map(liscio).filter(Boolean)
  const st = nomi.map((n) => stanze.find((s) => !s.recinto && liscio(s.nome) === n)).find(Boolean)
  const largo = Math.max(0, ...stanze.map((s) => s.x + s.w))
  const colpo = (x, terra, y) => {
    const cima = Math.max(Math.min(CIMA, terra - SALITA), Math.min(y, terra - SALITA))
    return [r(Math.max(LATO, Math.min(x, largo - LATO))), r(cima), r(terra - cima)]
  }
  if (st) return COLPI.map((c) => colpo(st.x + st.w * c.q, st.y + st.h - 3, st.y + Math.min(34, st.h * 0.3) + c.giu))
  const p = stanze.flatMap((s) => s.posti.map((x) => ({ ...x, muro: s.x }))).find((x) => x.a.bot && !x.a.esce && x.a.nome.toLowerCase() === f.bot.toLowerCase() && (x.a.server ?? '') === f.server)
  if (!p) return []
  // Accanto al muro i colpi si spostano un poco in dentro.
  const cx = Math.max(p.x + p.lato / 2, p.muro + 33), terra = p.y + p.lato / 2
  return COLPI.map((c) => colpo(cx + c.dx, terra, terra - SALITA - 20 + c.giu))
}
/** Quante scintille ha uno scoppio, quanto va lontano la più veloce, e quante volte si disegna: la testa e tre di coda, che la seguono. */
const SCINTILLE = 30, RAGGIO = 69, CODA = 4
/** Un numero tra 0 e 1 che sembra a caso ma è sempre lo stesso: un ridisegno a metà non deve cambiare lo scoppio. */
const caso = (n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v) }
/**
 * I fuochi di un item: tre colpi sfalsati. Ognuno è un razzo che sale (`su`), un lampo in cima e le scintille, in tutte le
 * direzioni e a velocità diverse. Si muove il gruppo intero, non ogni quadretto: lo slancio è il gruppo che si allarga (chi
 * sta più fuori va più veloce) frenando, il peso è il gruppo che cade accelerando. La coda è lo stesso gruppo, un attimo dopo;
 * `caldo` è la testa ancora bianca, che dura solo l'inizio.
 */
export const fuochi = (f, stanze) => centriFesta(f, stanze).map(([x, y, su], i) => {
  const scintille = Array.from({ length: SCINTILLE }, (_, k) => {
    const n = i * 100 + k, a = ((k + (caso(n) - 0.5) * 0.9) * 2 * Math.PI) / SCINTILLE
    // Una su tre resta dentro, le altre fanno il bordo: la palla è piena, non un anello.
    const v = (k % 3 === 2 ? 0.3 + caso(n + 50) * 0.3 : 0.72 + caso(n + 50) * 0.28) * RAGGIO
    return `<b${k % 4 === 1 ? ' class="chiara"' : ''} data-g="dx:${r(Math.cos(a) * v)} dy:${r(Math.sin(a) * v)}"></b>`
  }).join('')
  return `<i class="scoppio s${i}" data-g="x:${x} y:${y} su:${su}"><i class="razzo"></i><i class="vampa"></i>${Array.from({ length: CODA }, (_, c) => `<i class="q${CODA - 1 - c}">${scintille}</i>`).join('')}<i class="caldo">${scintille}</i></i>`
}).join('')
