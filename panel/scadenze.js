// Le date delle cose da fare: leggerle da quello che si scrive («call mom fri 3pm», «週五下午3點交報告»), e quanto manca.
// Solo conti: niente pagina, niente storage, niente parole a schermo. `ora` arriva sempre da fuori, in millisecondi.
//
// Una scadenza è `{ giorno: 'AAAA-MM-GG', ore?: 'HH:MM' }`: un giorno del calendario di questa macchina, non un istante. I giorni
// si contano sul calendario: alle 23:59 «domani» è tra un giorno, un minuto dopo è oggi.
const GIORNO_MS = 86_400_000
const due = (n) => String(n).padStart(2, '0')
/** Il numero di un giorno, contato in UTC: l'ora legale non lo sposta. */
const numero = (giorno) => Date.UTC(...giorno.split('-').map((n, i) => (i === 1 ? n - 1 : Number(n)))) / GIORNO_MS
const daNumero = (n) => new Date(n * GIORNO_MS).toISOString().slice(0, 10)
/** Il giorno della settimana, 0 la domenica. */
export const settimana = (giorno) => new Date(numero(giorno) * GIORNO_MS).getUTCDay()
/** Il giorno di adesso, sul calendario di questa macchina. */
export const oggiDi = (ora) => {
  const d = new Date(ora)
  return `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}`
}
const tra = (giorno, n) => daNumero(numero(giorno) + n)
/** Un giorno che esiste, o vuoto: il 30 febbraio no. */
function giornoVero(anno, mese, g) {
  const d = new Date(Date.UTC(anno, mese - 1, g))
  return anno >= 2000 && anno <= 2099 && d.getUTCMonth() === mese - 1 && d.getUTCDate() === g ? `${anno}-${due(mese)}-${due(g)}` : ''
}
/** Una scadenza com'è nello storage o nei campi, controllata. Null: non è una data. Un'ora sbagliata si butta, il giorno resta. */
export function scadenzaDa(x) {
  const m = x && typeof x === 'object' && typeof x.giorno === 'string' ? /^(\d{4})-(\d\d)-(\d\d)$/.exec(x.giorno) : null
  const giorno = m ? giornoVero(Number(m[1]), Number(m[2]), Number(m[3])) : ''
  if (!giorno) return null
  return { giorno, ...(typeof x.ore === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.ore) ? { ore: x.ore } : {}) }
}

/** Quanto manca: `giorni` di calendario (meno di zero: passata), e `tono`: `passata`, `oggi`, `domani` o niente. Con un'ora, oggi è passata quando passa l'ora. */
export function mancano(scade, ora) {
  const giorni = numero(scade.giorno) - numero(oggiDi(ora)), d = new Date(ora)
  const [h, m] = (scade.ore ?? '24:00').split(':').map(Number)
  const tardi = giorni === 0 && d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() > h * 3600 + m * 60
  return { giorni, tono: giorni < 0 || tardi ? 'passata' : giorni === 0 ? 'oggi' : giorni === 1 ? 'domani' : '' }
}

/** Il lunedì della settimana di un giorno: la settimana va dal lunedì alla domenica. */
const lunedi = (giorno) => tra(giorno, -((settimana(giorno) + 6) % 7))
/** Le scelte pronte, in ordine di data. Un giorno si dice una volta sola, col primo dei nomi in quest'ordine; uno già passato non c'è. */
export function pronte(ora) {
  const oggi = oggiDi(ora), lun = lunedi(oggi), [anno, mese] = oggi.split('-').map(Number)
  // Il giorno zero del mese dopo è l'ultimo di questo.
  const fineMese = daNumero(Date.UTC(anno, mese, 0) / GIORNO_MS)
  const tutte = [['today', oggi], ['tomorrow', tra(oggi, 1)], ['dayAfter', tra(oggi, 2)], ['thisThursday', tra(lun, 3)], ['nextTuesday', tra(lun, 8)], ['nextThursday', tra(lun, 10)], ['inAWeek', tra(oggi, 7)], ['monthEnd', fineMese]]
  return tutte.filter(([, g], i) => g >= oggi && tutte.findIndex((x) => x[1] === g) === i).sort((x, y) => numero(x[1]) - numero(y[1]))
}

// ---------- leggere una data ----------
const EN = 'mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?'
const ZH = '(?:週|周|星期|禮拜)[一二三四五六日天]'
const DATA_ZH = `今天|明天|大後天|後天|(?:(?:本|這|下)個?)?${ZH}|(?:20\\d\\d年)?\\d{1,2}月\\d{1,2}[日號]`
const DATA_EN = `today|tomorrow|(?:(?:next|this)\\s+)?(?:${EN})`
const DATA_N = '(?:20\\d\\d/)?\\d{1,2}/\\d{1,2}'
const DATA = `(?:${DATA_ZH}|${DATA_EN}|${DATA_N})`
const PARTE = '凌晨|早上|上午|中午|下午|傍晚|晚上'
const NUM_ZH = '十[一二]?|[一二兩三四五六七八九]'
const ORA = `(?:\\d{1,2}[:：]\\d\\d\\s*(?:am|pm)|\\d{1,2}\\s*(?:am|pm)|\\d{1,2}[:：]\\d\\d|(?:(?:${PARTE})\\s*(?:\\d{1,2}|${NUM_ZH})|\\d{1,2})[點点](?:半|\\d{1,2}分)?)`
// Tra il giorno e l'ora, e tra l'ora e il giorno («3pm tomorrow»).
const QUANDO = `(?:(?<prima>${ORA})(?:\\s+on)?\\s*)?(?<data>${DATA})(?:(?:\\s*[,，]?\\s*|\\s+at\\s+)(?<dopo>${ORA}))?`
// «entro»: si legge e si toglie con la data. 前往, 前端… sono altre parole.
const ENTRO = '(?:\\s*(?:之前|以前|前(?![往進去後面端方鋒言台期置導途提])))?'
// Più date insieme (1/5-1/7, 週六和週日, fri and sat) non sono una scadenza: non si indovina quale.
const INSIEME = '(?:[-~–—、到至和或跟與&]|to\\b|and\\b|or\\b|until\\b)'
const INIZIO = new RegExp(`^${QUANDO}${ENTRO}(?![\\d/%.]*[\\d/%])(?<=[^a-z]|(?=[^a-z'’\\d-])|$)(?!\\s*${INSIEME}\\s*(?:${DATA}|\\d))(?!的|日|之後|以後|後(?=[再才])|\\s+of\\b)`, 'iu')
const FINE = new RegExp(`(?<![a-z\\d/:：.\\-~–—年月到至昨上下本這每隔個大]|${DATA}\\s*${INSIEME}\\s*|\\b(?:the|last|every|each|until|till|since|from|to|of|through|next|this)\\s+)(?:\\b(?:by|on|due|before)\\s+)?${QUANDO}${ENTRO}$`, 'iu')

const GIORNI_EN = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
/** Il giorno di una data scritta, o vuoto. */
function leggiGiorno(t, ora) {
  const oggi = oggiDi(ora), s = t.toLowerCase(), anno = Number(oggi.slice(0, 4))
  const vicino = { 今天: 0, today: 0, 明天: 1, tomorrow: 1, 後天: 2, 大後天: 3 }[s]
  if (vicino !== undefined) return tra(oggi, vicino)
  const n = /^(?:(20\d\d)[/年])?(\d{1,2})[/月](\d{1,2})[日號]?$/.exec(s)
  if (n) {
    const [mese, g] = [Number(n[2]), Number(n[3])]
    if (n[1]) return giornoVero(Number(n[1]), mese, g)
    // Senza l'anno: la prossima volta che viene, oggi compreso.
    const questo = giornoVero(anno, mese, g)
    return questo >= oggi && questo ? questo : giornoVero(anno + 1, mese, g)
  }
  const zh = '日一二三四五六'.indexOf(s.at(-1).replace('天', '日')), g = zh >= 0 ? zh : GIORNI_EN.findIndex((x) => s.replace(/^(next|this)\s+/, '').startsWith(x))
  if (g < 0) return ''
  const dalLunedi = (g + 6) % 7
  if (/^(下|next)/.test(s)) return tra(lunedi(oggi), 7 + dalLunedi)
  if (/^(本|這|this)/.test(s)) {
    // «本週五» di sabato è già passato: non è una scadenza nuova.
    const suo = tra(lunedi(oggi), dalLunedi)
    return suo >= oggi ? suo : ''
  }
  return tra(oggi, (g - settimana(oggi) + 7) % 7)
}
/** Un'ora scritta, come `HH:MM`. Vuoto: non esiste, o non si sa quale sia (晚上12點). */
function leggiOre(t) {
  const s = t.toLowerCase().replace(/\s/g, ''), m = new RegExp(`^(${PARTE})?(\\d{1,2}|${NUM_ZH})(?:[:：](\\d\\d)|[點点](半|\\d{1,2})?分?)?(am|pm)?$`).exec(s)
  if (!m) return ''
  const [, parte, cifra, min1, min2, meta] = m
  const cn = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'].indexOf(cifra === '兩' ? '二' : cifra)
  let h = cn > 0 ? cn : Number(cifra)
  const min = min2 === '半' ? 30 : Number(min1 ?? min2 ?? 0)
  if (meta) {
    if (h < 1 || h > 12) return ''
    h = (h % 12) + (meta === 'pm' ? 12 : 0)
  } else if (parte === '凌晨') h = h === 12 ? 0 : h
  else if (parte === '中午') { if (h < 3) h += 12 }
  else if (parte === '下午' || parte === '傍晚') { if (h < 12) h += 12 }
  else if (parte === '晚上') {
    if (h < 5 || h === 12) return ''
    if (h < 12) h += 12
  } else if (!parte && /[點点]/.test(s) && h >= 1 && h <= 6) h += 12 // «3點» da solo è di pomeriggio: l'anteprima lo mostra.
  return h < 24 && min < 60 ? `${due(h)}:${due(min)}` : ''
}

/**
 * La data all'inizio o alla fine di un testo (prima si guarda l'inizio). Torna `{ testo, scade, pezzo }`: il testo senza la data, la
 * scadenza, e il pezzo riconosciuto (con da che parte sta), per riconoscere quello che si è rifiutato. Null: non c'è, è in mezzo, non
 * esiste, o non c'è altro che la data.
 */
export function trovaData(testo, ora) {
  const t = String(testo ?? '').replace(/\s+/g, ' ').trim()
  for (const [parte, re] of [['<', INIZIO], ['>', FINE]]) {
    const m = re.exec(t)
    if (!m) continue
    const giorno = leggiGiorno(m.groups.data, ora), scritta = m.groups.dopo ?? m.groups.prima
    const ore = scritta ? leggiOre(scritta) : ''
    if (!giorno || (scritta && !ore) || (m.groups.prima && m.groups.dopo)) continue
    const resto = parte === '<' ? t.slice(m[0].length).replace(/^[\s,，、:：;；。\-–—]+/, '') : t.slice(0, m.index).replace(/[\s,，、:：;；\-–—]+$/, '')
    if (resto) return { testo: resto, scade: { giorno, ...(ore ? { ore } : {}) }, pezzo: parte + m[0].trim() }
  }
  return null
}
