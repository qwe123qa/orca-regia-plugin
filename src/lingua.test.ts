// The languages: the Traditional Chinese table has every key of the English one, the panel starts from Orca's language,
// and what the worker writes (status bar, notifications, reasons) is shown in the same one.
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { readFileSync } from 'node:fs'
import { testoAvviso, testoAvvisoViolazioni } from './norma'
import { avvia, deactivate } from './worker'
import { FORSE, FORSE_REGOLA } from './fonti'
import { parole } from './testi'

const forma = (x: any, dove = ''): string[] =>
  typeof x === 'object' && x !== null && !Array.isArray(x) ? Object.entries(x).flatMap(([k, v]) => forma(v, `${dove}.${k}`)) : [`${dove}: ${Array.isArray(x) ? 'list' : typeof x}`]

test('the Traditional Chinese tables have every key of the English ones, with the same kind of value', async () => {
  const { TABELLE } = await import('../panel/testi.js')
  // `pr.parole` is a dictionary of words that English leaves as GitHub writes them.
  const senzaParole = (t: any) => forma({ ...t, pr: { ...t.pr, parole: 0 } }).sort()
  assert.deepEqual(senzaParole(TABELLE['zh-TW']), senzaParole(TABELLE.en))
  const senzaFrasi = (lingua: 'en' | 'zh-TW') => forma({ ...parole(lingua), frasi: {} }).sort()
  assert.deepEqual(senzaFrasi('zh-TW'), senzaFrasi('en'))
})

test('the Traditional Chinese texts use the words of Taiwan', () => {
  const testo = ['../panel/testi.zh-TW.js', './testi.ts'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n')
  for (const parola of ['默認', '設置', '隊列', '信息', '智能體', '菜單', '文件夾', '服務器', '標籤頁', '網絡', '緩存', '沙盒', '打開']) assert.equal(testo.includes(parola), false, parola)
})

test('the language to start from is Traditional Chinese for every Chinese, English for the rest', async () => {
  const { linguaDiSistema } = await import('../panel/testi.js')
  for (const l of ['zh-TW', 'zh-Hant', 'zh-Hant-TW', 'zh_TW', 'zh-HK', 'zh-MO', 'ZH-hant-hk', 'zh', 'zh-CN', 'zh-SG', 'zh-Hans', 'zh-Hans-TW']) assert.equal(linguaDiSistema([l]), 'zh-TW', l)
  for (const l of ['en-US', 'it', 'zha', '', undefined]) assert.equal(linguaDiSistema([l] as any), 'en', String(l))
  assert.equal(linguaDiSistema(['en', 'zh-TW']), 'en')
})

test('the panel follows the language of Orca, tells it to the worker, and a choice made by hand wins', async () => {
  const { avviaLingua } = await import('../panel/lingua.js')
  const { T, impostaLingua } = await import('../panel/testi.js')
  const prova = async (scelta: unknown) => {
    impostaLingua('en')
    const chieste: any[] = []
    const cambi: string[] = []
    // Orca's greeting arrives after the module started: until then `orca.locale` is the one of the browser.
    const api: any = { locale: 'en-US', plugin: { request: async (_: string, dati: any) => (chieste.push(dati), (api.locale = 'zh-Hant'), { linguaScelta: scelta }) } }
    const l = avviaLingua(api, { radice: { lang: '' } as any, deposito: null as any, cambiata: (x: string) => cambi.push(x) } as any)
    await l.pronto
    return { lingua: l.attuale(), scelta: l.scelta(), chieste, cambi, coda: T.schede.queue }
  }
  assert.deepEqual(await prova(null), { lingua: 'zh-TW', scelta: 'orca', chieste: [{}, { sistema: 'zh-TW' }], cambi: ['zh-TW'], coda: '佇列' })
  assert.deepEqual(await prova({ lingua: 'orca', quando: 5 }), { lingua: 'zh-TW', scelta: 'orca', chieste: [{}, { sistema: 'zh-TW' }], cambi: ['zh-TW'], coda: '佇列' })
  // Simplified Chinese, a choice of earlier versions, is the Traditional one now; English stays English.
  assert.deepEqual(await prova({ lingua: 'zh-CN', quando: 5 }), { lingua: 'zh-TW', scelta: 'zh-TW', chieste: [{}, { sistema: 'zh-TW' }], cambi: ['zh-TW'], coda: '佇列' })
  assert.equal((await prova({ lingua: 'en', quando: 5 })).lingua, 'en')
  impostaLingua('en')
})

test('the language is a preference: English, Traditional Chinese or the one of Orca; the choice reaches the worker and can go back to following', async () => {
  const { avviaLingua, sezioneLingua } = await import('../panel/lingua.js')
  const { T, impostaLingua, LINGUE } = await import('../panel/testi.js')
  assert.deepEqual(LINGUE, ['en', 'zh-TW'])
  const html = sezioneLingua('orca', T.lingua)
  assert.deepEqual([...html.matchAll(/value="([^"]+)"( checked)?/g)].map((m) => m[1] + (m[2] ?? '')), ['en', 'zh-TW', 'orca checked'])
  assert.ok(html.includes('English') && html.includes('繁體中文') && html.includes('Follow Orca'))
  const pagina = ['index.html', 'regia.js'].map((f) => readFileSync(new URL('../panel/' + f, import.meta.url), 'utf8')).join('\n')
  assert.ok(!/id="lingue"|id="tabellone"|data-lingua/.test(pagina))
  const salvate: any[] = []
  const api: any = { locale: 'zh-CN', plugin: { request: async (_: string, d: any) => (d.lingua ? (salvate.push(d.lingua), { linguaScelta: { lingua: d.lingua, quando: 1e15 + salvate.length } }) : { linguaScelta: null }) } }
  const l = avviaLingua(api, { radice: { lang: '' } as any, deposito: null as any } as any)
  await l.pronto
  assert.deepEqual([l.attuale(), l.scelta()], ['zh-TW', 'orca'])
  assert.deepEqual(await l.scegli('en'), { ok: true })
  assert.deepEqual([l.attuale(), l.scelta()], ['en', 'en'])
  assert.deepEqual(await l.scegli('orca'), { ok: true })
  assert.deepEqual([l.attuale(), l.scelta()], ['zh-TW', 'orca'])
  assert.equal((await l.scegli('zh-CN')).ok, false)
  assert.deepEqual(salvate, ['en', 'orca'])
  impostaLingua('en')
})

test('every reason the worker can give has its text in Traditional Chinese', async () => {
  const { impostaLingua } = await import('../panel/testi.js')
  const { motivo } = await import('../panel/viste.js')
  // Every `errore:` and `motivo:` written in worker.ts and fonti.ts, with something in place of its values.
  const sorgenti = ['./worker.ts', './fonti.ts'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n')
  const scritti = [...sorgenti.matchAll(/(?:errore|motivo): (?:[^'"`\n{}]*\? )?('(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)/g)]
    .map((m) => m[1].slice(1, -1).replace(/\\(.)/g, '$1').replace(/\$\{dettoComputer\([^)]*\)\}/g, 'the paired server “hub”').replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, 'X'))
    .map((t) => (/: $/.test(t) ? (/register|item from Orca/.test(t) ? t + 'EIO. Nothing was sent.' : t + 'EIO') : t))
    .filter((t) => / /.test(t))
  assert.ok(scritti.length > 30, String(scritti.length))
  impostaLingua('zh-TW')
  try {
    for (const t of [...scritti, FORSE, FORSE_REGOLA, `Orca did not answer in time. ${FORSE}`, `Orca answered something unreadable. ${FORSE_REGOLA}`]) {
      const detto = motivo(t)
      assert.match(detto, /[\u4e00-\u9fff]/, t)
      assert.equal(/nothing|cannot|paired|which|sent/i.test(detto), false, `${t} → ${detto}`)
    }
    assert.equal(motivo('This item is on this computer and “Atlas” is on the paired server “hub”: a choice only goes to a bot on the item\'s computer. Nothing was sent.'), '這個項目在這台電腦上，而「Atlas」在已配對伺服器「hub」上：選擇只會傳給與項目位於同一台電腦的機器人。沒有傳送任何內容。')
    // What Orca or the system says is not touched.
    assert.equal(motivo('spawn orca ENOENT'), 'spawn orca ENOENT')
    assert.equal(motivo('bot offline. Nothing was sent.'), 'bot offline。沒有傳送任何內容。')
  } finally {
    impostaLingua('en')
  }
  assert.equal(motivo(FORSE), FORSE)
})

test('the notifications are in the language asked for, English without one', () => {
  const attese = [{ chi: 'Atlas', titolo: 'Waiting for your answer' }] as any
  assert.deepEqual(testoAvviso(attese, 'Regia', 'zh-TW'), { title: 'Regia：有新的事項等你處理', body: 'Atlas：正在等你回答' })
  assert.deepEqual(testoAvviso(attese), { title: 'Regia: something new is waiting on you', body: 'Atlas: Waiting for your answer' })
  const salto = [{ tipo: 'salto', da: 'Echo', a: '', via: ['Atlas', 'Nova'], cosa: 'Which one?' }] as any
  assert.equal(testoAvvisoViolazioni(salto, 'Regia', 'zh-TW').body, 'Echo 直接向你提問，沒有經過 Atlas、Nova：Which one?')
  assert.equal(testoAvvisoViolazioni(salto).body, 'Echo asked you directly, not Atlas and Nova: Which one?')
})
