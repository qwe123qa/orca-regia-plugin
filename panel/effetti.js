// I due effetti della mappa dell'Office: i fuochi d'artificio nella stanza di un item appena finito, e le fiamme nelle
// stanze con un errore quando gli errori sono troppi. Pixel disegnati qui; li muove il CSS, con transform e opacity e basta,
// nello strato sopra la mappa: niente cambia posto o misura, e i nomi restano liberi.

/** Con quanti errori insieme le stanze prendono fuoco: da tre in su. */
export const ERRORI_FUOCO = 3
/** Quanto durano i fuochi d'artificio, e per quanto aspettano che si guardi la mappa. */
export const FESTA_MS = 1100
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
/** Dove scoppiano i fuochi di un item: nella stanza del progetto, se no sul suo bot. Vuoto: né l'una né l'altro sono sulla mappa. */
export function centriFesta(f, stanze) {
  const nomi = f.stanze.map(liscio).filter(Boolean)
  const st = nomi.map((n) => stanze.find((s) => !s.recinto && liscio(s.nome) === n)).find(Boolean)
  if (st) {
    const primo = st.posti.find((p) => p.seduto), y = primo ? primo.y + 9 : (st.yDivano ?? st.y + 22) + 9
    return [0.25, 0.75, 0.5].map((q) => [r(st.x + st.w * q), r(y)])
  }
  const p = stanze.flatMap((s) => s.posti.map((x) => ({ ...x, muro: s.x }))).find((x) => x.a.bot && !x.a.esce && x.a.nome.toLowerCase() === f.bot.toLowerCase() && (x.a.server ?? '') === f.server)
  if (!p) return []
  // Accanto al muro gli scoppi si spostano un poco in dentro.
  const cx = Math.max(p.x + p.lato / 2, p.muro + 33), cy = p.y + (p.seduto ? 10 : 8)
  return [[r(cx - 9), r(cy)], [r(cx + 9), r(cy)], [r(cx), r(cy - 1)]]
}
/** Quanto si allarga uno scoppio: più in largo che in alto, dove sotto ci sono i nomi. */
const LARGO = 21, ALTO = 13.5
/** I fuochi di un item: tre scoppi, uno dopo l'altro, di dodici scintille ognuno: otto fuori, quattro più dentro. */
export const fuochi = (f, stanze) => centriFesta(f, stanze).map(([x, y], i) =>
  `<i class="scoppio s${i}" data-g="x:${x} y:${y}">${Array.from({ length: 12 }, (_, k) => {
    const a = k < 8 ? ((k + i / 3) * Math.PI) / 4 : ((k + 0.5) * Math.PI) / 2, d = k < 8 ? 1 : 0.5
    return `<b class="c${k % 3}" data-g="dx:${r(Math.cos(a) * d * LARGO)} dy:${r(Math.sin(a) * d * ALTO)}"></b>`
  }).join('')}</i>`).join('')
