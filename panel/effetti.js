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
/** Un numero tra 0 e 1 che sembra a caso ma è sempre lo stesso: un ridisegno a metà non deve cambiare l'effetto. */
const caso = (n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v) }
/** Lo stesso per un quadretto (x, y) di un fotogramma: i vicini non si somigliano, se no il fuoco viene a righe. */
const casoIn = (x, y, f) => { let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(f + 1, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); h = Math.imul(h ^ (h >>> 15), 2246822519); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
/** L'incendio per gravità (uno, due, da tre errori in su nella stanza): quanto della stanza prendono le fiamme e il fuoco sui
 *  muri di fianco, quante faville e quanti sbuffi di fumo. */
const GRAVITA = [{ alte: 0.36, muri: 0.5, faville: 5, fumi: 3 }, { alte: 0.47, muri: 0.68, faville: 9, fumi: 4 }, { alte: 0.6, muri: 0.86, faville: 14, fumi: 6 }]
/** Il lato di un pixel di fuoco, quanti fotogrammi ha il giro, il titolo della stanza (lì il fuoco non arriva), le soglie dal bordo al cuore. */
const PIXEL = 3, FOTOGRAMMI = 6, TITOLO = 18, CALORI = [0.07, 0.24, 0.44, 0.7]
/** Le faville: il loro giro, più lungo di quello delle fiamme, e il lato di un loro pixel. */
const GIRO_FAVILLE = 24, PIXEL_FAVILLA = 2
/** I colori dei quadretti, per numero: 0 è vuoto, poi il fuoco dal bordo al cuore, poi le faville piccole e quelle grosse. */
const TINTE = [null, [201, 42, 20], [244, 88, 28], [255, 157, 31], [255, 224, 79], [255, 122, 24], [255, 186, 44]]
/** Le strisce già calcolate: `chiave` -> { col, righe, giro, celle }, i fotogrammi in fila da sinistra; le ultime viste restano. */
const strisce = new Map()
function striscia(chiave, calcola) {
  const gia = strisce.get(chiave) ?? calcola()
  strisce.delete(chiave)
  strisce.set(chiave, gia)
  if (strisce.size > 80) strisce.delete(strisce.keys().next().value)
  return gia
}

/**
 * I fotogrammi del fuoco di una stanza, a quadretti: il calore nasce sul pavimento e lungo i muri, e a ogni riga più su
 * sbanda e si raffredda. Il caso si ripete, e così il giro si chiude senza salti. Dove c'è
 * una faccia, il suo segno o il suo nome il fuoco non si disegna: gli arde dietro.
 */
function fotogrammi(st, g) {
  const liberi = st.posti.filter((o) => !o.a.esce).flatMap((o) => [[o.x - 1.5, o.y - 1.5, o.x + o.lato + 1.5, o.y + o.lato + 1.5], ...(o.seduto ? [[o.x + o.lato - 6, o.y - 10, o.x + o.lato + 8, o.y + 1], [o.x + o.lato / 2 - 24, o.y + o.lato, o.x + o.lato / 2 + 24, o.y + o.lato + 13]] : [])])
  const chiave = `f${[st.x, st.y, st.w, st.h, g.alte, ...liberi.flat()].map(r).join('_')}`
  const fatta = striscia(chiave, () => {
    const col = Math.max(4, Math.round((st.w - 2) / PIXEL)), righe = Math.max(4, Math.floor((st.h - TITOLO) / PIXEL)), lato = (st.w - 2) / col
    const alte = (st.h * g.alte) / PIXEL, muri = (st.h * g.muri) / PIXEL, seme = Math.round(st.x + st.y * 3)
    // Le lingue: ogni sette quadretti circa una punta, chi alta e chi bassa.
    const punta = Array.from({ length: Math.ceil(col / 7) + 2 }, (_, k) => (k % 2 ? 0.3 : 0.78) + caso(seme + k) * 0.34)
    const base = Array.from({ length: col }, (_, x) => { const k = x / 7, a = Math.floor(k), t = k - a; return punta[a] * (1 - t) + punta[a + 1] * t })
    const coperti = new Uint8Array(col * righe)
    for (const [a, b, c, d] of liberi) {
      for (let y = 0; y < righe; y++) {
        const py = st.y + st.h - 1 - (y + 1) * PIXEL
        if (py + PIXEL > b && py < d) for (let x = 0; x < col; x++) { const px = st.x + 1 + x * lato; if (px + lato > a && px < c) coperti[y * col + x] = 1 }
      }
    }
    const celle = new Uint8Array(col * FOTOGRAMMI * righe)
    for (let f = 0; f < FOTOGRAMMI; f++) {
      const ora = Array.from({ length: righe }, () => new Float32Array(col))
      for (let y = 0; y < righe; y++) {
        // A ogni fotogramma il disegno sale di tre quadretti.
        const v = (y - f * 3 + righe * FOTOGRAMMI * 3) % (FOTOGRAMMI * 3)
        for (let x = 0; x < col; x++) {
          if (!y) ora[y][x] = base[x] * (0.86 + 0.14 * Math.sin((f / FOTOGRAMMI) * 2 * Math.PI + x * 0.7))
          else {
            const da = Math.max(0, Math.min(col - 1, x + Math.floor(casoIn(x, v, 0) * 3) - 1))
            ora[y][x] = Math.max(0, ora[y - 1][da] - (casoIn(x, v, 1) * 2) / alte)
          }
          const muro = Math.min(x, col - 1 - x)
          if (muro < 2 && y < muri) ora[y][x] = Math.max(ora[y][x], (0.75 - (0.5 * y) / muri) * (0.45 + 0.75 * casoIn(x, v, 2)) - muro * 0.08)
        }
      }
      for (let y = 0; y < righe; y++) for (let x = 0; x < col; x++) if (!coperti[y * col + x]) celle[(righe - 1 - y) * col * FOTOGRAMMI + f * col + x] = CALORI.filter((soglia) => ora[y][x] > soglia).length
    }
    return { col, righe, giro: FOTOGRAMMI, celle }
  })
  return { chiave, ...fatta }
}

/** I fotogrammi delle faville: ognuna nasce tra le fiamme, sale sbandando, si fa rada e si spegne; sfalsate, il giro si chiude da sé. */
function volo(st, g) {
  const chiave = `v${[st.w, st.h, g.alte].map(r).join('_')}`
  const fatta = striscia(chiave, () => {
    const col = Math.round(st.w / PIXEL_FAVILLA), righe = Math.round(st.h / PIXEL_FAVILLA), celle = new Uint8Array(col * GIRO_FAVILLE * righe)
    for (let k = 0; k < g.faville; k++) {
      const grossa = k % 3 === 0, vita = 13 + Math.floor(caso(k + 90) * 10), via = Math.floor(caso(k + 70) * GIRO_FAVILLE)
      const x0 = 6 + ((k * 0.618 + 0.2) % 1) * (st.w - 12), y0 = st.h * (1 - g.alte * (0.45 + caso(k + 40) * 0.4)), su = st.h * (0.22 + caso(k + 60) * 0.2), dx = (caso(k + 80) - 0.5) * 26
      for (let t = 0; t < vita; t++) {
        const q = t / vita, f = (via + t) % GIRO_FAVILLE, l = grossa && q < 0.7 ? 2 : 1
        // Verso la fine sfavilla: un fotogramma sì e uno no.
        if (q > 0.7 && t % 2) continue
        const x = Math.round((x0 + dx * q) / PIXEL_FAVILLA), y = Math.round((y0 - su * q) / PIXEL_FAVILLA)
        for (let a = 0; a < l; a++) for (let b = 0; b < l; b++) if (x + a >= 0 && x + a < col && y + b >= 0 && y + b < righe) celle[(y + b) * col * GIRO_FAVILLE + f * col + x + a] = grossa ? 6 : 5
      }
    }
    return { col, righe, giro: GIRO_FAVILLE, celle }
  })
  return { chiave, ...fatta }
}

const FUMO = [['01110000000', '11111100000', '11111111000', '11111111110', '01111111100', '00111110000'], ['00111000000', '01111110000', '11111111100', '11111111110', '01111111000', '00011110000']]
/** Il fumo: due veli che salgono sfalsati, ognuno coi suoi sbuffi. Il disegno è in misure della stanza. */
function fumo(st, livello, g) {
  const sbuffi = Array.from({ length: g.fumi }, (_, k) => {
    const l = 44 + livello * 8 + caso(k + 5) * 16, q = l / 11
    const x = ((k * 0.618 + 0.1) % 1) * (st.w - l * 0.6) - l * 0.2, y = 8 + caso(k + 20) * st.h * 0.2 + (k % 3) * st.h * 0.05
    return [k % 2, FUMO[(k >> 1) % 2].map((riga, n) => { const da = riga.indexOf('1'), quanti = riga.lastIndexOf('1') - da + 1; return `M${r(x + da * q)} ${r(y + n * q)}h${r(quanti * q)}v${r(q)}h${r(-quanti * q)}z` }).join('')]
  })
  return [0, 1].map((v) => `<i class="fumata v${v}" data-g="su:${r(st.h * 0.24)}"><svg viewBox="0 0 ${r(st.w)} ${r(st.h)}" preserveAspectRatio="none" aria-hidden="true">${sbuffi.filter(([a]) => a === v).map(([, d]) => `<path d="${d}"/>`).join('')}</svg></i>`).join('')
}

/** Quanto è grave l'incendio di una stanza: uno, due, tre (da tre errori in su). */
const gravitaDi = (st) => Math.max(1, Math.min(3, st.posti.filter((p) => p.a.stato === 'errore' && !p.a.esce).length))
/** I quadretti del fuoco di una stanza, per le prove. */
export const quadretti = (st, livello = gravitaDi(st)) => fotogrammi(st, GRAVITA[livello - 1])
/**
 * L'incendio di una stanza: la luce che pulsa su tutto, il fumo in alto, le fiamme, le faville. Più errori ha, più è grande.
 * Sei pezzi che si muovono, e basta: fiamme e faville sono due tele piccole coi fotogrammi in fila, dipinte una volta sola
 * (`dipingi`), che scorrono a scatti; le ingrandisce la scheda grafica.
 */
export function fiamme(st, livello = gravitaDi(st)) {
  const g = GRAVITA[livello - 1], f = fotogrammi(st, g), v = volo(st, g)
  const tela = (x) => `<canvas data-striscia="${x.chiave}" width="${x.col * x.giro}" height="${x.righe}"></canvas>`
  return `<div class="incendio l${livello}" data-g="x:${r(st.x)} y:${r(st.y)} lw:${r(st.w)} lh:${r(st.h)}"><i class="bagliore"></i>${fumo(st, livello, g)}<i class="fiamma" data-g="lh:${f.righe * PIXEL}">${tela(f)}</i><i class="faville">${tela(v)}</i><i class="cornice"></i></div>`
}

const dipinte = new WeakMap()
/** Dipinge le tele nuove o cambiate dentro `el`; quelle già dipinte non si toccano. */
export function dipingi(el) {
  for (const tela of el.querySelectorAll('canvas[data-striscia]')) {
    const chiave = tela.dataset.striscia, s = strisce.get(chiave)
    if (!s || dipinte.get(tela) === chiave) continue
    const c = tela.getContext('2d')
    if (!c) continue
    const foto = c.createImageData(s.col * s.giro, s.righe)
    s.celle.forEach((n, k) => { if (n) foto.data.set([...TINTE[n], 255], k * 4) })
    c.putImageData(foto, 0, 0)
    dipinte.set(tela, chiave)
  }
}

/** Quanto dura il fuoco di prova delle preferenze. */
export const PROVA_FUOCO_MS = 5000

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
