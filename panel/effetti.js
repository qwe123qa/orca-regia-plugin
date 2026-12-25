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
/** Quanto sale almeno un razzo, e quanto va lontano la scintilla più veloce: tanto resta libero verso i bordi della mappa. */
const SALITA = 46, RAGGIO = 40, BORDO = RAGGIO + 4
/** I punti dove uno scoppio si vede di più, attorno al suo centro: il bordo, il cuore, e un poco più giù perché cade. */
const OMBRA = Array.from({ length: 24 }, (_, k) => { const a = (k * Math.PI) / 8, v = RAGGIO * (k < 16 ? 0.9 : 0.5); return [Math.cos(a) * v, Math.sin(a) * v + 5] })
/**
 * Dove scoppiano i fuochi di un item, `[x, y, quanto è salito il razzo]`: sopra la stanza del progetto, se no sopra quella
 * del suo bot e vicino a lui. I razzi partono dal pavimento; ogni colpo cerca il posto dove copre meno facce e meno nomi,
 * lontano dai colpi di prima. Vuoto: né l'una né l'altro sono sulla mappa.
 */
export function centriFesta(f, stanze) {
  const nomi = f.stanze.map(liscio).filter(Boolean)
  const suo = (x) => x.a.bot && !x.a.esce && x.a.nome.toLowerCase() === f.bot.toLowerCase() && (x.a.server ?? '') === f.server
  const sua = nomi.map((n) => stanze.find((s) => !s.recinto && liscio(s.nome) === n)).find(Boolean)
  const st = sua ?? stanze.find((s) => s.posti.some(suo))
  if (!st) return []
  const p = sua ? null : st.posti.find(suo), vicino = p ? p.x + p.lato / 2 : null
  // Facce, nomi sotto le facce, e il titolo di ogni stanza.
  const pieni = stanze.flatMap((s) => [[s.x, s.y, s.x + 70, s.y + 16], ...s.posti.map((o) => [o.x - 6, o.y - 2, o.x + o.lato + 6, o.y + o.lato + (o.seduto ? 13 : 2)])])
  const largo = Math.max(...stanze.map((s) => s.x + s.w)), terra = st.y + st.h - 3
  const passi = (da, a) => { const n = Math.max(0, Math.floor((a - da) / 8)); return a <= da ? [(da + a) / 2] : Array.from({ length: n + 1 }, (_, k) => da + ((a - da) * k) / Math.max(1, n)) }
  const xs = passi(Math.max(st.x + 6, BORDO), Math.min(st.x + st.w - 6, largo - BORDO))
  const alto = Math.min(BORDO, terra - SALITA)
  const ys = passi(Math.max(alto, st.y + 12), Math.max(alto, terra - SALITA - 16))
  const posti = xs.flatMap((x) => ys.map((y) => [x, y, OMBRA.filter(([a, b]) => pieni.some(([x1, y1, x2, y2]) => x + a > x1 && x + a < x2 && y + b > y1 && y + b < y2)).length + (vicino === null ? 0 : Math.abs(x - vicino) / 12)]))
  const scelti = []
  for (let i = 0; i < 3; i++) {
    const costo = ([x, y, c]) => c + scelti.reduce((t, [a, b]) => t + Math.max(0, 58 - Math.hypot(x - a, y - b)) * 0.4 + (Math.abs(x - a) < 14 ? 1.5 : 0), 0)
    scelti.push(posti.reduce((m, x) => (costo(x) < costo(m) ? x : m)))
  }
  return scelti.map(([x, y]) => [r(x), r(y), r(terra - y)])
}
/** Quante scintille ha uno scoppio, e quante volte si disegna: la testa e tre di coda, che la seguono. */
const SCINTILLE = 36, CODA = 4
/** Un numero tra 0 e 1 che sembra a caso ma è sempre lo stesso: un ridisegno a metà non deve cambiare lo scoppio. */
const caso = (n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v) }
/**
 * I fuochi di un item: tre colpi sfalsati. Ognuno è un razzo che sale (`su`), un lampo in cima e le scintille, in tutte le
 * direzioni e a velocità diverse: fuori un giro di fini, dentro uno di più grosse e chiare. Si muove il gruppo intero, non
 * ogni quadretto: lo slancio è il gruppo che si allarga (chi sta più fuori va più veloce) frenando, il peso è il gruppo che
 * cade accelerando. La coda è lo stesso gruppo, un attimo dopo; `caldo` è la testa ancora bianca, che dura solo l'inizio;
 * `brilla` sono le poche che si riaccendono un attimo prima di sparire, in due turni.
 */
export const fuochi = (f, stanze) => centriFesta(f, stanze).map(([x, y, su], i) => {
  const lista = Array.from({ length: SCINTILLE }, (_, k) => {
    const n = i * 100 + k, dentro = k % 3 === 2, a = ((k + (caso(n) - 0.5) * 0.8) * 2 * Math.PI) / SCINTILLE
    const v = (dentro ? 0.36 + caso(n + 50) * 0.2 : 0.78 + caso(n + 50) * 0.22) * RAGGIO
    return `<b${dentro ? ' class="chiara"' : k % 3 ? ' class="fine"' : ''} data-g="dx:${r(Math.cos(a) * v)} dy:${r(Math.sin(a) * v)}"></b>`
  })
  const scintille = lista.join(''), turno = (t) => lista.filter((_, k) => k % 6 === t).join('')
  return `<i class="scoppio s${i}" data-g="x:${x} y:${y} su:${su}"><i class="razzo"></i><i class="vampa"></i>${Array.from({ length: CODA }, (_, c) => `<i class="q${CODA - 1 - c}">${scintille}</i>`).join('')}<i class="caldo">${scintille}</i><i class="brilla">${turno(1)}</i><i class="brilla poi">${turno(4)}</i></i>`
}).join('')
