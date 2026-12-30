// The plugin on a setup it has never seen: invented bots and projects (demo/demo.mjs), and nothing
// configured. These tests are about the generic parts: who holds the queue, how titles are read, the
// optional state file, the settings, and what the worker reads and launches.
import { lettiAlGiro } from '../panel/letti.js'
import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { readdirSync, readFileSync } from 'node:fs'
import { BOTS, HOME, demoCli, demoHomes, demoSandbox, demoState } from '../demo/demo.mjs'
import { argomentiDi, argomentiSforzo, cliDiLinux, cliDiWindows, COMANDI, envPerLaCli, eseguibileBuono, eseguibiliCli, leggiCliAGiri, leggiMascotta, leggiPfp, leggiRegistro, leggiSandbox, mascotteOrca, memoriaCli, ORCA_APP, RIPROVA_BOT_MS, RIPROVA_SERVER_MS, MASSIMO_SFORZI, RIPROVA_SFORZO_MS, SCADENZA_SFORZO_MS, SFORZI_INSIEME, type Dipendenze, type Posto } from './fonti'
import { componi, componiCoda, leggiTitolo, normaCli, normaMotore, normaSandbox, normaSchede, offertaCreaBot, orchestratoreTra, ordinaProgetti, proveFinite, serverDi, voceBarra, soloAutomazione, soloCorsa } from './norma'
import { impostazioniDa, NEUTRE, NOME, type Opzioni } from './opzioni'
import { falliteNuove, finita, sollecita, statoFalliteDa, testoFallite, testoSollecito } from './promemoria'
import { parole } from './testi'
import { avvia, conNonLetti, deactivate, GIRO_A_RIPOSO_MS, GIRO_CLI_MS } from './worker'
import { COMANDI_VISTE } from './protocol'
import { vistaDa, VISTE_COMANDI } from '../panel/viste.js'

const NOW = Date.UTC(2026, 5, 10, 12, 0, 0)
const con = (o: Partial<Opzioni>): Opzioni => ({ ...NEUTRE, ...o })

function parte() {
  const c = demoCli(NOW) as Record<string, any>
  const perBot: Record<string, any> = {}
  for (const b of Object.values(BOTS)) perBot[b.id] = { item: c[`bot item list --bot ${b.id}`], lavori: c[`bot work list --bot ${b.id}`], chat: c[`bot chats --bot ${b.id}`] }
  return normaCli({ bots: c['bot list'].bots, perBot, schede: c['worktree ps --limit 300'].worktrees, automazioni: c['automations list'].automations, posta: c['orchestration inbox --limit 40 --full'].messages }, HOME)
}
const quadro = (o: Partial<Opzioni> = {}, altro: Record<string, unknown> = {}) =>
  componi({ adesso: NOW, cli: { parte: parte(), quando: NOW, errore: null }, motore: { parte: null, errore: null }, motoreSpento: true, api: { workspaces: null }, botInArrivo: [], casa: HOME, opzioni: con(o), ...altro })

test('with nothing configured the queue is every bot\'s open items, grouped by bot', () => {
  const q = quadro()
  assert.equal(q.coda.diTutti, true)
  assert.equal(q.coda.bot, '')
  assert.equal(q.coda.presente, true)
  // Every open item of every bot is there, and each one says whose it is.
  const aperti = q.bot.reduce((n, b) => n + b.item.length, 0)
  assert.equal(q.coda.voci.length, aperti)
  assert.ok(q.coda.voci.every((v) => q.bot.some((b) => b.nome === v.bot)))
  // The lanes are the bots that have items, in the order Orca lists them.
  assert.deepEqual(q.coda.progetti, ['Atlas', 'Echo', 'Pixel', 'Nova', 'Sage', 'Bolt'])
  assert.ok(q.coda.voci.every((v) => v.progetto === v.bot))
  // Two bots can number their items alike: the key carries the bot too.
  assert.equal(new Set(q.coda.voci.map((v) => v.uid)).size, q.coda.voci.length)
  assert.ok(q.coda.voci.every((v) => v.uid.startsWith(q.bot.find((b) => b.nome === v.bot)!.id + ':')))
  // What waits on the person is counted across all bots.
  assert.equal(q.coda.aspettano, q.attese.filter((a) => a.origine === 'item').length)
})

test('nothing in the picture comes from anywhere but the data it was given', () => {
  const testo = JSON.stringify(quadro()) + JSON.stringify(quadro({ codaBot: 'Atlas' }))
  // Every bot named in the picture is one of the invented ones: the code brings no name of its own.
  const nomi = new Set(Object.values(BOTS).map((b) => b.name))
  for (const q of [quadro(), quadro({ codaBot: 'Atlas' })]) assert.ok(q.bot.every((b) => nomi.has(b.nome)) && q.coda.voci.every((v) => nomi.has(v.bot)))
  // No absolute home path of any system.
  assert.equal(/\/(Users|home)\//.test(testo), false)
  // The home folder is shortened, never spelled out.
  assert.equal(testo.includes(HOME), false)
})

test('the queue holder is found by id, by name without emoji or punctuation, or by home folder', () => {
  const bot = parte().bot
  const atlas = BOTS.atlas
  assert.equal(orchestratoreTra(bot, atlas.id)?.nome, 'Atlas')
  assert.equal(orchestratoreTra(bot, atlas.id.toUpperCase())?.nome, 'Atlas')
  assert.equal(orchestratoreTra(bot, 'atlas')?.nome, 'Atlas')
  assert.equal(orchestratoreTra(bot, '  ATLAS ')?.nome, 'Atlas')
  // A renamed bot keeps its queue: the name is compared without emoji or signs.
  const rinominato = bot.map((b) => (b.nome === 'Atlas' ? { ...b, nome: '👑 Atlas!' } : b))
  assert.equal(orchestratoreTra(rinominato, 'Atlas')?.nome, '👑 Atlas!')
  assert.equal(orchestratoreTra(rinominato, '👑 atlas')?.nome, '👑 Atlas!')
  // By home folder, when the name is something else entirely.
  const altroNome = bot.map((b) => (b.nome === 'Atlas' ? { ...b, nome: 'Conductor' } : b))
  assert.equal(orchestratoreTra(altroNome, 'atlas')?.nome, 'Conductor')
  // No choice, no holder: no bot is assumed.
  assert.equal(orchestratoreTra(bot, ''), undefined)
  assert.equal(orchestratoreTra(bot, '   '), undefined)
  assert.equal(orchestratoreTra(bot, 'Nobody'), undefined)
})

test('with a queue holder the queue is its items only, in project lanes', () => {
  const q = quadro({ codaBot: 'Atlas', corsie: ['Orbit API'] })
  assert.equal(q.coda.diTutti, false)
  assert.equal(q.coda.bot, 'Atlas')
  assert.equal(q.coda.voci.length, q.bot.find((b) => b.nome === 'Atlas')!.item.length)
  assert.ok(q.coda.voci.every((v) => v.bot === 'Atlas'))
  // The chosen lane first, the others in alphabetical order, items with no project last.
  assert.deepEqual(q.coda.progetti, ['Orbit API', 'Field Notes', 'Lumen Web', ''])
  // An item of another bot that waits is still a wait (for notifications), outside the queue.
  assert.ok(q.attese.some((a) => a.chi === 'Sage'))
})

test('a queue holder that does not exist gives an empty queue that says so, and never a made-up one', () => {
  const q = quadro({ codaBot: 'Nobody' })
  assert.deepEqual([q.coda.presente, q.coda.voci.length, q.coda.bot], [false, 0, 'Nobody'])
  // An id is not a name to show.
  assert.equal(quadro({ codaBot: 'ffffffff-ffff-4fff-8fff-ffffffffffff' }).coda.bot, 'the chosen bot')
})

test('titles: the documented format is read, any other title is left as it is', () => {
  const t = leggiTitolo('🔴 Orbit API · Rotate the password · ⏰ 24/12 17:00', NOW, con({}))
  assert.deepEqual([t.priorita, t.conPallino, t.progetto, t.testo, t.conOra], [0, true, 'Orbit API', 'Rotate the password', true])
  const d = new Date(t.scadenza!)
  assert.deepEqual([d.getDate(), d.getMonth() + 1, d.getHours(), d.getMinutes()], [24, 12, 17, 0])
  // English words around the date are understood too.
  assert.ok(leggiTitolo('🟠 Docs · Write the guide · ⏰ by 24/12', NOW, con({})).scadenza)
  assert.ok(leggiTitolo('Invoice overdue since 02/06', NOW, con({})).scadenza)
  // The four dots.
  assert.deepEqual(['🔴', '🟠', '🟡', '⚪'].map((p) => leggiTitolo(`${p} X · y`, NOW, con({})).priorita), [0, 1, 2, 3])
  // A plain title: no priority, no project, the text untouched. No project name is known in advance.
  for (const titolo of ['Write the onboarding checklist', 'Website: new landing page', 'Fix bug #214 · urgent']) {
    const p = leggiTitolo(titolo, NOW, con({}))
    assert.deepEqual([p.priorita, p.conPallino, p.progetto, p.testo], [3, false, '', titolo], titolo)
  }
  // «Project: what» counts only for a project the person listed in the settings.
  assert.equal(leggiTitolo('Website: new landing page', NOW, con({ corsie: ['Website'] })).progetto, 'Website')
})

test('titles are never parsed when the setting is off', () => {
  const titolo = '🔴 Orbit API · Rotate the password · ⏰ 24/12 17:00'
  assert.deepEqual(leggiTitolo(titolo, NOW, con({ leggiTitoli: false })), { priorita: 3, conPallino: false, progetto: '', testo: titolo, scadenza: null, conOra: false })
  const q = quadro({ codaBot: 'Atlas', leggiTitoli: false })
  assert.deepEqual(q.coda.progetti, [''])
  assert.ok(q.coda.voci.every((v) => v.priorita === 3 && !v.scadenza && v.testo === v.titolo))
})

test('lanes are ordered by the setting, then alphabetically; the code has no list of its own', () => {
  assert.deepEqual(ordinaProgetti(['Zeta', '', 'alpha', 'Beta'], []), ['alpha', 'Beta', 'Zeta', ''])
  assert.deepEqual(ordinaProgetti(['Zeta', '', 'alpha', 'Beta'], ['Zeta']), ['Zeta', 'alpha', 'Beta', ''])
})

test('the status bar and the notifications carry the plugin\'s name and no one else\'s', () => {
  const tutti = voceBarra(quadro())
  assert.ok(tutti.text.startsWith(NOME + ' · '))
  assert.ok(tutti.tooltip.startsWith('Decide now\n'), tutti.tooltip)
  assert.ok(tutti.tooltip.length <= 256)
  assert.ok(voceBarra(quadro({ codaBot: 'Atlas' })).tooltip.startsWith('Decide now · Atlas\n'))
  const vuoto = voceBarra(componi({ adesso: NOW, cli: { parte: { ...parte(), bot: [] }, quando: NOW, errore: null }, motore: { parte: null, errore: null }, motoreSpento: true, api: { workspaces: null }, botInArrivo: [], opzioni: NEUTRE }))
  assert.deepEqual([vuoto.text, vuoto.tone], [NOME, 'neutral'])
  assert.ok(vuoto.tooltip.startsWith('Nothing to decide in the queue.'))
})

test('the status bar speaks the language of Orca once a panel says it, and the chosen one after a choice', async () => {
  const { host, worker } = await monta(finte(), {}, { 'sollecito.minuti': 0 })
  await worker.request('regia.quadro')
  const barra = (): any => host.callsOf('statusBar.update').at(-1)
  assert.match(barra().text, /to decide/)
  // The language of Orca is not a choice: every panel still starts from its own.
  assert.deepEqual(await worker.request('regia.lingua', { sistema: 'zh-TW' }), { linguaScelta: null })
  assert.match(barra().text, /項待決定/)
  assert.match(barra().tooltip, /^現在決定/)
  assert.deepEqual(host.callsOf('storage.set').at(-1), { key: 'lingua.orca', value: 'zh-TW' })
  assert.equal(((await worker.request('regia.lingua', { lingua: 'en' })) as any).linguaScelta.lingua, 'en')
  assert.match(barra().text, /to decide/)
  assert.equal(((await worker.request('regia.lingua', { lingua: 'zh-TW' })) as any).linguaScelta.lingua, 'zh-TW')
  assert.match(barra().text, /項待決定/)
  // Back to following Orca: its language again, and it is what the panels read.
  await worker.request('regia.lingua', { lingua: 'en' })
  assert.equal(((await worker.request('regia.lingua', { lingua: 'orca' })) as any).linguaScelta.lingua, 'orca')
  assert.match(barra().text, /項待決定/)
  assert.deepEqual(await worker.request('regia.lingua', { lingua: 'zh-XX' }), { errore: 'The panel sent an invalid language: nothing changed.' })
})

test('Simplified Chinese saved by an earlier version, as a choice or as the language of Orca, is Traditional Chinese now', async () => {
  const scelta = await monta(finte(), {}, { lingua: { lingua: 'zh-CN', quando: 5 } })
  assert.deepEqual(((await scelta.worker.request('regia.quadro')) as any).linguaScelta, { lingua: 'zh-TW', quando: 5 })
  const orca = await monta(finte(), {}, { 'lingua.orca': 'zh-CN' })
  await orca.worker.request('regia.quadro')
  assert.match((orca.host.callsOf('statusBar.update').at(-1) as any).text, /項待決定/)
})

test('settings: the defaults assume nothing, and odd values fall back to them', () => {
  const d = impostazioniDa({})
  assert.deepEqual(d, { codaBot: '', leggiTitoli: true, corsie: [], alias: {}, secondi: 20, avvisi: true, botAttesi: [], fileStato: '', orca: '', animazioni: true })
  assert.deepEqual(impostazioniDa(null), d)
  const s = impostazioniDa({ queueBot: '  Atlas ', titleFormat: false, laneOrder: 'Web, API ,Web,, ', animations: 'off', refreshSeconds: 5, notifications: false, expectedBots: 'Quill', stateFile: ' ~/state.json ', orcaCli: '/opt/orca' })
  assert.deepEqual(s, { codaBot: 'Atlas', leggiTitoli: false, corsie: ['Web', 'API'], alias: {}, secondi: 10, avvisi: false, botAttesi: ['Quill'], fileStato: '~/state.json', orca: '/opt/orca', animazioni: false })
  assert.equal(impostazioniDa({ refreshSeconds: 9999 }).secondi, 300)
  assert.equal(impostazioniDa({ refreshSeconds: 'soon', queueBot: 7, laneOrder: null }).secondi, 20)
  assert.equal(impostazioniDa({ queueBot: 7 }).codaBot, '')
  assert.equal(impostazioniDa({ queueBot: 'x'.repeat(500) }).codaBot.length, 80)
})

// ---------- the worker, on a stand-in Orca and stand-in files ----------

type Finte = { cli: Record<string, unknown>; dip: Dipendenze; lanci: string[][]; letti: string[]; guardati: string[]; timer: { ms: number; fn: () => void }[]; elencati: string[]; byte: string[]; invii: { argomenti: string[]; ingresso: string }[]; link: string[] }
const SB = HOME + '/orca/sandbox'
/** `sandbox`: files under ~/orca/sandbox by relative path (`attive/<id>.json`, `registri/<name>.log`); without it there is no sandbox. */
function finte(file: Record<string, string> = {}, sandbox?: Record<string, string>): Finte {
  const cli = demoCli(NOW) as Record<string, unknown>
  const homes = demoHomes() as Record<string, unknown>
  const lanci: string[][] = [], letti: string[] = [], guardati: string[] = [], timer: { ms: number; fn: () => void }[] = [], elencati: string[] = [], byte: string[] = []
  // The only command that writes (the rule of a bot of the hierarchy): arguments and standard input.
  const invii: { argomenti: string[]; ingresso: string }[] = []
  const link_: string[] = []
  const nelSb = (p: string) => (sandbox && p.startsWith(SB + '/') ? sandbox[p.slice(SB.length + 1)] : undefined)
  const dip: Dipendenze = {
    casa: HOME,
    vivo: () => true,
    adesso: () => NOW,
    lancia: async (_eseguibile, argomenti) => {
      lanci.push(argomenti)
      const chiave = argomenti.filter((a) => a !== '--json').join(' ')
      if (!(chiave in cli)) throw new Error('no such command in the demo: ' + chiave)
      return JSON.stringify({ ok: true, result: cli[chiave] })
    },
    lanciaCon: async (_eseguibile, argomenti, ingresso) => {
      invii.push({ argomenti, ingresso })
      return JSON.stringify({ ok: true, result: { messageId: 'msg_demo' } })
    },
    apriLink: async (link) => void link_.push(link),
    leggiFile: async (percorso) => {
      letti.push(percorso)
      const casa = /\/\.orca\/bots\/([^/]+)\/bot\.json$/.exec(percorso)?.[1]
      if (casa && homes[casa]) return JSON.stringify(homes[casa])
      if (percorso in file) return file[percorso]
      throw new Error('ENOENT: ' + percorso)
    },
    // Like readdir: a folder that does not exist is an error (there is no audit sandbox on this machine).
    elenca: async (cartella) => {
      elencati.push(cartella)
      if (cartella.endsWith('/.orca/bots')) return Object.keys(homes)
      if (sandbox && (cartella === SB || cartella.startsWith(SB + '/'))) {
        const sotto = cartella === SB ? '' : cartella.slice(SB.length + 1) + '/'
        return [...new Set(Object.keys(sandbox).filter((k) => k.startsWith(sotto)).map((k) => k.slice(sotto.length).split('/')[0]))]
      }
      if (cartella.includes('/.orca/bots/')) return []
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
    },
    stato: async (percorso) => {
      const s = nelSb(percorso)
      if (s === undefined) throw new Error('ENOENT')
      return { file: true, byte: new TextEncoder().encode(s).length, modificato: NOW }
    },
    vero: async (percorso) => percorso,
    leggiByte: async (percorso) => {
      byte.push(percorso)
      const s = nelSb(percorso)
      if (s === undefined) throw new Error('ENOENT')
      return new TextEncoder().encode(s)
    },
    dopo: (ms, fn) => {
      timer.push({ ms, fn })
      return { annulla() {} }
    },
    osserva: (cartella) => {
      guardati.push(cartella)
      return { chiudi() {} }
    }
  }
  return { cli, dip, lanci, letti, guardati, timer, elencati, byte, invii, link: link_ }
}

let attivo: { deactivate(): Promise<void> | void } | undefined
afterEach(async () => {
  await attivo?.deactivate()
  attivo = undefined
})
// Orca takes a reply to the panel only if `z.json()` does: one `undefined` anywhere and the whole reply is refused.
// `worker.request` skips that check, so every reply of these tests also goes through the same check of Orca's mock host.
function checked<W extends { request: (...a: any[]) => Promise<any> }>(worker: W): W {
  const direct = worker.request
  worker.request = async (...a: any[]) => {
    const reply = await direct(...a)
    await mockHost({ requests: { reply } }).bridge.call('plugin.request', { name: 'reply' })
    return reply
  }
  return worker
}

const COMANDI_MANIFEST = ['show', 'show-overview', 'show-queue', 'show-office', 'show-todo', 'show-automations']

async function monta(f: Finte, settings: Record<string, unknown> = {}, storage: Record<string, any> = {}) {
  const host = mockHost({
    results: { 'workspace.list': { workspaces: [], truncated: false }, 'terminal.focus': { focused: true }, 'workspace.open': { opened: true }, 'commands.run': { ran: true }, 'notifications.show': { delivered: true }, 'statusBar.update': { ok: true } },
    settings,
    storage
  })
  const worker = await mountWorker({ default: (orca) => avvia(orca, f.dip), deactivate }, { host, events: ['agent.status.changed', 'workspace.changed', 'workspace.created', 'workspace.removed'], commands: COMANDI_MANIFEST })
  attivo = worker
  return { host, worker: checked(worker) }
}

test('the CLI is launched with an environment that has APPDATA on Windows, where the worker has none', () => {
  // Orca starts the worker with a reduced environment: on Windows there is no APPDATA, and the CLI
  // cannot find the runtime of Orca without it, so every command comes back `runtime_unavailable`.
  const win = envPerLaCli({ SystemRoot: 'C:\\Windows' }, 'C:\\Users\\demo', 'win32')
  assert.equal(win.APPDATA, 'C:\\Users\\demo\\AppData\\Roaming')
  assert.equal(win.LOCALAPPDATA, 'C:\\Users\\demo\\AppData\\Local')
  // What the worker already has is left as it is.
  assert.equal(win.SystemRoot, 'C:\\Windows')
  assert.equal(envPerLaCli({ APPDATA: 'D:\\altro' }, 'C:\\Users\\demo', 'win32').APPDATA, 'D:\\altro')
  // Anywhere else nothing changes.
  assert.deepEqual(envPerLaCli({ PATH: '/usr/bin' }, '/home/demo', 'linux'), { PATH: '/usr/bin' })
})

test('on Windows the CLI is looked for by its full path, because the worker runs inside the app folder', () => {
  // Launched by name alone, the CLI looks for its command in the folder it sits in, and the worker
  // runs inside the app folder: from there the command is not there, and every call dies.
  const app = 'C:\\Users\\demo\\AppData\\Local\\Programs\\orca'
  const cli = `${app}\\resources\\bin\\orca.exe`
  assert.deepEqual(cliDiWindows('win32', `${app}\\resources`, `${app}\\Orca.exe`, 'C:\\Users\\demo'), [cli])
  // Without `resourcesPath` the folder comes from the executable that is running.
  assert.deepEqual(cliDiWindows('win32', '', `${app}\\Orca.exe`, 'C:\\Users\\demo'), [cli])
  // With neither, the default install folder is tried.
  assert.deepEqual(cliDiWindows('win32', '', '', 'C:\\Users\\demo'), [cli])
  // Anywhere else nothing is added: the CLI is where `ORCA_APP` says.
  assert.deepEqual(cliDiWindows('linux', '/opt/orca/resources', '/opt/orca/orca', '/home/demo'), [])
})

const MAC: Posto = { sistema: 'darwin', ambiente: {} }
const LINUX: Posto = { sistema: 'linux', ambiente: {} }

test('one list of executables for the reads and for a choice sent: the setting, the app of this system, then PATH', () => {
  assert.deepEqual(eseguibiliCli('', HOME, MAC), [ORCA_APP, 'orca'])
  assert.deepEqual(eseguibiliCli(' ~/bin/orca ', HOME, MAC), [HOME + '/bin/orca', ORCA_APP, 'orca'])
  // The macOS app path is tried on macOS only: on Windows it would be a folder at the root of the disk.
  const app = 'C:\\Users\\demo\\AppData\\Local\\Programs\\orca'
  const win: Posto = { sistema: 'win32', ambiente: {}, risorse: `${app}\\resources`, eseguibile: `${app}\\Orca.exe` }
  assert.deepEqual(eseguibiliCli('', 'C:\\Users\\demo', win), [`${app}\\resources\\bin\\orca.exe`, 'orca'])
  for (const posto of [LINUX, { sistema: 'freebsd', ambiente: {} } as Posto]) assert.equal(eseguibiliCli('', HOME, posto).includes(ORCA_APP), false)
  // The executable that answered the reads is the one a choice is sent with.
  const dip = { ...finte().dip, posto: win }
  const mem = memoriaCli()
  mem.buono = 'orca'
  assert.equal(eseguibileBuono(dip, '', mem), 'orca')
  assert.equal(eseguibileBuono(dip, '', memoriaCli()), `C:\\Users\\demo\\AppData\\Local\\Programs\\orca\\resources\\bin\\orca.exe`)
})

test('on Linux the CLI is looked for in the shim Orca keeps, then in the installed app, then as `orca-ide`', () => {
  const candidates = cliDiLinux('/home/demo', 'linux', { ORCA_USER_DATA_PATH: '/home/demo/.xdg/orca' }, '/opt/Orca/resources', '/usr/lib/orca-ide/app.asar.unpacked/out/main/plugin-host-entry.js')
  assert.equal(candidates[0], '/home/demo/.xdg/orca/linux-orca-cli-shim/orca')
  assert.equal(candidates[1], '/home/demo/.config/orca/linux-orca-cli-shim/orca')
  assert.ok(candidates.includes('/opt/Orca/resources/bin/orca-ide'))
  assert.ok(candidates.includes('/usr/lib/orca-ide/bin/orca-ide'))
  assert.equal(candidates.at(-1), '/home/demo/.local/bin/orca-ide')
  assert.equal(new Set(candidates).size, candidates.length)
  // Orca before 1.4.280 does not give its data folder: the default one is tried, once.
  assert.equal(cliDiLinux('/home/demo', 'linux', { ORCA_USER_DATA_PATH: '   ' }, '', '')[0], '/home/demo/.config/orca/linux-orca-cli-shim/orca')
  assert.equal(cliDiLinux('/home/demo', 'linux', { ORCA_USER_DATA_PATH: '/home/demo/.config/orca' }, '', '').filter((c) => c.endsWith('linux-orca-cli-shim/orca')).length, 1)
  assert.deepEqual(cliDiLinux('/Users/demo', 'darwin', {}, '/Applications/Orca.app/Contents/Resources', ''), [])
  assert.deepEqual(cliDiLinux('C:\\Users\\demo', 'win32', {}, '', ''), [])
})

test('on Linux a bare `orca` is never run, not even last: there it is the GNOME screen reader', async () => {
  for (const posto of [LINUX, { sistema: 'linux', ambiente: { ORCA_USER_DATA_PATH: '/home/demo/.config/orca', PATH: '/usr/bin' }, risorse: '/opt/Orca/resources' } as Posto]) {
    const lista = eseguibiliCli('', '/home/demo', posto)
    assert.equal(lista.at(-1), 'orca-ide')
    assert.equal(lista.includes('orca'), false)
    assert.equal(lista.includes('/home/demo/.local/bin/orca'), false)
    assert.equal(lista.includes('/usr/bin/orca'), false)
  }
  // The setting comes first, whatever it says, with the home folder spelled out.
  assert.equal(eseguibiliCli('~/bin/my-orca', '/home/demo', LINUX)[0], '/home/demo/bin/my-orca')
  // A worker where nothing answers tries every candidate and still never the bare name.
  const f = finte()
  const provati: string[] = []
  f.dip.posto = LINUX
  f.dip.lancia = async (eseguibile) => {
    provati.push(eseguibile)
    throw Object.assign(new Error('spawn ' + eseguibile + ' ENOENT'), { code: 'ENOENT' })
  }
  const { worker } = await monta(f)
  assert.equal((await worker.request('regia.aggiorna')).fonti.cli.ok, false)
  assert.ok(provati.includes('orca-ide') && !provati.includes('orca'), provati.join())
})

/**
 * `bot list` as a hung paired server makes it: the CLI is killed by the deadline (`stato.lenta`, which a test flips; it starts
 * hung). Every command that also asks the paired servers would hang the same way, so none is a way round: what the panel shows
 * meanwhile is the last full list.
 */
function conListaCheNonRisponde(opzioni: { killed?: boolean } = { killed: true }) {
  const f = finte()
  const demo = f.dip.lancia
  const log: { eseguibile: string; comando: string; scadenza?: number }[] = []
  const stato = { lenta: true }
  f.dip.lancia = async (eseguibile, argomenti, scadenzaMs) => {
    const comando = argomenti.filter((a) => a !== '--json').join(' ')
    log.push({ eseguibile, comando, scadenza: scadenzaMs })
    if (comando === 'bot list' && stato.lenta) throw Object.assign(new Error('Command failed'), opzioni.killed ? { killed: true, signal: 'SIGTERM' } : { code: 'ENOENT' })
    return demo(eseguibile, argomenti, scadenzaMs)
  }
  return { f, log, stato }
}
const botsLocali = () => (demoCli(NOW) as any)['bot list'].bots as any[]

test('a `bot list` that hangs does not take the panel down: the last full list shows, the notice says why, and it is asked again in the background a minute later', async () => {
  const { f, log, stato } = conListaCheNonRisponde()
  const mem = memoriaCli()
  let ora = NOW
  f.dip.adesso = () => ora
  // The first round: `bot list` answers, and its list is kept.
  stato.lenta = false
  const cero = await leggiCliAGiri(f.dip, '', mem, { tutto: true })
  assert.equal(cero.parziale, undefined)
  // Then it hangs. The next round asks it once, with its deadline, and is killed.
  stato.lenta = true
  ora += 4000
  const uno = await leggiCliAGiri(f.dip, '', mem, { quanti: 1, scadenzaBotMs: 3000 })
  assert.deepEqual(uno.bots.map((b: any) => b.id).sort(), botsLocali().map((b) => b.id).sort())
  assert.deepEqual(uno.parziale, { secondi: 3, da: NOW })
  assert.deepEqual(log.filter((l) => l.comando === 'bot list').map((l) => l.scadenza).slice(-1), [3000])
  // The bots' own items, work and chats still come: the rest of the round ran.
  assert.ok(log.some((l) => l.comando.startsWith('bot item list --bot ')))
  // The next rounds (every 4 s) do not pay the deadline again, and the notice stays.
  const antes = log.filter((l) => l.comando === 'bot list').length
  ora += 4000
  const due = await leggiCliAGiri(f.dip, '', mem, { quanti: 1, scadenzaBotMs: 3000 })
  assert.equal(log.filter((l) => l.comando === 'bot list').length, antes)
  assert.deepEqual(due.parziale, { secondi: 3, da: NOW })
  // A minute after it was killed the full list is asked for again IN THE BACKGROUND: the round does not wait for it.
  ora += RIPROVA_BOT_MS
  stato.lenta = false
  const tre = await leggiCliAGiri(f.dip, '', mem, { quanti: 1, scadenzaBotMs: 3000 })
  assert.equal(log.filter((l) => l.comando === 'bot list').length, antes + 1)
  assert.deepEqual(tre.parziale, { secondi: 3, da: NOW })
  // It answered: the next round has the full list and no notice, and does not ask a third time.
  await mem.sonda
  ora += 4000
  const quattro = await leggiCliAGiri(f.dip, '', mem, { quanti: 1 })
  assert.equal(quattro.parziale, undefined)
  assert.equal(mem.lista, null)
  assert.equal(log.filter((l) => l.comando === 'bot list').length, antes + 1)
  // A background try that is killed again keeps the old list and the notice, and waits another minute.
  const otra = conListaCheNonRisponde()
  const m2 = memoriaCli()
  let ora2 = NOW
  otra.f.dip.adesso = () => ora2
  otra.stato.lenta = false
  await leggiCliAGiri(otra.f.dip, '', m2, { tutto: true })
  otra.stato.lenta = true
  ora2 += 4000
  await leggiCliAGiri(otra.f.dip, '', m2, { tutto: true })
  ora2 += RIPROVA_BOT_MS
  await leggiCliAGiri(otra.f.dip, '', m2, { quanti: 1 })
  await m2.sonda
  assert.equal(m2.ultima?.nuova, false)
  assert.equal(m2.lista?.quando, ora2)
  assert.deepEqual((await leggiCliAGiri(otra.f.dip, '', m2, { quanti: 1 })).parziale, { secondi: 30, da: NOW })
})

test('the retry of a hung bot list never holds a round: the round returns while the retry is still pending', async () => {
  const { f, stato } = conListaCheNonRisponde()
  const mem = memoriaCli()
  let ora = NOW
  f.dip.adesso = () => ora
  stato.lenta = false
  await leggiCliAGiri(f.dip, '', mem, { tutto: true })
  stato.lenta = true
  ora += 4000
  await leggiCliAGiri(f.dip, '', mem, { tutto: true })
  const real = f.dip.lancia
  // From now on bot list hangs for good (never answers); the rest answers.
  f.dip.lancia = (e, a, s) => (a.includes('list') && a[0] === 'bot' && a.length <= 3 ? new Promise<string>(() => {}) : real(e, a, s))
  ora += RIPROVA_BOT_MS
  const ronda = await Promise.race([leggiCliAGiri(f.dip, '', mem, { quanti: 1 }), new Promise<string>((r) => setTimeout(() => r('held'), 1500))])
  assert.notEqual(ronda, 'held')
  assert.ok(mem.sonda, 'the retry is running in the background')
})

test('a `bot list` killed by its deadline is not tried again with the next executable', async () => {
  const { f, log, stato } = conListaCheNonRisponde()
  const mem = memoriaCli()
  stato.lenta = false
  await leggiCliAGiri(f.dip, '/custom/orca', mem, { tutto: true })
  stato.lenta = true
  log.length = 0
  await leggiCliAGiri(f.dip, '/custom/orca', mem, { tutto: true })
  // One executable answered the deadline: the others would only wait the same time again.
  assert.equal(new Set(log.filter((l) => l.comando === 'bot list').map((l) => l.eseguibile)).size, 1)
  assert.equal(log.find((l) => l.comando === 'bot list')?.eseguibile, '/custom/orca')
  // The rest of the round goes to that same executable.
  assert.equal(log.find((l) => l.comando === 'worktree ps --limit 300')?.eseguibile, '/custom/orca')
  // An executable that is not there (not a deadline) does let the next one try.
  const falta = conListaCheNonRisponde({ killed: false })
  await leggiCliAGiri(falta.f.dip, '/custom/orca', memoriaCli(), { tutto: true }).catch(() => {})
  assert.ok(new Set(falta.log.filter((l) => l.comando === 'bot list').map((l) => l.eseguibile)).size > 1)
})

test('worker: a hung `bot list` after a full one shows the last full list and an amber notice, not the red banner or "data stalled"', async () => {
  const { f, stato } = conListaCheNonRisponde()
  stato.lenta = false
  let ora = NOW - 120_000
  f.dip.adesso = () => ora
  const { worker } = await monta(f)
  assert.equal((await worker.request('regia.aggiorna')).fonti.cli.parziale, undefined)
  // Two minutes later `bot list` hangs: the list from two minutes ago stays, marked.
  stato.lenta = true
  ora = NOW
  const q = await worker.request('regia.aggiorna')
  assert.equal(q.fonti.cli.ok, true)
  assert.deepEqual(q.fonti.cli.parziale, { secondi: 30, da: NOW - 120_000 })
  assert.equal(q.bot.length, 6)
  const V = await import('../panel/viste.js')
  const html = V.fonti(q, NOW)
  assert.ok(html.includes('class="fonte avviso"'), html)
  assert.ok(html.includes('the last full list, read 2 min ago'), html)
  assert.ok(!html.includes('guasto') && !html.includes('not answering'), html)
  assert.ok(!voceBarra(q).text.includes('stalled'))
})

test('worker: a worker that starts while `bot list` hangs has no list to keep: the red banner, until the background ask is answered', async () => {
  const { f, stato } = conListaCheNonRisponde()
  const { worker } = await monta(f)
  const q = await worker.request('regia.aggiorna')
  assert.equal(q.fonti.cli.ok, false)
  assert.equal(q.fonti.cli.parziale, undefined)
  const V = await import('../panel/viste.js')
  assert.ok(V.fonti(q, NOW).includes('not answering'))
  stato.lenta = false
  assert.equal((await worker.request('regia.aggiorna')).fonti.cli.ok, true)
})

test('"data stalled" only when no source is alive: the plugin API alone keeps the status bar from saying it', () => {
  const sinCli = (workspaces: any[] | null) => componi({ adesso: NOW, cli: { parte: null, quando: null, errore: 'no CLI' }, motore: { parte: null, errore: null }, motoreSpento: true, api: { workspaces }, botInArrivo: [], casa: HOME, opzioni: NEUTRE })
  // Nothing alive: stalled, in red.
  const muerto = voceBarra(sinCli(null))
  assert.deepEqual([muerto.text, muerto.tone], [`${NOME} · data stalled`, 'danger'])
  // The CLI is down but Orca's own window answers: a warning that says what is stale, not "stalled".
  const vivo = voceBarra(sinCli([{ id: 'w1', path: HOME + '/code/x', displayName: 'x', status: 'working' }]))
  assert.equal(vivo.tone, 'warning')
  assert.ok(!vivo.text.includes('stalled'), vivo.text)
  assert.ok(vivo.tooltip.includes('Orca window'), vivo.tooltip)
  // A state file that was asked for and does not answer is a failure of its own: red, as before.
  const conFile = voceBarra(componi({ adesso: NOW, cli: { parte: null, quando: null, errore: 'no CLI' }, motore: { parte: null, errore: 'ENOENT' }, api: { workspaces: [{ id: 'w1', path: HOME + '/code/x', displayName: 'x', status: 'working' }] }, botInArrivo: [], casa: HOME, opzioni: NEUTRE }))
  assert.equal(conFile.tone, 'danger')
})

test('after a hung `bot list`, a CLI that is gone is said so within a minute: the kept list does not hide it for ever', async () => {
  const s: { stato: 'viva' | 'ferma' | 'sparita' } = { stato: 'viva' }
  const f = finte()
  const demo = f.dip.lancia
  f.dip.lancia = async (e, a, t) => {
    if (s.stato === 'sparita') throw Object.assign(new Error('spawn ' + e + ' ENOENT'), { code: 'ENOENT' })
    if (s.stato === 'ferma' && a[0] === 'bot' && a[1] === 'list') throw Object.assign(new Error('Command failed'), { killed: true, signal: 'SIGTERM' })
    return demo(e, a, t)
  }
  const mem = memoriaCli()
  let ora = NOW
  f.dip.adesso = () => ora
  const giro = async (dopo: number, tutto = false) => {
    ora += dopo
    try {
      const g = await leggiCliAGiri(f.dip, '', mem, { tutto, quanti: 1 })
      await mem.sonda
      return g.parziale ? 'vecchia' : 'buona'
    } catch {
      await mem.sonda
      return 'errore'
    }
  }
  assert.equal(await giro(0, true), 'buona')
  s.stato = 'ferma'
  assert.equal(await giro(4_000), 'vecchia')
  // Orca is closed. The background ask finds it a minute later, and the round after says it.
  s.stato = 'sparita'
  await giro(RIPROVA_BOT_MS)
  assert.equal(await giro(4_000), 'errore')
  assert.equal(await giro(RIPROVA_BOT_MS), 'errore')
  // It comes back: the next round reads it again.
  s.stato = 'viva'
  assert.equal(await giro(4_000), 'buona')
  // The same for a Refresh that finds the CLI gone: the rounds after it do not go back to the old list.
  s.stato = 'ferma'
  assert.equal(await giro(4_000), 'vecchia')
  s.stato = 'sparita'
  assert.equal(await giro(4_000, true), 'errore')
  assert.equal(await giro(4_000), 'errore')
})

test('a queue holder set by name: at the first round another bot\'s hung items do not leave the queue empty', async () => {
  const f = finte()
  const demo = f.dip.lancia
  let fermato = false
  f.dip.lancia = async (e, a, t) => {
    if (!fermato && a[0] === 'bot' && a[1] === 'item' && a.includes(BOTS.atlas.id)) {
      fermato = true
      throw Object.assign(new Error('Command failed'), { killed: true, signal: 'SIGTERM' })
    }
    return demo(e, a, t)
  }
  const { worker } = await monta(f, { queueBot: 'Pixel' })
  const q = await worker.request('regia.aggiorna')
  assert.ok(fermato)
  assert.deepEqual([q.coda.bot, q.coda.presente], ['Pixel', true])
  assert.ok(q.coda.voci.length > 0, 'the holder\'s items were read')
})

/**
 * The review of the paired-server part, change by change. `muertos(quien)`: the demo CLI, except that a command for which
 * `quien(command)` is true is killed by its deadline (what a paired server that hangs does to `bot list` and to the reads that
 * also ask the paired servers). `quien` may read state the test flips.
 */
function muertos(quien: (comando: string) => boolean) {
  const f = finte()
  const demo = f.dip.lancia
  const log: string[] = []
  f.dip.lancia = async (e, a, s) => {
    const c = a.filter((x) => x !== '--json').join(' ')
    log.push(c)
    if (quien(c)) throw Object.assign(new Error('Command failed'), { killed: true, signal: 'SIGTERM' })
    return demo(e, a, s)
  }
  return { f, log }
}
const cuantos = (log: string[], c: string): number => log.filter((x) => x === c).length
const ECHO = BOTS.echo.id
const PIXEL = BOTS.pixel.id

test('change 1: with no bot homes, one failed `bot list` is retried in the background, and the same worker recovers', async () => {
  const s = { lenta: true }
  const { f, log } = muertos((c) => s.lenta && c === 'bot list')
  f.dip.elenca = async () => {
    throw new Error('ENOENT')
  }
  const mem = memoriaCli()
  let ora = NOW
  f.dip.adesso = () => ora
  await assert.rejects(() => leggiCliAGiri(f.dip, '', mem, { tutto: true }))
  // A minute later the list answers. The round that finds the minute gone starts the retry, whatever it does itself.
  s.lenta = false
  ora += RIPROVA_BOT_MS
  await leggiCliAGiri(f.dip, '', mem, { quanti: 1 }).catch(() => {})
  await mem.sonda
  assert.equal(cuantos(log, 'bot list'), 2)
  // The next round has the list, with no notice: the panel is back without a restart.
  ora += 4000
  const g = await leggiCliAGiri(f.dip, '', mem, { quanti: 1 })
  assert.equal(g.bots.length, 6)
  assert.equal(g.parziale, undefined)
})

test('change 1: the round that takes the list the background ask brought uses the executable that answered it, not the first of the list', async () => {
  // Only `orca` on the PATH is there: the app's own path and the Windows path are not (ENOENT).
  const s = { lenta: true }
  const f = finte()
  const demo = f.dip.lancia
  const usados: string[] = []
  f.dip.posto = MAC
  f.dip.lancia = async (e, a, t) => {
    if (e !== 'orca') throw Object.assign(new Error('spawn ' + e + ' ENOENT'), { code: 'ENOENT' })
    usados.push(a.filter((x) => x !== '--json').join(' '))
    if (s.lenta && a[0] === 'bot' && a[1] === 'list') throw Object.assign(new Error('Command failed'), { killed: true, signal: 'SIGTERM' })
    return demo(e, a, t)
  }
  const mem = memoriaCli()
  let ora = NOW
  f.dip.adesso = () => ora
  await assert.rejects(() => leggiCliAGiri(f.dip, '', mem, { tutto: true }))
  s.lenta = false
  ora += RIPROVA_BOT_MS
  await leggiCliAGiri(f.dip, '', mem, { quanti: 1 }).catch(() => {})
  await mem.sonda
  usados.length = 0
  ora += 4000
  const g = await leggiCliAGiri(f.dip, '', mem, { quanti: 1 })
  assert.equal(g.parziale, undefined)
  assert.ok(g.perBot[BOTS.atlas.id].item?.items?.length > 0, 'the round read the queue with the executable that answers')
  assert.ok(usados.length > 3)
})

test('change 4: a refresh killed right after the background ask answered keeps the list marked, with no clean round in between', async () => {
  const { f, log, stato } = conListaCheNonRisponde()
  const mem = memoriaCli()
  let ora = NOW
  f.dip.adesso = () => ora
  stato.lenta = false
  await leggiCliAGiri(f.dip, '', mem, { tutto: true })
  stato.lenta = true
  ora += 4000
  await leggiCliAGiri(f.dip, '', mem, { tutto: true })
  ora += RIPROVA_BOT_MS
  stato.lenta = false
  await leggiCliAGiri(f.dip, '', mem, { quanti: 1 })
  await mem.sonda
  // The ask was answered, and the person presses Refresh while `bot list` hangs again.
  stato.lenta = true
  ora += 4000
  const antes = log.filter((l) => l.comando === 'bot list').length
  assert.ok((await leggiCliAGiri(f.dip, '', mem, { tutto: true })).parziale)
  assert.equal(log.filter((l) => l.comando === 'bot list').length, antes + 1)
  // The next round has the notice, and does not ask `bot list` in the foreground again.
  ora += 4000
  assert.ok((await leggiCliAGiri(f.dip, '', mem, { quanti: 1 })).parziale)
  assert.equal(log.filter((l) => l.comando === 'bot list').length, antes + 1)
})

test('change 1, kept list: a `bot list` that hangs after it answered shows the last full list, marked as old, paired bots included', async () => {
  const QUILL = 'a0000000-0000-4000-8000-000000000099'
  const s = { lenta: false }
  const { f } = muertos((c) => s.lenta && c === 'bot list')
  const demo = f.dip.lancia
  // A bot of a paired server: in `bot list`, in no home of this computer.
  f.dip.lancia = async (e, a, t) => {
    const r = await demo(e, a, t)
    return a[0] === 'bot' && a[1] === 'list' ? JSON.stringify({ ok: true, result: { bots: [...JSON.parse(r).result.bots, { id: QUILL, name: 'Quill', agent: 'claude', paused: false, specialty: '' }] } }) : r
  }
  const mem = memoriaCli()
  let ora = NOW
  f.dip.adesso = () => ora
  assert.equal((await leggiCliAGiri(f.dip, '', mem, { tutto: true })).bots.length, 7)
  s.lenta = true
  ora += 4000
  const g = await leggiCliAGiri(f.dip, '', mem, { tutto: true })
  assert.ok(g.bots.some((b: any) => b.id === QUILL), 'Quill is still in the list')
  assert.deepEqual(g.parziale, { secondi: 30, da: NOW })
})

test('change 3: a slow read of one bot is skipped for that bot only: the same read of the others goes on at the next round', async () => {
  const { f, log } = muertos((c) => c === `bot item list --bot ${ECHO}`)
  const mem = memoriaCli()
  let ora = NOW
  f.dip.adesso = () => ora
  const opz = { tuttiGliItem: false, prioritario: BOTS.atlas.id }
  await leggiCliAGiri(f.dip, '', mem, { ...opz, tutto: true })
  const eco = cuantos(log, `bot item list --bot ${ECHO}`)
  assert.equal(eco, 1)
  // The next round reads every bot's items: Echo's is skipped (slow, for a minute); nobody else's is.
  ora += 4000
  const g = await leggiCliAGiri(f.dip, '', mem, { ...opz, quanti: 99 })
  assert.equal(cuantos(log, `bot item list --bot ${ECHO}`), eco)
  for (const b of [BOTS.atlas, BOTS.sage]) assert.ok(g.perBot[b.id].item?.items?.length > 0, `${b.name}'s items`)
  // A minute after it was killed, Echo's items are asked again.
  ora += RIPROVA_BOT_MS
  await leggiCliAGiri(f.dip, '', mem, { ...opz, quanti: 99 })
  assert.equal(cuantos(log, `bot item list --bot ${ECHO}`), eco + 1)
})

test('change 3: the queue\'s own reads are never skipped: a bot whose items are slow is asked again at the next round', async () => {
  const { f, log } = muertos((c) => c === `bot item list --bot ${ECHO}`)
  const mem = memoriaCli()
  let ora = NOW
  f.dip.adesso = () => ora
  await leggiCliAGiri(f.dip, '', mem, { tutto: true, tuttiGliItem: true })
  const antes = cuantos(log, `bot item list --bot ${ECHO}`)
  ora += 4000
  const g = await leggiCliAGiri(f.dip, '', mem, { quanti: 1, tuttiGliItem: true })
  assert.equal(cuantos(log, `bot item list --bot ${ECHO}`), antes + 1)
  // And nobody else's queue is emptied by it.
  assert.ok(g.perBot[BOTS.sage.id].item?.items?.length > 0)
  assert.ok(g.perBot[BOTS.atlas.id].item?.items?.length > 0)
})

test('change 3: a read that hangs for every bot costs one deadline in a round, not one per bot', async () => {
  const { f, log } = muertos((c) => c.startsWith('bot work list --bot '))
  const mem = memoriaCli()
  let ora = NOW
  f.dip.adesso = () => ora
  const g = await leggiCliAGiri(f.dip, '', mem, { tutto: true })
  const lavori = () => log.filter((c) => c.startsWith('bot work list --bot '))
  assert.equal(lavori().length, 1)
  // Everything else was read for every bot.
  assert.equal(log.filter((c) => c.startsWith('bot chats --bot ')).length, g.bots.length)
  // The next round: the bot that was killed is skipped for its minute, and the next one is tried: one more deadline, not more.
  ora += 4000
  await leggiCliAGiri(f.dip, '', mem, { quanti: 99 })
  assert.equal(lavori().length, 2)
  assert.notEqual(lavori()[0], lavori()[1])
})

test('change 4: refresh asks `bot list` again every time, however recently it was killed, and the slow per-bot reads with it', async () => {
  const s = { lenta: false }
  const { f, log } = muertos((c) => (s.lenta && c === 'bot list') || c === `bot work list --bot ${PIXEL}`)
  const { worker } = await monta(f)
  const uno = await worker.request('regia.aggiorna')
  assert.equal(uno.fonti.cli.parziale, undefined)
  assert.equal(cuantos(log, `bot work list --bot ${PIXEL}`), 1)
  // The paired server hangs. Refresh, and refresh again at once: `bot list` and Pixel's slow read are asked each time.
  s.lenta = true
  await worker.request('regia.aggiorna')
  await worker.request('regia.aggiorna')
  assert.equal(cuantos(log, 'bot list'), 3)
  assert.equal(cuantos(log, `bot work list --bot ${PIXEL}`), 3)
  // The server is back: the very next refresh shows the full list and no notice.
  s.lenta = false
  const cuatro = await worker.request('regia.aggiorna')
  assert.equal(cuantos(log, 'bot list'), 4)
  assert.equal(cuatro.fonti.cli.ok, true)
  assert.equal(cuatro.fonti.cli.parziale, undefined)
  assert.equal(cuatro.bot.length, 6)
})

test('worker, nothing configured: a full picture, no state file looked for, read-only commands only', async () => {
  const f = finte()
  const { host, worker } = await monta(f)
  const q = await worker.request('regia.aggiorna')
  assert.equal(q.fonti.cli.ok, true)
  assert.deepEqual(q.bot.map((b: { nome: string }) => b.nome), ['Atlas', 'Echo', 'Pixel', 'Nova', 'Sage', 'Bolt'])
  assert.equal(q.coda.diTutti, true)
  assert.equal(q.fermo, false)
  // The optional state file is off: not an error, and nothing outside the bot homes is read or watched.
  assert.deepEqual([q.fonti.motore.spento, q.fonti.motore.ok, q.fonti.motore.errore], [true, false, null])
  assert.ok(f.letti.every((p) => /\/\.orca\/bots\/[a-z]+\/bot\.json$/.test(p)), f.letti.join())
  assert.ok(f.guardati.every((c) => c.startsWith(HOME + '/.orca/bots')), f.guardati.join())
  // Only the fixed list of read commands, each with --json, a bot only by its id and a dispatch only by its id.
  const ammessi = Object.values(COMANDI).map((c) => c.filter((a) => a !== '{bot}').join(' '))
  for (const argomenti of f.lanci) {
    assert.equal(argomenti.at(-1), '--json')
    const senzaBot = argomenti.map((a, n) => (argomenti[n - 1] === '--dispatch' && /^ctx_demo_[a-z0-9]+$/.test(a) ? '{consegna}' : a)).filter((a) => a !== '--json' && !/^[0-9a-f-]{36}$/.test(a)).join(' ')
    assert.ok(ammessi.includes(senzaBot), argomenti.join(' '))
  }
  // Only these host methods: nothing that writes to a terminal, starts an agent or reads automations.
  const ammesse = new Set(['workspace.readContext', 'workspace.list', 'statusBar.update', 'notifications.show', 'storage.get', 'storage.set', 'settings.get'])
  assert.deepEqual(host.calls.map((c: { method: string }) => c.method).filter((m: string) => !ammesse.has(m)), [])
  assert.equal((host.callsOf('statusBar.update').at(-1) as { id: string }).id, 'status')
  assert.deepEqual(worker.refusals, [])
})

test('worker, with settings: the chosen bot holds the queue, animations off reaches the panel', async () => {
  const f = finte()
  const { worker } = await monta(f, { queueBot: '👑 atlas', animations: 'off', expectedBots: 'Quill, Atlas', laneOrder: 'Orbit API' })
  const q = await worker.request('regia.aggiorna')
  assert.deepEqual([q.coda.diTutti, q.coda.bot, q.coda.presente], [false, 'Atlas', true])
  assert.equal(q.coda.progetti[0], 'Orbit API')
  assert.equal(q.fermo, true)
  // A bot that exists is not "not there yet".
  assert.deepEqual(q.botInArrivo, ['Quill'])
})

test('worker: with no panel open the CLI is read once a minute and events add no reads; a panel that opens gets a read at once', async () => {
  const f = finte()
  let ora = NOW
  f.dip.adesso = () => ora
  const { worker } = await monta(f)
  const aTempo = async () => {
    f.timer.at(-1)!.fn()
    await new Promise((r) => setTimeout(r, 40))
  }
  // The first round, with nobody looking: everything is read, then the worker rests for a minute.
  await aTempo()
  const intero = f.lanci.length
  assert.ok(intero > 0)
  assert.equal(f.timer.at(-1)!.ms, GIRO_A_RIPOSO_MS)
  // An agent changes status while resting: nothing is launched, nothing is booked sooner.
  ora += 5000
  await worker.emit('agent.status.changed', { workspaceId: null, paneKey: 'p1', state: 'waiting', receivedAt: ora })
  await new Promise((r) => setTimeout(r, 40))
  assert.equal(f.lanci.length, intero)
  assert.equal(f.timer.at(-1)!.ms, GIRO_A_RIPOSO_MS)
  // A minute after the last read the timed round reads the CLI, and the next one is a minute away again.
  ora += GIRO_A_RIPOSO_MS - 5000
  await aTempo()
  const riposo = f.lanci.length - intero
  assert.ok(riposo > 0 && riposo < intero, String(riposo))
  assert.equal(f.timer.at(-1)!.ms, GIRO_A_RIPOSO_MS)
  // The panel opens: it gets the picture it asked for, a normal round follows at once, then a round every 4 seconds.
  ora += 10_000
  assert.ok(await worker.request('regia.quadro'))
  assert.ok(f.timer.at(-1)!.ms < GIRO_CLI_MS)
  const prima = f.lanci.length
  await aTempo()
  assert.ok(f.lanci.length - prima > 0 && f.lanci.length - prima < intero, String(f.lanci.length - prima))
  assert.equal(f.timer.at(-1)!.ms, GIRO_CLI_MS)
})

test('worker: the pause runs from the end of a slow round, and an Orca event adds no round of its own', async () => {
  const f = finte()
  let ora = NOW
  f.dip.adesso = () => ora
  const lancia = f.dip.lancia
  // Every command of the round takes a second: a round takes far longer than the four-second pause. The effort of the
  // orchestration workers (`worker-show`) is asked in the background, alongside: it does not hold the round, and its
  // seconds are not added to the clock here, or they would count twice.
  f.dip.lancia = async (eseguibile, argomenti, scadenza) => {
    if (argomenti[1] !== 'worker-show') ora += 1000
    return lancia(eseguibile, argomenti, scadenza)
  }
  // The settings can be held back: the moment when a round has started and has not read anything yet.
  let trattieni: Promise<void> | undefined
  const host = mockHost({ results: { 'workspace.list': { workspaces: [], truncated: false }, 'statusBar.update': { ok: true }, 'notifications.show': { delivered: true } } })
  const lento = (orca: any) => avvia({ ...orca, settings: { ...orca.settings, get: async (chiave: string) => (await trattieni, orca.settings.get(chiave)) } }, f.dip)
  const worker = await mountWorker({ default: lento, deactivate }, { host, events: ['agent.status.changed', 'workspace.changed', 'workspace.created', 'workspace.removed'], commands: COMANDI_MANIFEST })
  attivo = worker
  const evento = () => worker.emit('agent.status.changed', { workspaceId: null, paneKey: 'p1', state: 'working', receivedAt: ora })
  // A panel is open. The first round took many seconds, and the next one is still a whole pause away.
  await worker.request('regia.quadro')
  assert.ok(ora - NOW > GIRO_CLI_MS, String(ora - NOW))
  assert.equal(f.timer.at(-1)!.ms, GIRO_CLI_MS)
  // The panel reads the new picture, as it does after every round. Right after the round an event books nothing.
  await worker.request('regia.quadro')
  const prenotati = f.timer.length
  await evento()
  assert.equal(f.timer.length, prenotati)
  // The timed round starts, and an event arrives before it has read anything: no round right behind it.
  ora += GIRO_CLI_MS
  let sblocca = () => {}
  trattieni = new Promise((r) => (sblocca = r))
  f.timer.at(-1)!.fn()
  await evento()
  sblocca()
  await new Promise((r) => setTimeout(r, 40))
  assert.equal(f.timer.length, prenotati + 1)
  assert.equal(f.timer.at(-1)!.ms, GIRO_CLI_MS)
})

test('worker, with a state file: only that file is read, and only its folder is watched', async () => {
  const stato = HOME + '/notes/state.json'
  const f = finte({ [stato]: JSON.stringify({ aggiornato: new Date(NOW - 2000).toISOString(), progetti: [], incroci: [], conteggi: {} }) })
  const { worker } = await monta(f, { stateFile: '~/notes/state.json' })
  const q = await worker.request('regia.aggiorna')
  assert.deepEqual([q.fonti.motore.spento, q.fonti.motore.ok], [false, true])
  assert.ok(f.letti.includes(stato))
  assert.ok(f.guardati.includes(HOME + '/notes'))
  assert.ok(f.letti.every((p) => p === stato || /\/\.orca\/bots\/[a-z]+\/bot\.json$/.test(p)), f.letti.join())
})

test('Windows mascot paths include Orca resources and macOS retains its app path', () => {
  const windows = mascotteOrca('win32', {
    LOCALAPPDATA: 'C:\\Users\\demo\\AppData\\Local',
    ProgramFiles: 'C:\\Program Files',
    'ProgramFiles(x86)': 'C:\\Program Files (x86)'
  }, '', '')
  assert.deepEqual(windows, [
    'C:\\Users\\demo\\AppData\\Local\\Programs\\orca\\resources\\app.asar.unpacked\\out\\renderer\\assets',
    'C:\\Program Files\\orca\\resources\\app.asar.unpacked\\out\\renderer\\assets',
    'C:\\Program Files (x86)\\orca\\resources\\app.asar.unpacked\\out\\renderer\\assets'
  ])
  assert.deepEqual(mascotteOrca('win32', { LOCALAPPDATA: 'D:\\Local' }, '', ''), [
    'D:\\Local\\Programs\\orca\\resources\\app.asar.unpacked\\out\\renderer\\assets'
  ])
  assert.deepEqual(mascotteOrca('win32', {}, '', ''), [])
  assert.deepEqual(mascotteOrca('darwin', {}), ['/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/renderer/assets'])
})

test('on Windows the mascots are read from the Orca that runs the plugin first, wherever it is installed', () => {
  // Orca gives a worker no `ProgramFiles`: an install there is found only through the app that runs it.
  const app = 'D:\\Apps\\Orca'
  const assets = `${app}\\resources\\app.asar.unpacked\\out\\renderer\\assets`
  assert.deepEqual(mascotteOrca('win32', {}, `${app}\\resources`, `${app}\\Orca.exe`), [assets])
  assert.deepEqual(mascotteOrca('win32', {}, '', `${app}\\Orca.exe`), [assets])
  const prima = mascotteOrca('win32', { LOCALAPPDATA: 'D:\\Local' }, `${app}\\resources`, '')
  assert.deepEqual(prima, [assets, 'D:\\Local\\Programs\\orca\\resources\\app.asar.unpacked\\out\\renderer\\assets'])
})

test('a bot\'s mascot is read from the Orca app on this machine, and only a plain, safe SVG is accepted', async () => {
  const cartella = '/Applications/Fake.app/assets'
  const svg = (dentro: string) => new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8">${dentro}</svg>`)
  const con = (nomi: Record<string, Uint8Array>, collegamento = false, assets = cartella): Dipendenze => ({
    ...finte().dip,
    elenca: async (c) => (c === assets ? Object.keys(nomi) : []),
    stato: async (p) => {
      const b = nomi[p.slice(assets.length + 1)]
      if (!b) throw new Error('ENOENT')
      return { file: !collegamento, byte: b.length, modificato: 5 }
    },
    leggiByte: async (p) => nomi[p.slice(assets.length + 1)]
  })
  const buono = svg('<path d="M0 0h8v8z"/>')
  const windowsAssets = mascotteOrca('win32', { LOCALAPPDATA: 'C:\\Users\\demo\\AppData\\Local' })[0]
  const windowsMascot = await leggiMascotta(con({ 'N1-AbCdEf12.svg': buono }, false, windowsAssets), 'N1', null, [windowsAssets])
  assert.equal(windowsMascot?.url.startsWith('data:image/svg+xml;base64,'), true)
  const letta = await leggiMascotta(con({ 'N1-AbCdEf12.svg': buono, 'N1-cut-AbCdEf12.webp': buono }), 'N1', null, [cartella])
  assert.equal(letta?.url.startsWith('data:image/svg+xml;base64,'), true)
  assert.equal(letta?.impronta, `mascot:N1-AbCdEf12.svg:${buono.length}:5`)
  // The same file is not read twice.
  assert.equal(await leggiMascotta(con({ 'N1-AbCdEf12.svg': buono }), 'N1', letta, [cartella]), letta)
  // Not there, another id, an id that is not an id, a link, a script, an outside resource: no picture.
  assert.equal(await leggiMascotta(con({ 'B1-AbCdEf12.svg': buono }), 'N1', null, [cartella]), null)
  assert.equal(await leggiMascotta(con({ 'N1-AbCdEf12.svg': buono }), '../N1', null, [cartella]), null)
  assert.equal(await leggiMascotta(con({ 'N1-AbCdEf12.svg': buono }, true), 'N1', null, [cartella]), null)
  for (const cattivo of ['<script>1</script>', '<image href="' + 'https:' + '//example.org/x.png"/>', '<rect onload="x()"/>', '<foreignObject/>']) {
    assert.equal(await leggiMascotta(con({ 'N1-AbCdEf12.svg': svg(cattivo) }), 'N1', null, [cartella]), null, cattivo)
  }
  assert.equal(await leggiMascotta(con({}), 'N1', null, ['/no/such/folder']), null)
})

// ---------- client and server: this machine shows, a paired Orca server holds the bots ----------

/** A stand-in CLI for a laptop paired with the server `hub`: the bots live there, one workspace lives here. */
function conServer(opzioni: { muto?: boolean } = {}): Finte & { eseguibili: string[]; stato: { muto: boolean } } {
  const f = finte()
  const cli = demoCli(NOW) as Record<string, any>
  const eseguibili: string[] = []
  const stato = { muto: Boolean(opzioni.muto) }
  const rifiuto = (messaggio: string, code = 'invalid_argument') => JSON.stringify({ ok: false, error: { code, message: messaggio } })
  f.dip.posto = { sistema: 'linux', ambiente: {}, risorse: '/opt/orca-app/resources' }
  f.dip.lancia = async (eseguibile, argomenti) => {
    eseguibili.push(eseguibile)
    f.lanci.push(argomenti)
    const i = argomenti.indexOf('--environment')
    const server = i >= 0 ? argomenti[i + 1] : ''
    const chiave = argomenti.filter((a, n) => a !== '--json' && (i < 0 || (n !== i && n !== i + 1))).join(' ')
    if (server) {
      if (server !== 'hub') return rifiuto('Unknown Orca server in --environment ' + server)
      if (stato.muto) throw Object.assign(new Error('Command failed: timed out'), { killed: true, signal: 'SIGTERM' })
      if (chiave === 'orchestration worker-list') return JSON.stringify({ ok: true, result: { workers: [] } })
      return chiave in cli ? JSON.stringify({ ok: true, result: cli[chiave] }) : rifiuto('unknown command')
    }
    // This machine's Orca: it lists the server's bots, and says which server it left out of `worktree ps`.
    if (chiave === 'bot list') return JSON.stringify({ ok: true, result: { bots: cli[chiave].bots.map((b: any) => ({ ...b, server: { name: 'hub', on: 'hub' } })), unreachable: [] } })
    if (chiave === 'worktree ps --limit 300')
      return JSON.stringify({ ok: true, result: { worktrees: [{ workspaceKind: 'git', repo: 'Scratch', displayName: 'main', path: HOME + '/scratch', branch: 'refs/heads/main', status: 'inactive', agents: [] }], hostScope: { hostIds: ['local'], omittedHostSelectors: [{ hostId: 'runtime:hub-id', selector: '--environment hub' }] } } })
    if (chiave === 'automations list') return JSON.stringify({ ok: true, result: { automations: [] } })
    if (chiave === 'orchestration inbox --limit 40 --full') return JSON.stringify({ ok: true, result: { messages: [] } })
    if (chiave === 'orchestration worker-list') return JSON.stringify({ ok: true, result: { workers: [] } })
    return rifiuto('No bot named ' + argomenti[argomenti.indexOf('--bot') + 1])
  }
  return { ...f, eseguibili, stato }
}
const alServer = (f: Finte): string[][] => f.lanci.filter((a) => a.includes('--environment'))
const senzaJson = (a: string[]): string => a.filter((x) => x !== '--json').join(' ')
/** The pick of the «Paired servers» menu, as the plugin keeps it in its own storage. */
const letti = (via: string) => ({ 'server.scelto': { via, nome: via === '*' ? '' : via } })

test('paired servers are off until picked in the panel: nothing is asked of a server, and the menu knows which there are', async () => {
  const f = conServer()
  const { host, worker } = await monta(f)
  const q = await worker.request('regia.aggiorna')
  assert.deepEqual(alServer(f), [])
  assert.equal(q.serverScelto, undefined)
  assert.deepEqual(q.fonti.cli.server, [{ via: 'hub', nome: 'hub', letto: false, ok: false }])
  // The bots of the server are listed, and nothing is asked about them: not on this computer either.
  assert.equal(q.bot.length, 6)
  assert.ok(q.bot.every((b: any) => b.server.via === 'hub' && b.item.length === 0))
  assert.deepEqual([...new Set(f.lanci.map(senzaJson))].sort(), ['automations list', 'bot list', 'orchestration inbox --limit 40 --full', 'orchestration worker-list', 'repo list', 'worktree ps --limit 300'])
  // A server that is not read is not a server that is silent.
  const V = await import('../panel/viste.js')
  assert.ok(!V.fonti(q, NOW).includes('not answering'))
  const menu = V.panoramica(q, NOW, {})
  assert.ok(menu.includes('data-server-scelto') && menu.includes('<option value="" selected>Paired servers: off</option>') && menu.includes('<option value="hub">Paired servers: hub</option>'), menu.slice(-600))
  assert.ok(menu.includes('Off: only this computer is read'))
  // No setting of the manifest turns it on.
  assert.equal(Object.keys(host.data().storage).includes('server.scelto'), false)
})

test('on Orca without paired servers there is no menu and nothing new in the picture', async () => {
  const f = finte()
  const { worker } = await monta(f)
  const q = await worker.request('regia.aggiorna')
  assert.equal('server' in q.fonti.cli, false)
  assert.equal('serverScelto' in q, false)
  const V = await import('../panel/viste.js')
  assert.ok(!V.panoramica(q, NOW, {}).includes('data-server-scelto'))
})

test('worker, a paired server picked in the menu: its bots, workspaces, messages and automations are read from it and joined with this machine', async () => {
  const f = conServer()
  const { host, worker } = await monta(f)
  await worker.request('regia.aggiorna')
  // Only a server Orca names can be picked; anything else is refused and nothing changes.
  for (const chiesta of [{ server: 'lab' }, { server: '--pairing-code' }, { server: 7 }, {}]) assert.ok((await worker.request('regia.server', chiesta)).errore, JSON.stringify(chiesta))
  assert.equal('server.scelto' in host.data().storage, false)
  assert.deepEqual(await worker.request('regia.server', { server: 'hub' }), { serverScelto: { via: 'hub', nome: 'hub' } })
  assert.deepEqual(host.data().storage['server.scelto'], { via: 'hub', nome: 'hub' })
  const q = await worker.request('regia.aggiorna')
  assert.equal(q.fonti.cli.ok, true)
  assert.deepEqual(q.fonti.cli.server, [{ via: 'hub', nome: 'hub', letto: true, ok: true }])
  assert.deepEqual(q.serverScelto, { via: 'hub', nome: 'hub' })
  // The bots come whole: items, chats and the agents they started, all asked of the server by bot id.
  const solo = await (async () => {
    const g = finte()
    const m = await monta(g)
    const r = await m.worker.request('regia.aggiorna')
    await m.worker.deactivate()
    return r
  })()
  attivo = worker
  assert.deepEqual(q.bot.map((b: any) => [b.nome, b.item.length, b.worker.length]), solo.bot.map((b: any) => [b.nome, b.item.length, b.worker.length]))
  assert.equal(q.coda.voci.length, solo.coda.voci.length)
  assert.ok(q.coda.voci.every((v: any) => v.server.via === 'hub'))
  assert.equal(q.messaggi.length, solo.messaggi.length)
  assert.equal(q.automazioni.length, solo.automazioni.length)
  // The workspaces of both places, each one knowing where it lives.
  assert.equal(q.schede.length, solo.schede.length + 1)
  assert.deepEqual(q.schede.filter((s: any) => !s.server).map((s: any) => s.progetto), ['Scratch'])
  assert.ok(q.schede.filter((s: any) => s.server).every((s: any) => s.server === 'hub'))
  assert.ok(alServer(f).length > 0 && alServer(f).every((a) => a[a.indexOf('--environment') + 1] === 'hub' && a.at(-1) === '--json'))
  // Nothing about a bot of the server was asked of this computer.
  assert.deepEqual(f.lanci.filter((a) => !a.includes('--environment') && a.includes('--bot')), [])
  // Still only the fixed list of read commands, with the server's name as the only addition.
  const ammessi = Object.values(COMANDI).map((c) => c.filter((a) => a !== '{bot}').join(' '))
  for (const a of f.lanci) assert.ok(ammessi.includes(a.map((x, n) => (a[n - 1] === '--dispatch' ? '{consegna}' : x)).filter((x, n) => x !== '--json' && x !== '--environment' && a[n - 1] !== '--environment' && !/^[0-9a-f-]{36}$/.test(x)).join(' ')), a.join(' '))
  assert.deepEqual(f.invii, [])
  // On Linux the CLI is the first of the list of this system: nothing called plain `orca` was run.
  assert.deepEqual([...new Set(f.eseguibili)], [eseguibiliCli('', HOME, f.dip.posto)[0]])
  // Turned off again: this computer only, and what the server had leaves the picture.
  assert.deepEqual(await worker.request('regia.server', { server: '' }), { serverScelto: null })
  const prima = alServer(f).length
  const spento = await worker.request('regia.aggiorna')
  assert.equal(alServer(f).length, prima)
  assert.deepEqual([spento.serverScelto, spento.schede.length, spento.coda.voci.length], [undefined, 1, 0])
})

test('every paired server: the pick is kept, and a server paired later is read too', async () => {
  const f = conServer()
  const { worker } = await monta(f, {}, letti('*'))
  const q = await worker.request('regia.aggiorna')
  assert.deepEqual(q.fonti.cli.server, [{ via: 'hub', nome: 'hub', letto: true, ok: true }])
  assert.deepEqual(q.serverScelto, { via: '*', nome: '' })
  const V = await import('../panel/viste.js')
  assert.ok(V.panoramica(q, NOW, {}).includes('<option value="*" selected>Paired servers: every one</option>'))
})

test('a silent paired server is said, this computer still shows, and it is not asked again for a minute', async () => {
  const f = conServer()
  let ora = NOW
  f.dip.adesso = () => ora
  const mem = memoriaCli()
  const giro = (opzioni: Record<string, unknown> = {}) => leggiCliAGiri(f.dip, '', mem, { tuttiGliItem: true, quanti: 99, server: 'hub', ...opzioni })
  const prima = await giro({ tutto: true })
  assert.deepEqual(prima.server!.map((s) => [s.via, s.ok, s.intero]), [['hub', true, true]])
  const quanti = alServer(f).length
  // It stops answering: one group of commands finds it silent, the rest of the round does not try.
  f.stato.muto = true
  ora += 4000
  const muta = await giro()
  const persi = alServer(f).length - quanti
  assert.ok(persi >= 1 && persi <= 6, String(persi))
  assert.deepEqual(muta.server!.map((s) => [s.ok, s.intero]), [[false, false]])
  // What it had stays as it was last read, and this computer's own workspace is there.
  assert.equal(muta.schede.length, prima.schede.length)
  assert.deepEqual(muta.perBot, prima.perBot)
  // For a minute nothing at all is asked of it.
  for (const dopo of [4000, 20_000, 30_000]) {
    ora += dopo
    const g = await giro()
    assert.deepEqual(g.server!.map((s) => s.ok), [false])
  }
  assert.equal(alServer(f).length, quanti + persi)
  // A minute after it did not answer it is asked again; still silent, another minute.
  ora += RIPROVA_SERVER_MS
  await giro()
  const poi = alServer(f).length
  assert.ok(poi > quanti + persi)
  ora += 4000
  await giro()
  assert.equal(alServer(f).length, poi)
  // Refresh asks it anyway; it is back, and it is read at every round again.
  f.stato.muto = false
  ora += 4000
  const tornata = await giro({ tutto: true })
  assert.deepEqual(tornata.server!.map((s) => [s.ok, s.intero]), [[true, true]])
  ora += 4000
  await giro()
  assert.ok(alServer(f).length > poi + 5)
})

test('worker, a paired server that does not answer is named in the header', async () => {
  const f = conServer({ muto: true })
  const { worker } = await monta(f, {}, letti('hub'))
  const q = await worker.request('regia.aggiorna')
  assert.equal(q.fonti.cli.ok, true)
  assert.deepEqual(q.fonti.cli.server, [{ via: 'hub', nome: 'hub', letto: true, ok: false }])
  assert.deepEqual(q.schede.map((s: any) => s.progetto), ['Scratch'])
  assert.ok(alServer(f).length <= 6, String(alServer(f).length))
  const V = await import('../panel/viste.js')
  assert.ok(V.fonti(q, NOW).includes('Server hub is not answering'))
})

const QUILL = 'a0000000-0000-4000-8000-000000000099'
/**
 * This computer's demo bots, and one bot of the paired server `hub`, Quill, whose item asks a question. `nomi` changes
 * its name or the way Orca names its server; `stato.muto` makes the server stop answering.
 */
function dueComputer(nomi: { bot?: string; server?: { name: string; on: string } } = {}) {
  const f = finte()
  const demo = f.dip.lancia
  const cli = demoCli(NOW) as Record<string, any>
  const server = nomi.server ?? { name: 'hub', on: 'hub' }
  const nome = nomi.bot ?? 'Quill'
  const sage = (cli[`bot item list --bot ${BOTS.sage.id}`].items as any[])[0]
  const suo = { ...sage, uid: 'demo-q1', number: 61, title: 'Pick the cache size' }
  // `senzaBot`: il server non ha bot. `aspetta`: la sua chat aspetta una risposta. `muto`: i comandi al server restano appesi. `assente`: come Orca 1.4.281 con un server che non risponde in
  // tempo, `bot list` risponde senza i suoi bot e lo nomina in `unreachable`. `evento`: la domanda di Quill è un'altra.
  const stato = { muto: false, assente: false, chiusa: false, evento: '', senzaBot: false, aspetta: false }
  const casa = '/home/demo-server/.orca/bots/' + nome.toLowerCase()
  const scheda = { workspaceKind: 'folder', repo: 'Bots', displayName: nome, bot: nome, path: casa, status: 'working', agents: [{ agentType: 'claude', state: 'working', address: 'term_on_server' }] }
  f.dip.lancia = async (eseguibile, argomenti) => {
    const i = argomenti.indexOf('--environment')
    const dove = i >= 0 ? argomenti[i + 1] : ''
    const c = argomenti.filter((a, n) => a !== '--json' && (i < 0 || (n !== i && n !== i + 1))).join(' ')
    if (!dove) {
      if (c === 'bot list') {
        const suoi = stato.assente || stato.senzaBot ? [] : [{ id: QUILL, name: nome, agent: 'claude', paused: false, specialty: '', server }]
        return JSON.stringify({ ok: true, result: { bots: [...cli[c].bots, ...suoi], unreachable: stato.assente ? [{ name: server.name }] : [] } })
      }
      if (c === 'worktree ps --limit 300') {
        f.lanci.push(argomenti)
        return JSON.stringify({ ok: true, result: { ...cli[c], hostScope: { hostIds: ['local'], omittedHostSelectors: [{ hostId: 'runtime:hub-id', selector: '--environment ' + server.on }] } } })
      }
      return demo(eseguibile, argomenti)
    }
    f.lanci.push(argomenti)
    if (dove !== server.on) throw new Error('Unknown Orca server ' + dove)
    if (stato.muto) throw Object.assign(new Error('Command failed'), { killed: true, signal: 'SIGTERM' })
    const result =
      c === `bot item list --bot ${QUILL}` ? { items: stato.chiusa ? [] : [stato.evento ? { ...suo, question: { ...suo.question, eventId: stato.evento } } : suo] }
      : c === `bot work list --bot ${QUILL}` ? { workspaces: [] }
      : c === `bot chats --bot ${QUILL}` ? { chats: [] }
      : c === 'worktree ps --limit 300' ? { worktrees: [stato.aspetta ? { ...scheda, agents: [{ ...scheda.agents[0], state: 'waiting' }] } : scheda] }
      : c === 'automations list' ? { automations: [] }
      : c === 'orchestration inbox --limit 40 --full' ? { messages: [] }
      : c === 'orchestration worker-list' ? { workers: [] }
      : null
    if (!result) return JSON.stringify({ ok: false, error: { code: 'invalid_argument', message: 'No such thing on the server' } })
    return JSON.stringify({ ok: true, result })
  }
  return { ...f, stato, casa }
}
/** The item of Quill, on the server, as the queue keys it. */
const ITEM_QUILL = `${QUILL}:demo-q1`

/** A round by time, as the panel gets them, not the Refresh button: the last timer booked fires. */
async function giroATempo(f: Finte, worker: { request: (r: any) => Promise<any> }): Promise<any> {
  f.timer.at(-1)!.fn()
  await new Promise((r) => setTimeout(r, 40))
  return worker.request('regia.quadro')
}

test('a server that stops answering keeps its bots and their queue on screen, marked, and is read again as soon as Orca finds it', async () => {
  const f = dueComputer()
  let ora = NOW
  f.dip.adesso = () => ora
  const { host, worker } = await monta(f, {}, { ...letti('hub'), 'sollecito.minuti': 0 })
  const V = await import('../panel/viste.js')
  const suo = (q: any) => q.bot.find((b: any) => b.id === QUILL)
  const voce = (q: any) => q.coda.voci.some((v: any) => v.uid === ITEM_QUILL)
  const viste = (q: any): string => V.coda(q, ora, {}) + V.ufficio(q, ora, {})
  const sano = await worker.request('regia.aggiorna')
  assert.deepEqual([sano.bot.length, suo(sano).item.length, voce(sano)], [7, 1, true])
  assert.ok(!viste(sano).includes('not updated'))
  for (const volta of [1, 2]) {
    // Orca leaves the server's bots out of `bot list`, and its commands hang.
    f.stato.muto = f.stato.assente = true
    for (const dopo of [5000, 5000]) {
      ora += dopo
      const q = await giroATempo(f, worker)
      assert.deepEqual([q.bot.length, suo(q)?.item.length, voce(q)], [7, 1, true], `silent, ${volta}`)
      assert.equal(suo(q).sessione.percorso, f.casa)
      // It answered before: what it holds is marked at once, and the header names it only if it stays silent for a minute.
      const zittoDa = q.fonti.cli.server[0].zittoDa
      assert.deepEqual(q.fonti.cli.server, [{ via: 'hub', nome: 'hub', letto: true, ok: false, zittoDa }])
      assert.ok(typeof zittoDa === 'number' && zittoDa <= ora && ora - zittoDa <= 10_000, String(zittoDa))
      assert.ok(!V.fonti(q, ora).includes('Server hub is not answering'))
      assert.ok(V.fonti(q, zittoDa + 61_000).includes('Server hub is not answering'))
      assert.ok(V.coda(q, ora, {}).includes('not updated'))
    }
    // Back within the minute: asked at once, read, and no longer marked.
    f.stato.muto = f.stato.assente = false
    const prima = alServer(f).length
    ora += 5000
    const tornato = await giroATempo(f, worker)
    assert.ok(alServer(f).length > prima, `asked again at once, ${volta}`)
    assert.deepEqual([suo(tornato).item.length, voce(tornato), tornato.fonti.cli.server[0].ok], [1, true, true])
    assert.ok(!viste(tornato).includes('not updated'))
  }
  // The question was there all along: nothing new to say.
  assert.equal(host.callsOf('notifications.show').length, 0)
  // A server that Orca still lists but whose commands hang is left alone for its minute, as before.
  f.stato.muto = true
  ora += 5000
  await giroATempo(f, worker)
  const persi = alServer(f).length
  ora += 5000
  assert.ok(viste(await giroATempo(f, worker)).includes('not updated'))
  assert.equal(alServer(f).length, persi)
})

test('a new question never notifies: Orca does it already. The long wait still does, once', async () => {
  const f = dueComputer()
  let ora = NOW
  f.dip.adesso = () => ora
  f.stato.senzaBot = true
  const a = await monta(f, {}, { ...letti('hub'), 'sollecito.minuti': 30 })
  const avvisi = () => a.host.callsOf('notifications.show').map((x: any) => JSON.stringify(x))
  const giro = async (dopo = 5000) => {
    ora += dopo
    return a.worker.request('regia.aggiorna')
  }
  const prima = (await giro()).attese.length
  // A chat starts to wait, and then a question of an item, and again after an answer.
  f.stato.aspetta = true
  assert.ok((await giro()).attese.length > prima)
  f.stato.evento = 'ev-new'
  await giro()
  f.stato.aspetta = false
  await giro()
  f.stato.aspetta = true
  await giro()
  assert.deepEqual(avvisi().filter((x) => /something new|new things/.test(x)), [])
  assert.equal('avvisate' in (a.host.data().storage as object), false)
  const finora = avvisi().length
  for (const dopo of [31 * MIN, 5000, 5000]) await giro(dopo)
  const dette = avvisi().slice(finora)
  assert.equal(dette.length, 1, dette.join('\n'))
  assert.match(dette[0], /30 minutes/)
})

test('a click on something of a server opens it on that server, or opens nothing', async () => {
  const f = dueComputer()
  // The same path on this computer and on the server, and the server's own tab.
  const workspaces = [{ id: 'qui', kind: 'folder', name: 'x', path: f.casa, branch: null, hostId: 'local' }, { id: 'sul-server', kind: 'folder', name: 'x', path: f.casa, branch: null, hostId: 'runtime:hub-id' }]
  const monta2 = async (elenco: unknown[], storage: Record<string, unknown>) => {
    const host = mockHost({ results: { 'workspace.list': { workspaces: elenco, truncated: false }, 'terminal.focus': { focused: false }, 'workspace.open': { opened: true }, 'commands.run': { ran: true }, 'notifications.show': { delivered: true }, 'statusBar.update': { ok: true } }, settings: {}, storage })
    const worker = await mountWorker({ default: (orca: any) => avvia(orca, f.dip), deactivate }, { host, events: ['agent.status.changed', 'workspace.changed', 'workspace.created', 'workspace.removed'], commands: COMANDI_MANIFEST })
    attivo = worker
    return { host, worker: checked(worker) }
  }
  const a = await monta2(workspaces, letti('hub'))
  const q = await a.worker.request('regia.aggiorna')
  const lui = q.bot.find((b: any) => b.nome === 'Quill')
  const V = await import('../panel/viste.js')
  const bersaglio = V.chatDi(lui)
  assert.deepEqual(bersaglio, { percorso: f.casa, terminale: null, server: 'hub', bot: QUILL })
  assert.ok(V.panoramica(q, NOW, {}).includes('&quot;server&quot;:&quot;hub&quot;'))
  assert.deepEqual(await a.worker.request('regia.apri', bersaglio), { aperto: true, come: 'scheda' })
  assert.deepEqual(a.host.callsOf('workspace.open').at(-1), { workspaceId: 'sul-server' })
  // A target of this computer with the same path opens this computer's tab.
  assert.equal((await a.worker.request('regia.apri', { percorso: f.casa, terminale: null })).aperto, true)
  assert.deepEqual(a.host.callsOf('workspace.open').at(-1), { workspaceId: 'qui' })
  await a.worker.deactivate()
  // Only this computer's tab is there: the server's target opens nothing, and a local one never opens the server's.
  const b = await monta2([workspaces[0]], letti('hub'))
  await b.worker.request('regia.aggiorna')
  assert.equal((await b.worker.request('regia.apri', bersaglio)).aperto, false)
  assert.equal(b.host.callsOf('workspace.open').length, 0)
  await b.worker.deactivate()
  const c = await monta2([workspaces[1]], letti('hub'))
  await c.worker.request('regia.aggiorna')
  assert.equal((await c.worker.request('regia.apri', { percorso: f.casa, terminale: null })).aperto, false)
  assert.equal(c.host.callsOf('workspace.open').length, 0)
  await c.worker.deactivate()
  // Servers off: the server is not read, but a click on its bot still opens it there. A name that cannot be a server opens nothing.
  const d = await monta2(workspaces, {})
  const spento = await d.worker.request('regia.aggiorna')
  assert.equal((await d.worker.request('regia.apri', { ...bersaglio, server: '--help' })).aperto, false)
  assert.equal(d.host.callsOf('workspace.open').length, 0)
  // Nothing was read about it, so the panel sends the bot and no path: the worker asks that server for its tabs, once.
  const fermo = spento.bot.find((b: any) => b.nome === 'Quill')
  assert.deepEqual([fermo.sessione, fermo.casaPercorso], [null, undefined])
  const alBot = V.chatDi(fermo)
  assert.deepEqual(alBot, { percorso: null, terminale: null, server: 'hub', bot: QUILL })
  assert.ok(V.panoramica(spento, NOW, {}).includes(`&quot;server&quot;:&quot;hub&quot;,&quot;bot&quot;:&quot;${QUILL}&quot;`))
  const prima = f.lanci.filter((a) => a.includes('--environment')).length
  assert.deepEqual(await d.worker.request('regia.apri', alBot), { aperto: true, come: 'scheda' })
  assert.deepEqual(d.host.callsOf('workspace.open').at(-1), { workspaceId: 'sul-server' })
  assert.deepEqual(f.lanci.filter((a) => a.includes('--environment')).slice(prima).map((a) => a.filter((x) => x !== '--json').join(' ')), ['worktree ps --limit 300 --environment hub'])
  // A bot id that is not one, or a bot that server does not have, opens nothing.
  for (const bot of ['../x', '99999999-9999-4999-8999-999999999999']) assert.equal((await d.worker.request('regia.apri', { ...alBot, bot })).aperto, false)
  assert.equal(d.host.callsOf('workspace.open').length, 1)
})

test('the mark of a paired server sits next to every bot and agent that lives on one, and nowhere else', async () => {
  const f = dueComputer()
  const host = mockHost({ results: { 'workspace.list': { workspaces: [], truncated: false }, 'terminal.focus': { focused: false }, 'workspace.open': { opened: true }, 'commands.run': { ran: true }, 'notifications.show': { delivered: true }, 'statusBar.update': { ok: true } }, settings: {}, storage: letti('hub') })
  const worker = await mountWorker({ default: (orca: any) => avvia(orca, f.dip), deactivate }, { host, events: ['agent.status.changed', 'workspace.changed', 'workspace.created', 'workspace.removed'], commands: COMANDI_MANIFEST })
  attivo = worker
  const q = await checked(worker).request('regia.aggiorna')
  const V = await import('../panel/viste.js')
  const lui = q.bot.find((b: any) => b.nome === 'Quill'), unAltro = q.bot.find((b: any) => !b.server)
  assert.ok(V.suServer(lui).includes('title="On the paired server hub"') && V.suServer(lui).includes('<svg'))
  assert.equal(V.suServer(unAltro), '')
  const segni = (html: string): number => html.split('class="su-server"').length - 1
  // The Overview (its card in the diagram), the Office as a list and as a map.
  assert.ok(segni(V.panoramica(q, NOW, {})) >= 1)
  assert.ok(segni(V.ufficio(q, NOW, { lista: true })) >= 1)
  assert.ok(V.ufficio(q, NOW, {}).includes('class="srv-m"'))
  // With no bot on a server, the mark is nowhere.
  f.stato.senzaBot = true
  const senza = await checked(worker).request('regia.aggiorna')
  for (const html of [V.panoramica(senza, NOW, {})]) assert.equal(segni(html), 0)
})

test('a bot whose uploaded picture cannot be read shows its initials, not a random drawing', async () => {
  const V = await import('../panel/viste.js')
  assert.deepEqual(['Quill', 'Night Owl', 'atlas (hub)', 'Élan vital extra', '🦊', ''].map(V.inizialiDi), ['QU', 'NO', 'AT', 'ÉV', '', ''])
  const b = { nome: 'Night Owl', casa: 'night-owl', fotoManca: true }
  assert.equal(V.chiaveIcona(b), '·sigla:NO')
  assert.ok(V.icona(V.chiaveIcona(b)).includes('<text class="sigla"') && V.icona(V.chiaveIcona(b)).includes('>NO</text>'))
  // Readable, or with no letters to write: the icon as before.
  assert.equal(V.chiaveIcona({ ...b, fotoManca: undefined }), 'night-owl')
  assert.equal(V.chiaveIcona({ nome: '🦊', casa: '', fotoManca: true }), '🦊')
})

/** The server `hub` of `dueComputer` gives these rows to `worktree ps` (`casa`: its row for Quill's home); every command launched is kept. */
function conRighe(f: ReturnType<typeof dueComputer>, righe: (casa: any) => any[]): string[][] {
  const base = f.dip.lancia
  const lanciati: string[][] = []
  f.dip.lancia = async (eseguibile, argomenti, scadenzaMs) => {
    lanciati.push(argomenti)
    const out = await base(eseguibile, argomenti, scadenzaMs)
    if (!argomenti.includes('--environment') || !argomenti.includes('ps')) return out
    const d = JSON.parse(out)
    d.result.worktrees = righe(d.result.worktrees[0])
    return JSON.stringify(d)
  }
  return lanciati
}
/** A worker reading the server `hub`, where `apri(id)` answers `workspace.open` and every id asked is kept. */
async function montaApri(apri: (id: string) => unknown, f: ReturnType<typeof dueComputer>, workspaces: any[] = []) {
  const aperti: string[] = []
  const host = mockHost({
    results: { 'workspace.list': { workspaces, truncated: false }, 'terminal.focus': { focused: false }, 'workspace.open': (p: any) => (aperti.push(p.workspaceId), apri(p.workspaceId)), 'commands.run': { ran: true }, 'notifications.show': { delivered: true }, 'statusBar.update': { ok: true } },
    settings: {},
    storage: letti('hub')
  })
  const worker = await mountWorker({ default: (orca: any) => avvia(orca, f.dip), deactivate }, { host, events: ['agent.status.changed', 'workspace.changed', 'workspace.created', 'workspace.removed'], commands: COMANDI_MANIFEST })
  attivo = worker
  return { worker, aperti }
}
const CASA_QUILL = 'folder:demo-quill-home'
const aperta = () => ({ opened: true })
const nonLaTrova = (id: string) => {
  if (id.includes('::')) throw Object.assign(new Error('No workspace matches that selector'), { code: 'selector_not_found' })
  return { opened: true }
}

test('a server bot\'s chat opens by the id of its row in that server\'s `worktree ps`, also when Orca\'s workspace list leaves the server out', async () => {
  const f = dueComputer()
  const lanciati = conRighe(f, (casa) => [{ ...casa, worktreeId: CASA_QUILL, agents: [] }])
  const { worker, aperti } = await montaApri(aperta, f, [{ id: 'demo-local', kind: 'worktree', name: 'main', path: f.casa, branch: 'main', hostId: 'local' }])
  const q = await worker.request('regia.aggiorna')
  const dopoIlGiro = lanciati.length
  const lui = q.bot.find((b: any) => b.nome === 'Quill')
  // No session open in its home: the chat is still its home.
  assert.equal(lui.sessione, null)
  const V = await import('../panel/viste.js')
  const chat = V.chatDi(lui)
  assert.deepEqual(chat, { percorso: f.casa, terminale: null, server: 'hub', bot: QUILL })
  assert.deepEqual(await worker.request('regia.apri', chat), { aperto: true, come: 'scheda' })
  assert.deepEqual(aperti, [CASA_QUILL])
  // The round already read it: the click launches nothing.
  assert.equal(lanciati.length, dopoIlGiro)
  // The same path on this computer opens this computer's workspace, never the server's.
  assert.deepEqual(await worker.request('regia.apri', { percorso: f.casa, terminale: null }), { aperto: true, come: 'scheda' })
  assert.deepEqual(aperti, [CASA_QUILL, 'demo-local'])
})

test('Orca\'s ids and parent folders stay in the worker: the panel gets neither', async () => {
  const f = dueComputer()
  const wt = '/home/demo-server/orca/workspaces/orbit-api/retry-budget'
  conRighe(f, (casa) => [{ ...casa, worktreeId: CASA_QUILL }, { workspaceKind: 'git', worktreeId: 'demo-repo::' + wt, repo: 'orbit-api', displayName: 'retry-budget', path: wt, bot: 'Quill', status: 'working', workspaceLineage: { parentWorkspaceKey: CASA_QUILL }, agents: [] }])
  const { worker } = await montaApri(aperta, f)
  const testo = JSON.stringify(await worker.request('regia.aggiorna'))
  assert.ok(testo.includes('retry-budget'))
  assert.ok(!testo.includes(CASA_QUILL) && !testo.includes('demo-repo::') && !testo.includes('"padre"'))
})

test('a click right after the worker woke reads only that server\'s `worktree ps`, not a whole round', async () => {
  const f = dueComputer()
  const lanciati = conRighe(f, (casa) => [{ ...casa, worktreeId: CASA_QUILL, agents: [] }])
  const { worker, aperti } = await montaApri(aperta, f)
  // Before any round: nothing read yet.
  assert.deepEqual(await worker.request('regia.apri', { percorso: f.casa, terminale: null, server: 'hub' }), { aperto: true, come: 'scheda' })
  assert.deepEqual(aperti, [CASA_QUILL])
  assert.equal(lanciati.length, 1)
  assert.ok(lanciati[0].includes('ps') && lanciati[0].join(' ').includes('--environment hub'))
})

test('a server read by a round whose rows carry no ids is not asked again on every click', async () => {
  const f = dueComputer()
  const lanciati = conRighe(f, (casa) => [{ ...casa, agents: [] }])
  const { worker, aperti } = await montaApri(aperta, f)
  await worker.request('regia.aggiorna')
  const dopoIlGiro = lanciati.length
  for (let i = 0; i < 3; i++) assert.deepEqual(await worker.request('regia.apri', { percorso: f.casa, terminale: null, server: 'hub' }), { aperto: false, motivo: 'Cannot find this tab in Orca.' })
  assert.equal(lanciati.length, dopoIlGiro)
  assert.deepEqual(aperti, [])
})

test('a click on a silent server asks it once, then leaves it alone for a minute like the rounds do', async () => {
  const f = dueComputer()
  let ora = NOW
  f.dip.adesso = () => ora
  const lanciati = conRighe(f, (casa) => [{ ...casa, worktreeId: CASA_QUILL, agents: [] }])
  const { worker, aperti } = await montaApri(aperta, f)
  const clic = { percorso: f.casa, terminale: null, server: 'hub' }
  f.stato.muto = true
  assert.equal((await worker.request('regia.apri', clic)).aperto, false)
  // One deadline, not one per executable.
  assert.equal(lanciati.length, 1)
  assert.equal((await worker.request('regia.apri', clic)).aperto, false)
  assert.equal(lanciati.length, 1)
  f.stato.muto = false
  ora += RIPROVA_SERVER_MS
  assert.deepEqual(await worker.request('regia.apri', clic), { aperto: true, come: 'scheda' })
  assert.equal(lanciati.length, 2)
  assert.deepEqual(aperti, [CASA_QUILL])
})

test('a git worktree of a server that Orca does not open opens its bot\'s home, else its parent only if that is one of the server\'s folders', async () => {
  const f = dueComputer()
  const radice = '/home/demo-server/orca/workspaces/'
  const git = (nome: string, bot: string | null, padre: string) => ({ workspaceKind: 'git', worktreeId: `demo-repo::${radice}${nome}`, repo: 'orbit-api', displayName: nome, path: radice + nome, bot, status: 'working', workspaceLineage: { parentWorkspaceKey: padre }, agents: [] })
  conRighe(f, (casa) => [
    { ...casa, worktreeId: CASA_QUILL },
    { workspaceKind: 'folder', worktreeId: 'folder:demo-notes', repo: 'field-notes', displayName: 'notes', path: '/home/demo-server/notes', bot: null, status: 'idle', agents: [] },
    git('retry-budget', 'Quill', 'folder:demo-notes'),
    git('lone', null, 'folder:demo-notes'),
    git('stray', null, 'folder:demo-local-only')
  ])
  const { worker, aperti } = await montaApri(nonLaTrova, f, [{ id: 'folder:demo-local-only', kind: 'folder', name: 'local', path: '/Users/demo/local', hostId: 'local' }])
  await worker.request('regia.aggiorna')
  // Its bot's home comes first, even when the parent is another folder of the server.
  const r1 = await worker.request('regia.apri', { percorso: radice + 'retry-budget', terminale: null, server: 'hub' })
  assert.equal(r1.aperto, true)
  assert.match(r1.motivo, /^Opened Quill in Orca/)
  assert.deepEqual(aperti.splice(0), [`demo-repo::${radice}retry-budget`, CASA_QUILL])
  // No bot: its parent, because it is a folder of that server.
  const r2 = await worker.request('regia.apri', { percorso: radice + 'lone', terminale: null, server: 'hub' })
  assert.equal(r2.aperto, true)
  assert.deepEqual(aperti.splice(0), [`demo-repo::${radice}lone`, 'folder:demo-notes'])
  // A parent that is not a folder of that server is never opened, even if this computer has it.
  const r3 = await worker.request('regia.apri', { percorso: radice + 'stray', terminale: null, server: 'hub' })
  assert.equal(r3.aperto, false)
  assert.match(r3.motivo, /git worktree of the paired server “hub”/)
  assert.deepEqual(aperti.splice(0), [`demo-repo::${radice}stray`])
})

test('only `selector_not_found` gets the paired-server explanation: any other error of Orca is said as it is', async () => {
  const f = dueComputer()
  const wt = '/home/demo-server/orca/workspaces/retry-budget'
  conRighe(f, (casa) => [{ ...casa, worktreeId: CASA_QUILL }, { workspaceKind: 'git', worktreeId: 'demo-repo::' + wt, repo: 'orbit-api', displayName: 'retry-budget', path: wt, bot: 'Quill', status: 'working', agents: [] }])
  const { worker, aperti } = await montaApri(() => {
    throw Object.assign(new Error('Orca has no window open'), { code: 'unavailable' })
  }, f)
  await worker.request('regia.aggiorna')
  assert.deepEqual(await worker.request('regia.apri', { percorso: wt, terminale: null, server: 'hub' }), { aperto: false, motivo: 'Orca has no window open' })
  assert.deepEqual(aperti, ['demo-repo::' + wt])
})

test('a path of a server that is gone never opens a folder of the server at this computer\'s home', async () => {
  const f = dueComputer()
  conRighe(f, (casa) => [{ ...casa, worktreeId: CASA_QUILL }, { workspaceKind: 'folder', worktreeId: 'folder:demo-at-home', repo: 'home', displayName: 'home', path: HOME, bot: null, status: 'idle', agents: [] }])
  const { worker, aperti } = await montaApri(aperta, f)
  await worker.request('regia.aggiorna')
  assert.deepEqual(await worker.request('regia.apri', { percorso: HOME + '/gone/away', terminale: null, server: 'hub' }), { aperto: false, motivo: 'Cannot find this tab in Orca.' })
  assert.deepEqual(aperti, [])
  // The folder itself still opens.
  assert.deepEqual(await worker.request('regia.apri', { percorso: HOME, terminale: null, server: 'hub' }), { aperto: true, come: 'scheda' })
})

test('a click on a bot\'s agent: the bot\'s chat when it has a session, its home without one only when the agent has no terminal of its own', async () => {
  const V = await import('../panel/viste.js')
  const agente = { cartella: '/srv/demo/orbit-api', terminale: 'term_demo_quill', server: 'hub' }
  const senza = { nome: 'Quill', sessione: null, casaPercorso: '/srv/demo/bots/quill', server: { via: 'hub' } }
  const con = { ...senza, sessione: { stato: 'al lavoro', da: null, percorso: '/srv/demo/bots/quill', terminale: null } }
  assert.deepEqual(V.versoAgente(agente, senza), { percorso: '/srv/demo/orbit-api', terminale: 'term_demo_quill', server: 'hub' })
  assert.deepEqual(V.versoAgente({ ...agente, terminale: null }, senza), { percorso: '/srv/demo/bots/quill', terminale: null, server: 'hub' })
  assert.deepEqual(V.versoAgente(agente, con), { percorso: '/srv/demo/bots/quill', terminale: null, server: 'hub' })
  assert.deepEqual(V.versoAgente(agente, null), { percorso: '/srv/demo/orbit-api', terminale: 'term_demo_quill', server: 'hub' })
})

test('when workspace.list omits paired-server tabs, a click opens the remote worktreeId from worktree ps', async () => {
  const f = dueComputer()
  const baseLancia = f.dip.lancia
  f.dip.lancia = async (eseguibile, argomenti) => {
    const out = await baseLancia(eseguibile, argomenti)
    if (argomenti.includes('--environment') && argomenti.includes('ps')) {
      const parsed = JSON.parse(out)
      for (const w of parsed.result?.worktrees ?? []) w.worktreeId = 'folder:remote-quill'
      return JSON.stringify(parsed)
    }
    return out
  }
  // workspace.list only carries this computer's local workspace (same path), never the server's.
  const onlyLocal = [{ id: 'qui', kind: 'folder', name: 'x', path: f.casa, branch: null, hostId: 'local' }]
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: onlyLocal, truncated: false },
      'terminal.focus': { focused: false },
      'workspace.open': { opened: true },
      'commands.run': { ran: true },
      'notifications.show': { delivered: true },
      'statusBar.update': { ok: true }
    },
    settings: {},
    storage: letti('hub')
  })
  const worker = await mountWorker({ default: (orca: any) => avvia(orca, f.dip), deactivate }, { host, events: ['agent.status.changed', 'workspace.changed', 'workspace.created', 'workspace.removed'], commands: COMANDI_MANIFEST })
  attivo = worker
  const q = await worker.request('regia.aggiorna')
  const lui = q.bot.find((b: any) => b.nome === 'Quill')
  const V = await import('../panel/viste.js')
  const bersaglio = V.chatDi(lui)
  assert.deepEqual(bersaglio, { percorso: f.casa, terminale: null, server: 'hub', bot: QUILL })
  // Remote click falls back to the trusted worktreeId from `worktree ps --environment hub`, never 'qui'.
  assert.deepEqual(await worker.request('regia.apri', bersaglio), { aperto: true, come: 'scheda' })
  assert.deepEqual(host.callsOf('workspace.open').at(-1), { workspaceId: 'folder:remote-quill' })
  // Local click still opens this computer's own tab, never the remote one.
  assert.deepEqual(await worker.request('regia.apri', { percorso: f.casa, terminale: null }), { aperto: true, come: 'scheda' })
  assert.deepEqual(host.callsOf('workspace.open').at(-1), { workspaceId: 'qui' })
  await worker.deactivate()
})

test('a server is asked by the name Orca gives, accents and spaces included; a name that is not one is never used', async () => {
  const f = dueComputer({ server: { name: 'Büro Mac', on: 'Büro Mac' } })
  const g = await leggiCliAGiri(f.dip, '', memoriaCli(), { tutto: true, server: '*' })
  assert.equal(g.perBot[QUILL].item.items.length, 1)
  assert.ok(f.lanci.some((a) => senzaJson(a) === `bot item list --bot ${QUILL} --environment Büro Mac`))
  for (const on of ['--pairing-code', "a'b", 'a"b', 'a\\b', 'local', ' hub', 'hub ', 'a\nb', '']) {
    assert.equal(serverDi({ server: { name: 'x', on } })!.via, null, JSON.stringify(on))
    assert.throws(() => argomentiDi('schede', undefined, on || ' '))
    const h = dueComputer({ server: { name: 'x', on } })
    const letto = await leggiCliAGiri(h.dip, '', memoriaCli(), { tutto: true, server: '*' })
    // Its bot is listed with nothing about it: it is not read from this computer by mistake.
    assert.ok(letto.bots.some((b: any) => b.id === QUILL))
    assert.equal(letto.perBot[QUILL], undefined, JSON.stringify(on))
    assert.equal(h.lanci.some((a) => a.includes(QUILL)), false, JSON.stringify(on))
  }
  assert.equal(serverDi({ name: 'here' }), null)
})

test('a bot of a server with the same name as one here keeps its own workspaces, face and queue', async () => {
  const f = dueComputer({ bot: 'Atlas' })
  const { worker } = await monta(f, {}, letti('hub'))
  const q = await worker.request('regia.aggiorna')
  const qui = q.bot.find((b: any) => b.id === BOTS.atlas.id), la = q.bot.find((b: any) => b.id === QUILL)
  assert.deepEqual([qui.nome, la.nome], ['Atlas', 'Atlas (hub)'])
  assert.equal(la.sessione.percorso, f.casa)
  assert.notEqual(qui.sessione.percorso, f.casa)
  // The face of the local bot.json stays with the local bot.
  assert.deepEqual([la.foto, la.emoji, la.fotoSua], [null, null, null])
  // Two avatars in the Office, and each queue entry knows whose it is.
  assert.equal(q.progetti.flatMap((p: any) => p.agenti).filter((a: any) => a.bot && a.nome.startsWith('Atlas')).length, 2)
  assert.deepEqual(q.coda.voci.filter((v: any) => v.bot === 'Atlas (hub)').map((v: any) => v.uid), [ITEM_QUILL])
})

// ---------- the panel never trusts a text it shows ----------

// ---------- the optional state file, when it stops being written ----------

const MIN = 60_000
/** The picture with a state file set, last written `age` milliseconds ago. */
const conStato = (age: number, altro: Record<string, unknown> = {}) => {
  const p = parte()
  return quadro({}, { motore: { parte: normaMotore(demoState(NOW, age), p.bot, HOME), errore: null }, motoreSpento: false, ...altro })
}
const tutteLeViste = async (q: any, ora = NOW): Promise<string> => {
  const V = await import('../panel/viste.js')
  return [V.fonti(q, ora), V.piede(q), V.panoramica(q, ora, {}), V.coda(q, ora, {}), V.ufficio(q, ora, {}), V.ufficio(q, ora, { lista: true }), V.incroci(q)].join('\n')
}
const ALLARMI = ['State file stopped', 'state file stopped', 'not updated', 'motore-fermo', 'non-agg', 'stato-vecchio', 'vecchia', 'Engine']

test('no state file set: nothing ever says that one stopped, in the panel or in the status bar', async () => {
  const V = await import('../panel/viste.js')
  const senzaCli = { cli: { parte: null, quando: null, errore: 'orca is not answering' } }
  // The default setup, then with a queue holder, then with the Orca CLI down, then hours later.
  for (const [nome, q, ora] of [['default', quadro(), NOW], ['queue holder', quadro({ codaBot: 'Atlas' }), NOW], ['CLI down', quadro({}, senzaCli), NOW], ['hours later', quadro(), NOW + 300 * MIN]] as const) {
    assert.equal(q.fonti.motore.spento, true, nome)
    assert.equal(q.fonti.motore.ultimi, undefined, nome)
    assert.equal(V.motoreFermo(q, ora), '', nome)
    const html = await tutteLeViste(q, ora)
    const barra = voceBarra(q)
    for (const allarme of ALLARMI) assert.equal(html.includes(allarme) || barra.text.includes(allarme) || barra.tooltip.includes(allarme), false, `${nome}: ${allarme}`)
    assert.equal(q.progetti.flatMap((p) => p.agenti).some((a) => a.vecchio !== undefined || a.statoVecchio), false, nome)
  }
  // With everything answering the header is silent, and the status bar is not red.
  assert.equal(V.fonti(quadro(), NOW), '')
  assert.notEqual(voceBarra(quadro()).tone, 'danger')
  assert.equal(voceBarra(quadro({}, senzaCli)).tooltip, 'The Orca CLI is not answering: the data may be stale.')
})

test('a state file that is set and fresh: its data shows, and nothing is marked', async () => {
  const q = conStato(2000)
  assert.deepEqual([q.fonti.motore.spento, q.fonti.motore.ok, q.fonti.motore.ultimi, q.fonti.ufficioDa], [false, true, undefined, 'motore'])
  const html = await tutteLeViste(q)
  for (const allarme of ALLARMI) assert.equal(html.includes(allarme) || voceBarra(q).text.includes(allarme), false, allarme)
  assert.ok(html.includes('<b class="num">41%</b>') && html.includes('opus-5-5'))
  // One minute is still fresh; a second more is not.
  assert.equal(conStato(MIN).fonti.motore.ok, true)
  assert.equal(conStato(MIN + 1000).fonti.motore.ok, false)
})

test('a state file that is set and stopped: a red band and a red status bar say so, and its last data stays, marked', async () => {
  const V = await import('../panel/viste.js')
  const q = conStato(12 * MIN)
  assert.deepEqual([q.fonti.motore.spento, q.fonti.motore.ok, q.fonti.motore.ultimi, q.fonti.ufficioDa], [false, false, true, 'cli'])
  const ora = V.oraDi(NOW - 12 * MIN)
  const fascia = V.motoreFermo(q, NOW)
  for (const pezzo of ['<div class="motore-fermo">', '<b>State file stopped</b>', `for 12 min · last data ${ora}`, 'marked “not updated”', 'States come from the Orca CLI', '“State file” setting']) assert.ok(fascia.includes(pezzo), pezzo)
  // The band is in the header, so it is on top of every view.
  assert.ok(V.fonti(q, NOW).startsWith(fascia))
  // States are the fresh ones of the CLI; model, context and sub-agents are the last ones, with their time.
  const agenti = q.progetti.flatMap((p) => p.agenti)
  const rate = agenti.find((a) => a.terminale === 'term_demo_rate')!
  assert.deepEqual([rate.stato, rate.modello, rate.contestoPct, rate.subAttivi, rate.vecchio, rate.statoVecchio], ['al lavoro', 'opus-5-5', 41, 2, NOW - 12 * MIN, undefined])
  // An agent the state file never knew has no such mark: its data is simply missing.
  assert.equal(agenti.find((a) => a.terminale === 'term_demo_sync')!.vecchio, undefined)
  const lista = V.ufficio(q, NOW, { lista: true })
  assert.equal((lista.match(/<span class="stat vecchia">/g) ?? []).length, 3)
  assert.ok(lista.includes(`not updated since ${ora}</span>`) && lista.includes('<b class="num">41%</b>'))
  // Overlaps are from then: they are not shown as if they held now.
  assert.deepEqual([q.fonti.incrociDisponibili, q.incroci.length], [false, 0])
  // The status bar: red, whatever is in the queue, inside the 256 characters Orca accepts.
  const barra = voceBarra(q)
  assert.deepEqual([barra.text.startsWith(`${NOME} · state file stopped`), barra.tone], [true, 'danger'])
  assert.ok(barra.tooltip.startsWith(`State file stopped since ${ora}: sub-agents, context and overlaps are not updated.`))
  assert.ok(barra.tooltip.length <= 256)
  // Set, but the file cannot be read at all: the band says so, with no time and nothing marked.
  const mai = quadro({}, { motore: { parte: null, errore: 'ENOENT' }, motoreSpento: false })
  const senza = V.motoreFermo(mai, NOW)
  assert.ok(senza.includes('it cannot be read') && senza.includes('are missing'))
  for (const brutto of ['undefined', 'NaN', 'null', 'style=']) assert.equal(fascia.includes(brutto) || senza.includes(brutto), false, brutto)
})

test('worker: the stopped state file reaches the status bar only when a state file is set', async () => {
  const stato = HOME + '/notes/state.json'
  const vecchio = JSON.stringify(demoState(NOW, 12 * MIN))
  // Set: the worker says it, in red.
  const con = finte({ [stato]: vecchio })
  const a = await monta(con, { stateFile: '~/notes/state.json' })
  const q = await a.worker.request('regia.aggiorna')
  assert.deepEqual([q.fonti.motore.spento, q.fonti.motore.ok, q.fonti.motore.ultimi], [false, false, true])
  const voce = a.host.callsOf('statusBar.update').at(-1) as { text: string; tone: string }
  assert.deepEqual([voce.text.includes('state file stopped'), voce.tone], [true, 'danger'])
  await a.worker.deactivate()
  // Not set: the same file is on disk and is never read, and nothing is said.
  const senza = finte({ [stato]: vecchio })
  const b = await monta(senza, {}, { 'sollecito.minuti': 0 })
  const p = await b.worker.request('regia.aggiorna')
  assert.deepEqual([p.fonti.motore.spento, p.fonti.motore.ultimi], [true, undefined])
  assert.equal(senza.letti.includes(stato), false)
  for (const c of b.host.callsOf('statusBar.update') as { text: string; tooltip?: string; tone: string }[]) {
    assert.equal(c.text.includes('stopped') || String(c.tooltip ?? '').includes('stopped') || c.tone === 'danger', false, c.text)
  }
})

test('hostile text in any field of the picture comes out escaped in every view', async () => {
  const V = await import('../panel/viste.js')
  const veleno = '"><img src=x onerror=alert(1)><script>alert(2)</script>\'`'
  // Every string of the picture becomes hostile, except the ones the views use as keys (states, kinds, ids of fixed sets).
  const chiavi = new Set(['stato', 'tipo', 'origine', 'ufficioDa', 'ruolo', 'uid', 'id', 'chiave', 'impronta'])
  const avvelena = (x: unknown, nome = ''): unknown => {
    if (typeof x === 'string') return chiavi.has(nome) ? x : x + veleno
    if (Array.isArray(x)) return x.map((y) => avvelena(y, nome))
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, avvelena(v, k)]))
    return x
  }
  for (const base of [quadro(), quadro({ codaBot: 'Atlas' }), quadro({ codaBot: 'Nobody' }), conStato(12 * MIN), quadro({}, { sandbox: sandboxDemo() })]) {
    const q = avvelena(base) as any
    // The lanes are keyed by project name: keep the keys consistent after poisoning.
    const html = [V.fonti(q, NOW), V.piede(q), V.panoramica(q, NOW, {}), V.coda(q, NOW, { aperte: q.coda.voci.map((v: any) => v.uid) }), V.coda(q, NOW, { pagine: Object.fromEntries(q.coda.voci.map((v: any) => [v.uid, veleno])) }), V.panoramica(q, NOW, { tutti: true }), V.ufficio(q, NOW, {}), V.ufficio(q, NOW, { lista: true }), V.ufficio(q, NOW, { scelto: 'term_demo_rate' }), V.incroci(q), JSON.stringify(V.schede(q)), ...(q.sandbox ? q.sandbox.prove.map((p: any) => V.schedaProva(q, NOW, { prova: p.id, registro: { stato: 'pronto', nome: p.registro, testo: p.comando } })) : [])].join('\n')
    assert.ok(html.length > 5000)
    for (const vivo of ['<img src=x', '<script>alert', 'onerror=alert(1)>']) assert.equal(html.includes(vivo), false, vivo)
    // It is there, escaped: the test would mean nothing if the text were simply dropped.
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'))
  }
})

// ---------- the audit sandbox: shown only where it exists ----------

/** The invented sandbox as the worker reads it: two runs going, and one that ended a few minutes ago. */
const sandboxDemo = () => {
  const s = demoSandbox(NOW)
  const vive = normaSandbox(s.attive, () => true, HOME)
  const finita = normaSandbox([s.finita.file], () => true, HOME)
  return { prove: [...vive, ...proveFinite(finita, vive, NOW - 4 * MIN)] }
}
const SEGNI_SANDBOX = ['lucch', 'recinto', 'in-sbx', 'tab-sbx', 'scheda-prova', 'prova-r', 'data-prova', 'data-blocchi', 'Sandbox', 'sandbox', 'blocked by', 'third-party code']

test('no sandbox on this machine: no room, no lock, no count, no error, in any view', async () => {
  const V = await import('../panel/viste.js')
  for (const [nome, q] of [['default', quadro()], ['queue holder', quadro({ codaBot: 'Atlas' })], ['state file', conStato(2000)], ['state file stopped', conStato(12 * MIN)]] as const) {
    assert.equal('sandbox' in q, false, nome)
    const html = (await tutteLeViste(q)) + V.ufficio(q, NOW, { scelto: 'term_demo_rate' }) + V.schedaProva(q, NOW, { prova: 'x' })
    for (const segno of SEGNI_SANDBOX) assert.equal(html.includes(segno), false, `${nome}: ${segno}`)
  }
  // A sandbox folder with nothing running shows nothing either.
  const vuota = quadro({}, { sandbox: { prove: [] } })
  const html = (await tutteLeViste(vuota)) + V.ufficio(vuota, NOW, { scelto: 'term_demo_rate' })
  for (const segno of SEGNI_SANDBOX) assert.equal(html.includes(segno), false, `empty: ${segno}`)
})

test('worker, no sandbox: the folder is looked for once a round and nothing in it is read or watched', async () => {
  const f = finte()
  const { worker } = await monta(f)
  const q = await worker.request('regia.aggiorna')
  assert.equal('sandbox' in q, false)
  assert.deepEqual(f.elencati.filter((c) => c.includes('/orca/sandbox')), [SB])
  assert.ok(!f.guardati.some((c) => c.includes('sandbox')) && !f.byte.some((c) => c.includes('sandbox')))
  assert.deepEqual(await worker.request('regia.registro', { prova: 'anything' }), { stato: 'sconosciuta', nome: '', testo: '' })
})

test('the sandbox, when it runs: a fenced room, a lock on who is inside, the counts, and the run card', async () => {
  const V = await import('../panel/viste.js')
  const sb = sandboxDemo()
  assert.deepEqual(sb.prove.map((p) => [p.nome, p.stato]), [['left-pad-fork', 'in_corso'], ['csv-tool', 'in_corso'], ['md-render', 'finita']])
  const q = quadro({}, { sandbox: sb })
  // The Office: the fenced room, with the agent of the terminal and the bot that ran one from its chat.
  const mappa = V.ufficio(q, NOW, {})
  assert.ok(mappa.includes('class="stanza-m recinto viva"') && mappa.includes('fenced room: running third-party code'))
  assert.equal((mappa.match(/class="lucch-m/g) || []).length, 4) // two runs, each drawn on the narrow and the wide map
  assert.ok(mappa.includes('✓ md-render · 2 blocked'))
  const lista = V.ufficio(q, NOW, { lista: true })
  assert.ok(lista.includes('<fieldset class="stanza recinto">') && lista.includes('left-pad-fork') && lista.includes('csv-tool') && lista.includes('md-render'))
  // The run card: live while it runs, the log once it ended.
  const viva = V.schedaProva(q, NOW, { prova: sb.prove[0].id })
  assert.ok(viva.includes('sandbox · live') && viva.includes('npm test') && viva.includes('registry.npmjs.org') && viva.includes('3 blocked') && viva.includes('The log is written when the run ends'))
  const finita = V.schedaProva(q, NOW, { prova: sb.prove[2].id, registro: { stato: 'pronto', nome: 'x.log', testo: demoSandbox(NOW).finita.registro } })
  assert.ok(finita.includes('sandbox · ended') && finita.includes('class="reg"') && finita.includes('<span class="no">   1   curl deny(1)'))
})

test('worker, with a sandbox: only its status files and, on request, a log of a run it knows', async () => {
  const s = demoSandbox(NOW)
  const files: Record<string, string> = { 'attive/notes.txt': 'not a status file', 'attive/half.json.tmp': '{' }
  for (const a of s.attive) files['attive/' + a.nome] = a.testo
  const nomeLog = JSON.parse(s.attive[0].testo).registro.split('/').pop()
  files['registri/' + nomeLog] = '# Sandbox: run log\n'
  const f = finte({}, files)
  const { worker } = await monta(f)
  const q = await worker.request('regia.aggiorna')
  assert.deepEqual(q.sandbox.prove.map((p: { nome: string }) => p.nome), ['left-pad-fork', 'csv-tool'])
  assert.ok(f.guardati.includes(SB + '/attive'))
  assert.ok(f.byte.every((p) => p.startsWith(SB + '/attive/') && p.endsWith('.json')), f.byte.join())
  assert.deepEqual(await worker.request('regia.registro', { prova: q.sandbox.prove[0].id }), { stato: 'pronto', nome: nomeLog, testo: '# Sandbox: run log\n' })
  assert.equal((await worker.request('regia.registro', { prova: q.sandbox.prove[1].id })).stato, 'manca')
  assert.equal((await worker.request('regia.registro', { prova: '../../etc/passwd' })).stato, 'sconosciuta')
  assert.equal((await leggiSandbox(f.dip))!.length, 2)
})

test('CLI marks: Codex and Grok CLI show their own mark; Claude Code and Gemini CLI keep a neutral shape with the name written', async () => {
  const V = await import('../panel/viste.js')
  assert.ok(V.marchio('openai').includes('<span class="segno-m" aria-hidden="true">&gt;_</span>') && V.marchio('openai').includes('aria-label="Codex"'))
  assert.ok(V.marchio('grok').includes('<img src="./marchi/grok-cli.svg"') && V.marchio('grok').includes('aria-label="Grok CLI"'))
  for (const [id, nome] of [['claude', 'Claude'], ['gemini', 'Gemini']]) {
    const m = V.marchio(id)
    assert.ok(m.includes('class="marchio neutro"') && m.includes(`<span class="nome-m">${nome}</span>`) && !m.includes('<img'), id)
  }
})

// ---------- a bot counts once (0.8.4) ----------
// Orca lists every chat a bot has ever had in its home, old and finished ones included. With about ten
// bots the Office showed 65 avatars in the bots' room and counted 74 agents. Here eight invented bots have
// eight chats each, one of them works in two projects that both have a workspace called «main», and the
// same bot comes back twice from `bot list`: each stays one, known by its id.

const idOf = (n: number): string => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`
function eightByEight() {
  const bots = Array.from({ length: 8 }, (_, i) => ({ id: idOf(i + 1), name: 'Bot' + (i + 1), agent: 'claude', paused: false, specialty: '' }))
  const chat = (n: number, k: number) => ({
    address: `orca_session_id:b${n}-c${k}`,
    state: n === 1 && k === 5 ? 'working' : n === 3 && k === 6 ? 'blocked' : 'done',
    agentType: 'claude',
    conversationName: k === 0 ? 'Bot' + n : `Bot${n}: chat ${k}`,
    stateStartedAt: NOW - (k + 1) * 60_000
  })
  const homes = bots.map((b, i) => ({
    workspaceKind: 'folder-workspace', worktreeId: 'folder:' + b.id, repo: 'Bots', displayName: b.name, path: `${HOME}/.orca/bots/bot${i + 1}`, branch: '', status: 'inactive', bot: b.name, botHome: true,
    agents: [...Array.from({ length: 8 }, (_, k) => chat(i + 1, k)), ...(i === 1 ? [{ address: 'term_wb2', state: 'working', agentType: 'codex', taskTitle: 'Deploy the bot', stateStartedAt: NOW - 5000 }] : [])]
  }))
  const projects = [
    { workspaceKind: 'git', worktreeId: 'repo-alpha::/work/alpha', repo: 'alpha', displayName: 'main', path: HOME + '/work/alpha', bot: 'Bot2', agents: [{ address: 'term_alpha', state: 'working', agentType: 'claude', taskTitle: 'Redo the page', stateStartedAt: NOW - 9000 }] },
    { workspaceKind: 'git', worktreeId: 'repo-beta::/work/beta', repo: 'beta', displayName: 'main', path: HOME + '/work/beta', bot: null, agents: [{ address: 'term_beta', state: 'done', agentType: 'claude', conversationName: 'beta', stateStartedAt: NOW - 90_000 }] }
  ]
  const perBot = Object.fromEntries(bots.map((b) => [b.id, { item: { items: [] }, chat: { chats: [] }, lavori: { workspaces: b.name === 'Bot2' ? [{ id: 'repo-alpha::/work/alpha', name: 'main' }] : [] } }]))
  return { bots, perBot, schede: [...homes, ...projects], automazioni: [], posta: [], operai: [] }
}
const eightQuadro = () => componi({ adesso: NOW, cli: { parte: normaCli(eightByEight(), HOME), quando: NOW, errore: null }, motore: { parte: null, errore: null }, motoreSpento: true, api: { workspaces: null }, botInArrivo: [], casa: HOME, opzioni: NEUTRE })

test('eight bots with eight chats each are eight avatars in the Office, and every count says the same', async () => {
  const V = await import('../panel/viste.js')
  const q = eightQuadro()
  const bots = q.progetti.flatMap((p) => p.agenti.filter((a) => a.bot).map((a) => ({ ...a, room: p.nome })))
  // One avatar per bot, named after the bot (not the chat), in the bots' room.
  assert.deepEqual(bots.map((a) => a.nome).sort(), ['Bot1', 'Bot2', 'Bot3', 'Bot4', 'Bot5', 'Bot6', 'Bot7', 'Bot8'])
  assert.ok(bots.every((a) => a.room === 'Bots'))
  // The state is the one of its most active chat, and a click opens that chat; with all of them idle, the latest.
  const of = (n: string) => bots.find((a) => a.nome === n)!
  assert.deepEqual([of('Bot1').stato, of('Bot3').stato, of('Bot8').stato], ['al lavoro', 'aspetta te', 'fermo'])
  assert.deepEqual([of('Bot1').terminale, of('Bot8').terminale], ['orca_session_id:b1-c5', 'orca_session_id:b8-c0'])
  // A worker with a task in a bot's home stays an agent.
  assert.deepEqual(q.progetti.find((p) => p.nome === 'Bots')!.agenti.filter((a) => !a.bot).map((a) => [a.nome, a.ruolo]), [['Deploy the bot', 'worker']])
  // 8 bots, the worker in a home and the two project agents: 11, on the Office tab and at the bottom.
  const tabs = Object.fromEntries(V.schede(q).map(([id, , n]: [string, string, number]) => [id, n]))
  assert.deepEqual([tabs.panoramica, tabs.ufficio, q.conteggi.agenti, q.conteggi.lavoro, q.conteggi.aspettano], [8, 11, 11, 3, 1])
  const c = V.contiTabellone(q)
  assert.deepEqual([c.agenti, c.lavoro, c.aspettano], [11, 3, 1])
  assert.ok(V.ufficio(q, NOW, {}).includes('Office map: 3 rooms, 11 agents.'))
  // No question is lost: the waiting chat of Bot3 is still among what waits on the person.
  assert.deepEqual(q.attese.filter((a) => a.origine === 'agente').map((a) => a.chi), ['Bot3'])
})

test('a bot working in two projects gets only its own workspace, found by id, not every workspace with the same name', () => {
  const q = eightQuadro()
  const bot2 = q.bot.find((b) => b.nome === 'Bot2')!
  assert.deepEqual(bot2.worker.map((s) => s.progetto), ['alpha'])
  assert.deepEqual(bot2.figli?.map((f) => f.nome), ['Redo the page'])
  assert.deepEqual(q.progetti.find((p) => p.nome === 'beta')!.agenti.map((a) => [a.nome, a.bot]), [['beta', false]])
})

test('the same bot twice in `bot list` (same id, once from a paired server) is one bot', () => {
  const g = eightByEight()
  const twice = { ...g, bots: [{ ...g.bots[0], server: { name: 'home-mac', on: 'home-mac' } }, ...g.bots] }
  const bots = normaCli(twice, HOME).bot
  assert.equal(bots.length, 8)
  // The copy from this computer stays, even when the server's copy comes first.
  assert.equal(bots.filter((b) => b.id === idOf(1)).length, 1)
})

test('with a state file: an agent that touched a bot\'s files from a project stays an agent, and many sessions of a bot are one avatar', () => {
  const s = (nome: string, cartella: string, stato: string, tocca: string[] = [], terminale: string | null = null) => ({ nome, stato, dettaglio: '', fermoDaSecondi: 30, modello: 'opus', sforzo: 'high', contesto: 1000, finestra: 1_000_000, cacheScadeTraSecondi: 100, tipo: 'interattiva', cartella, terminaleOrca: terminale, domanda: '', tocca, subAgentiAttivi: stato === 'al lavoro' ? ['Explore: x'] : [], subAgentiConclusi: 1 })
  const state = { aggiornato: new Date(NOW - 2000).toISOString(), conteggi: {}, coda: [], incroci: [], progetti: [
    { nome: 'alpha', schede: ['x'], agenti: [s('alpha-x', '~/work/alpha', 'al lavoro', ['~/.orca/bots/bot2/SOUL.md'], 'term_x')] },
    { nome: 'Bots', schede: ['Bot1'], agenti: [s('Home', '~/.orca/bots/bot1', 'fermo'), s('Chat 2', '~/.orca/bots/bot1', 'al lavoro'), s('Chat 3', '~/.orca/bots/bot1', 'errore')] }
  ] }
  const known = [{ nome: 'Bot1', casa: 'bot1' }, { nome: 'Bot2', casa: 'bot2' }]
  const motore = normaMotore(state, known, HOME)
  assert.deepEqual(motore.progetti.flatMap((p) => p.agenti).map((a) => [a.nome, a.bot]), [['alpha-x', false], ['Bot1', true], ['Bot1', true], ['Bot1', true]])
  const q = componi({ adesso: NOW, cli: { parte: null, quando: null, errore: 'no CLI' }, motore: { parte: motore, errore: null }, api: { workspaces: null }, botInArrivo: [], casa: HOME, opzioni: NEUTRE })
  // Without the CLI the bots come from the state file: Bot1 once, not once per session.
  assert.deepEqual(q.bot.map((b) => b.nome), ['Bot1'])
  // One avatar, working (the working chat counts more than an old one in error), with the sub-agents of all its sessions.
  assert.deepEqual(q.progetti.flatMap((p) => p.agenti.filter((a) => a.bot)).map((a) => [a.nome, a.stato, a.subAttivi, a.subConclusi]), [['Bot1', 'al lavoro', 1, 3]])
  assert.equal(q.conteggi.agenti, 2)
})

// ---------- the queue shows the options of a question; the answer is given in Orca ----------

const ATLAS = BOTS.atlas.id
test('the manifest adds nothing to what 0.8.4 contributed: same capabilities, execution, settings, commands, panels, events', async () => {
  // What is picked in the panel is kept in the plugin's storage, not in a setting: a new setting would count as more access, and Orca would ask everyone to approve the update again.
  const { readFileSync } = await import('node:fs')
  const m = JSON.parse(readFileSync(new URL('../orca-plugin.json', import.meta.url), 'utf8'))
  assert.equal(m.execution, 'trusted-worker')
  assert.deepEqual(m.capabilities.map((c: { kind: string }) => c.kind).sort(), ['agent:read', 'notifications:show', 'settings:own', 'storage:own', 'workspace:read', 'workspace:write'])
  assert.deepEqual(m.contributes.settings.map((x: { key: string }) => x.key), ['queueBot', 'titleFormat', 'laneOrder', 'animations', 'notifications', 'refreshSeconds', 'expectedBots', 'stateFile', 'orcaCli'])
  assert.deepEqual(Object.keys(m.contributes).sort(), ['commands', 'events', 'panels', 'settings', 'statusBarItems'])
  assert.deepEqual(m.contributes.commands.map((x: { id: string }) => x.id), COMANDI_MANIFEST)
  // No default shortcut: the person picks the keys in Orca's settings.
  assert.equal(m.contributes.keybindings, undefined)
  // Nothing is left of the command that switched chat.
  assert.ok(!/previous'|chatDiPrima/.test(readFileSync(new URL('./worker.ts', import.meta.url), 'utf8')))
})

test('the state file in docs/reference.md is one the plugin reads, context window included', () => {
  const readme = readFileSync(new URL('../docs/reference.md', import.meta.url), 'utf8')
  const esempio = JSON.parse(/### The optional state file[\s\S]*?```json\n([\s\S]*?)\n```/.exec(readme)![1])
  const ora = Date.parse(esempio.aggiornato) + 2000
  const q = quadro({}, { adesso: ora, motore: { parte: normaMotore(esempio, parte().bot, HOME), errore: null }, motoreSpento: false })
  assert.equal(q.fonti.motore.ok, true)
  const a = q.progetti.flatMap((p) => p.agenti)
  assert.deepEqual(a.map((x) => [x.nome, x.stato, x.agente, x.modello, x.sforzo, x.contesto, x.finestra, x.contestoPct, x.daSecondi, x.terminale, x.inOrca]), [['Rate limits: middleware and tests', 'al lavoro', 'Claude Code', 'opus-5-5', 'high', 656000, 1000000, 66, 540, 'term_demo_rate', true]])
  // Every field the table names is one the code reads, and no other is needed.
  const sorgente = readFileSync(new URL('./norma.ts', import.meta.url), 'utf8')
  const tabella = /#### What the file holds([\s\S]*?)An example/.exec(readme)![1]
  const campi = [...tabella.matchAll(/^\| ((?:`\w+`(?:, )?)+) \|/gm)].flatMap((m) => [...m[1].matchAll(/`(\w+)`/g)].map((x) => x[1]))
  assert.ok(campi.includes('contesto') && campi.includes('finestra') && campi.length > 15, campi.join(' '))
  for (const c of campi) assert.ok(new RegExp(`[.?]${c}\\b`).test(sorgente), c)
  for (const c of Object.keys(esempio.progetti[0].agenti[0])) assert.ok(campi.includes(c), c)
})

test('a context window needs both numbers, above zero: otherwise it is missing, and nothing is made up', () => {
  const con = (contesto: unknown, finestra: unknown) => normaMotore({ aggiornato: NOW, progetti: [{ nome: 'x', agenti: [{ nome: 'a', contesto, finestra }] }] }, []).progetti[0].agenti[0]
  assert.deepEqual([con(500_000, 1_000_000), con(1, 3)].map((a) => a.contestoPct), [50, 33])
  for (const [c, f] of [[undefined, undefined], [500, undefined], [undefined, 500], [0, 500], [500, 0], [-1, 500], ['500', 1000], [null, null], [500, 'x']]) assert.equal(con(c, f).contestoPct, null, JSON.stringify([c, f]))
})

/** Atlas on the paired server `hub`, with its home, and these items; `altri`: more bots. */
function conItem(items: any[], altri: any[] = []) {
  const server = { name: 'hub', on: 'hub' }
  const parte = normaCli(
    {
      bots: [{ id: 'bot-atlas', name: 'Atlas', agent: 'claude', server }, ...altri],
      perBot: { 'bot-atlas': { item: { items }, lavori: { workspaces: [] }, chat: { chats: [] } } },
      schede: [{ workspaceKind: 'folder', repo: 'Bots', displayName: 'Atlas', bot: 'Atlas', path: '/home/demo-server/.orca/bots/atlas', _server: 'hub', agents: [{ agentType: 'claude', state: 'waiting', address: 'term_demo_atlas' }] }],
      automazioni: [],
      posta: []
    },
    HOME
  )
  return componi({ adesso: NOW, cli: { parte, quando: NOW, errore: null }, motore: { parte: null, errore: null }, motoreSpento: true, api: { workspaces: null }, botInArrivo: [], casa: HOME, opzioni: con({}) })
}
const itemDemo = (n: number, text: string, extra: Record<string, unknown> = {}) => ({ uid: `demo-cb-${n}`, number: n, title: `Demo item ${n}`, status: 'needs_you', chat: { id: `demo-chat-${n}`, title: `Demo chat ${n}` }, question: { eventId: `ev-cb-${n}`, text }, links: [], lastActivityAt: NOW - 10_000, createdAt: NOW - 60_000, ...extra })
/** The `data-apri` targets of the buttons with that class, decoded. */
const bersagli = (html: string, classe: string) => [...html.matchAll(new RegExp(`<button type="button" class="${classe}" data-apri="([^"]*)"`, 'g'))].map((m) => JSON.parse(m[1].replace(/&quot;/g, '"')))

test('an item that mentions a Create bot card gets a callout, and a click on it opens the bot in Orca, as the card says', async () => {
  // A bot with the proposed name already exists: nothing claims it was created.
  const q = conItem([itemDemo(1, 'Proposed **Quill** via a **Create bot** card in this chat: please press **Create bot**.')], [{ id: 'bot-quill', name: 'Quill', agent: 'claude', server: { name: 'hub', on: 'hub' } }])
  const v = q.coda.voci.find((x: any) => x.uid.endsWith(':demo-cb-1'))
  assert.deepEqual(v.creaBot, { nome: 'Quill' })
  assert.equal(v.chatTitolo, 'Demo chat 1')
  assert.ok(!('chatId' in v))
  const V = await import('../panel/viste.js')
  const html = V.coda(q, NOW, {})
  assert.ok(html.includes('This item mentions a Create bot card for Quill. Orca shows that card only in Atlas&#39;s chat on hub, perhaps in “Demo chat 1”.'), html)
  assert.ok(html.includes('Open Atlas in Orca ›'))
  assert.ok(!/already|orca_session_id/i.test(html))
  // The same target as the item's own link: the bot's home on its server and, since 0.9.7, the item's own chat (#33),
  // which is where Orca shows the card. Never a terminal handle.
  assert.equal(v.chat, 'demo-chat-1')
  const atlas = { percorso: '/home/demo-server/.orca/bots/atlas', terminale: null, server: 'hub', bot: 'bot-atlas', chat: 'demo-chat-1' }
  for (const classe of ['dec-cosa', 'voce-testa']) {
    const tutti = bersagli(html, classe)
    assert.ok(tutti.length > 0, classe)
    for (const b of tutti) assert.deepEqual(b, atlas)
  }
})

test('an item without a Create bot card is as before: no chat title, no callout, the usual label', async () => {
  const q = conItem([itemDemo(2, 'Pick the cache size for the staging proxy.')])
  const v = q.coda.voci.find((x: any) => x.uid.endsWith(':demo-cb-2'))
  assert.ok(!('creaBot' in v) && !('chatTitolo' in v) && !('chatId' in v))
  const html = (await import('../panel/viste.js')).coda(q, NOW, {})
  assert.ok(!html.includes('crea-bot') && !html.includes('Demo chat 2'))
  assert.ok(html.includes('answer in Atlas&#39;s chat ›'))
  // And the demo's own items, none of which mentions a card.
  assert.ok(quadro().coda.voci.every((x: any) => !('creaBot' in x) && !('chatTitolo' in x)))
})

test('the callout of a bot with nothing to open in Orca says so, and a click says it too', async () => {
  const q = conItem([itemDemo(3, 'Proposed **Quill** via a **Create bot** card in this chat.')])
  // No session and no known home (`casaPercorso`, from #14, would also count as one).
  for (const b of q.bot as any[]) {
    b.sessione = null
    delete b.casaPercorso
  }
  const V = await import('../panel/viste.js')
  // On a paired server the home is not needed: the click carries the bot, and the worker finds its home there.
  const suServer = V.coda(q, NOW, {})
  assert.ok(suServer.includes('class="dec-cosa" data-apri="{&quot;percorso&quot;:null,&quot;terminale&quot;:null,&quot;server&quot;:&quot;hub&quot;,&quot;bot&quot;:&quot;bot-atlas&quot;,&quot;chat&quot;:&quot;demo-chat-3&quot;}"'), suServer)
  assert.ok(suServer.includes('Open Atlas in Orca'))
  // On this computer there is nowhere to go: the click is answered by the notice bar.
  for (const b of q.bot as any[]) delete b.server
  for (const v of q.coda.voci as any[]) {
    delete v.server
    // And with no chat id either (an Orca that does not give one): nothing to open in Orca.
    delete v.chat
  }
  const html = V.coda(q, NOW, {})
  assert.ok(html.includes('class="crea-bot"'))
  assert.ok(html.includes('<button type="button" class="dec-cosa" data-nessuno'), html)
  assert.ok(html.includes('Orca has no chat to open for Atlas') && !html.includes('Open Atlas in Orca'))
})

test('a server bot that shares its name with one here is still never named as its own proposed bot', () => {
  const server = { name: 'hub', on: 'hub' }
  const parte = normaCli({ bots: [{ id: 'bot-atlas-here', name: 'Atlas', agent: 'claude' }, { id: 'bot-atlas', name: 'Atlas', agent: 'claude', server }], perBot: { 'bot-atlas': { item: { items: [itemDemo(4, 'I proposed **Atlas** hands releases to a new bot via a Create bot card.')] }, lavori: { workspaces: [] }, chat: { chats: [] } } }, schede: [], automazioni: [], posta: [] }, HOME)
  const suo = parte.bot.find((b: any) => b.id === 'bot-atlas')!
  assert.notEqual(suo.nome, 'Atlas')
  assert.deepEqual(suo.item[0].creaBot, { nome: '' })
})

test('the proposed bot is named only from --name or from the bold text near "propos…", and never as the item\'s own bot', () => {
  const nome = (text: string, suo = 'Atlas', extra: Record<string, unknown> = {}) => offertaCreaBot({ status: 'needs_you', question: { text }, ...extra }, null, suo)?.nome ?? null
  assert.equal(nome('Run `orca-ide bot create --offer --name Quill-Lead` and press Create bot in the chat.'), 'Quill-Lead')
  assert.equal(nome('Proposed **Quill-Lead** via a **Create bot** card in this chat.'), 'Quill-Lead')
  assert.equal(nome('I proposed **Atlas** hands releases to a new bot via a Create bot card.'), '')
  assert.equal(nome('I proposed Atlas hands releases to a new bot, Quill, via a Create bot card.'), '')
  for (const t of ['Press Create bot in the chat to accept the proposal.', 'A Create bot card in an offer to spin it up.', 'Proposed via a **Create bot** card in this chat.']) assert.equal(nome(t), '', t)
  // Only filler words («a new bot», «called») may sit between «propos…» and the bold name.
  for (const t of ['I proposed a new bot, **Quill**: press Create bot on the card.', 'Proposing a bot called **Quill**; press Create bot.', 'Proposal: **Quill**. Press Create bot on the card.']) assert.equal(nome(t), 'Quill', t)
  // Bold text that merely follows «propos…» is not a name: bots write «open **Edit** on the card» next to the offer.
  for (const t of ['I proposed a new bot; open **Edit** on the card, then press Create bot.', 'Proposal posted in **Home**: press Create bot on the card.', 'Proposed agent **Antigravity** for the new bot; press Create bot on the card.', 'I proposed a **new** bot; press Create bot on the card.']) assert.equal(nome(t), '', t)
  // A real offer message from a bot's chat: no «propos…», no --name, so no name.
  assert.equal(nome('The PC-Orchestrator card is up. Nothing gets created until you press **Create bot**.\n\nBefore you create it, open **Edit** on the card and set:\n- **Agent:** Antigravity\n- **Model:** Gemini 4 Neon'), '')
  // Not a card: no mention, an item that does not wait on you, a question with its own options.
  assert.equal(nome('Pick the cache size.'), null)
  assert.equal(nome('Proposed **Quill** via a Create bot card.', 'Atlas', { status: 'in_progress' }), null)
  assert.equal(offertaCreaBot({ status: 'needs_you', question: { text: 'Create bot card, or assign?' } }, { evento: 'e1', contesto: '', chiede: 'Assign or create?', domande: [{ chiede: 'Assign or create?', opzioni: [{ etichetta: 'Assign', dettaglio: '' }, { etichetta: 'Create bot', dettaglio: '' }], consigliata: 0, multi: false }] }), null)
  // Orca does not send a structured offer: such a field alone is nothing.
  assert.equal(offertaCreaBot({ status: 'needs_you', botCreateOffer: { proposal: { name: 'Quill' } } }, null), null)
})
// ---------- "open chat" opens the chat itself, with `orca bot chats open` (#33) ----------
test('a chat link runs `bot chats open` with the chat and the bot, both validated; an Orca without the command, a refusal and a timeout each say what happened', async () => {
  const { argomentiChat, apriChat } = await import('./fonti')
  const CHAT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  assert.deepEqual(COMANDI.chatApri, ['bot', 'chats', 'open', '{chat}', '--bot', '{bot}', '--focus'])
  assert.deepEqual(argomentiChat(ATLAS, CHAT), ['bot', 'chats', 'open', CHAT, '--bot', ATLAS, '--focus', '--json'])
  // A bot of a paired server: the command goes to that server.
  assert.deepEqual(argomentiChat(ATLAS, `chat:${CHAT}`, 'hub'), ['bot', 'chats', 'open', `chat:${CHAT}`, '--bot', ATLAS, '--focus', '--environment', 'hub', '--json'])
  // Nothing but an id enters the command: no option, no space, no path, and a bot only by its id.
  for (const bad of ['', '--focus', '-x', 'a b', 'a;b', 'a/b', '$(x)', 'x'.repeat(121)]) assert.throws(() => argomentiChat(ATLAS, bad), /invalid chat id/, bad)
  assert.throws(() => argomentiChat('Atlas', CHAT), /invalid bot id/)
  assert.throws(() => argomentiDi('chatApri', ATLAS), /needs argomentiChat/)
  const f = finte()
  const risposte: Record<string, () => Promise<string>> = {
    ok: async () => JSON.stringify({ ok: true, result: { bot: 'Atlas', chatId: CHAT, title: 'Home', focused: true } }),
    'not focused': async () => JSON.stringify({ ok: true, result: { bot: 'Atlas', chatId: CHAT, focused: false } }),
    // An older Orca reads `open` as an argument of `bot chats` and lists the chats: it names no opened chat.
    older: async () => JSON.stringify({ ok: true, result: { chats: [] } }),
    refused: async () => JSON.stringify({ ok: false, error: { code: 'invalid_argument', message: 'Atlas has no chat x.' } }),
    slow: async () => { throw Object.assign(new Error('Command failed'), { killed: true, signal: 'SIGTERM' }) },
    missing: async () => { throw Object.assign(new Error('spawn orca ENOENT'), { code: 'ENOENT' }) }
  }
  const prova = (quale: string) => apriChat({ ...f.dip, lancia: () => risposte[quale]() }, 'orca', { bot: ATLAS, chat: CHAT })
  assert.deepEqual(await prova('ok'), { aperta: true, attiva: true })
  assert.deepEqual(await prova('not focused'), { aperta: true, attiva: false })
  assert.deepEqual(await prova('older'), { aperta: false, motivo: 'this Orca cannot open a chat by its id yet (the command is `orca bot chats open`)' })
  assert.deepEqual(await prova('refused'), { aperta: false, motivo: 'Atlas has no chat x' })
  assert.deepEqual(await prova('slow'), { aperta: false, motivo: 'Orca did not answer in time' })
  assert.deepEqual(await prova('missing'), { aperta: false, motivo: 'spawn orca ENOENT' })
})

test('«Answer in Orca» opens the page of the item with the link of Orca; when it cannot, it opens the chat and the card says why', async () => {
  const { linkItem, comandoLink } = await import('./fonti')
  assert.equal(linkItem(ATLAS, 64), `orca://bot/${ATLAS}?botItem=64`)
  for (const [bot, n] of [['Atlas', 64], [ATLAS + '?x', 64], [ATLAS, 0], [ATLAS, -1], [ATLAS, 1.5], [ATLAS, NaN]] as const) assert.throws(() => linkItem(bot, n), /invalid/)
  assert.deepEqual(['darwin', 'win32', 'linux'].map((s) => comandoLink('orca://x', s)), [['/usr/bin/open', 'orca://x'], ['rundll32.exe', 'url.dll,FileProtocolHandler', 'orca://x'], ['xdg-open', 'orca://x']])

  const [viste, testi, cinese]: string[] = ['../panel/viste.js', '../panel/testi.js', '../panel/testi.zh-TW.js']
  const V = await import(viste), { impostaLingua } = await import(testi), { ZH_TW } = await import(cinese)
  const q = quadro(), h = V.coda(q, NOW) as string
  const carte = (html: string): string[] => html.match(/<li class="dec [\s\S]*?<\/li>(?=<li class="dec |<\/ol>)/g) ?? []
  const tasti = carte(h).flatMap((c) => [...c.matchAll(/<button type="button" class="dec-cosa" data-apri="([^"]+)" data-pagina="([^"]+)" data-k="[^"]+" aria-label="([^"]*)"/g)])
  // One on every card of «Decide now», with the bot and the number of that item.
  assert.ok(q.coda.decidi.length > 1)
  assert.deepEqual(tasti.map((t) => [t[2], t[3]]), q.coda.decidi.map((u) => [u, `Answer in Orca: ${q.coda.voci.find((v) => v.uid === u)!.testo}`]))
  const mete = tasti.map((t) => JSON.parse(t[1].replaceAll('&quot;', '"')))
  assert.deepEqual(mete.map((m) => [m.bot, m.item]), q.coda.decidi.map((u) => { const v = q.coda.voci.find((x) => x.uid === u)!; return [q.bot.find((b) => b.nome === v.bot)!.id, v.numero] }))
  // It is the only thing to press on a card. The options are there, to read, with the recommended one marked.
  for (const c of carte(h)) assert.equal(c.match(/<(?:button|select|input|a)\b|data-apri=|data-vai=|tabindex/g)?.length, 2, c)
  // A native button (Enter and Space work) whose area is the whole card, and a small line that says where it goes.
  for (const c of carte(h)) assert.ok(c.includes('<span class="dove-porta" aria-hidden="true">Answer in Orca ›</span>'), c)
  assert.ok(readFileSync(new URL('../panel/regia.css', import.meta.url), 'utf8').includes(".dec-cosa::after, .voce.risponde .voce-testa::after { content: ''; position: absolute; inset: 0;"))
  assert.ok(carte(h)[0].includes('<ul class="opzioni"><li>') && h.includes('class="consigliata"'))
  // The same item opened in its lane: read-only options, and the same way to answer.
  const aperte = V.coda(q, NOW, { aperte: q.coda.decidi }) as string
  const righeCoda = [...aperte.matchAll(/<button type="button" class="voce-testa"([^>]*)data-k="voce:([^"]+)"/g)]
  assert.equal(righeCoda.length, q.coda.voci.length)
  for (const [, dati, u] of righeCoda) assert.equal(dati.includes(`data-pagina="${u}"`), q.coda.voci.find((v) => v.uid === u)!.stato === 'needs_you', u)
  assert.ok(!aperte.includes('tasto rispondi'))
  // Nothing is left of what sent a choice to a bot, here or in the worker.
  assert.ok(!/data-scelta|data-bot-scelte|Send choices|choice goes/.test(aperte))
  for (const file of ['../panel/viste.js', '../panel/regia.js', './worker.ts', './fonti.ts']) assert.ok(!/regia\.scelta|regia\.botScelte|sceltaChat|invioScelte/.test(readFileSync(new URL(file, import.meta.url), 'utf8')), file)
  // A bot of a paired server has no page to open from here: the button is the chat, and says so.
  const lontano = structuredClone(q), via = { nome: 'hub', via: 'hub' }
  for (const b of lontano.bot) b.server = via
  for (const v of lontano.coda.voci) v.server = via
  for (const c of carte(V.coda(lontano, NOW))) assert.ok(!c.includes('data-pagina') && !c.includes('Answer in Orca') && c.match(/<button/g)!.length === 1 && c.includes('&#39;s chat ›'), c)

  const f = finte(), { worker } = await monta(f, {})
  await worker.request('regia.aggiorna')
  const meta = { percorso: null, terminale: null, bot: ATLAS, item: 64 }, apri = (x: object) => worker.request('regia.apri', x as any) as Promise<any>
  assert.deepEqual(await apri(meta), { aperto: true, come: 'item' })
  assert.deepEqual([f.link, f.invii.length], [[`orca://bot/${ATLAS}?botItem=64`], 0])
  const righe = () => worker.logs.map((r: any) => (typeof r === 'string' ? r : r.message ?? JSON.stringify(r))).filter((r: string) => r.includes('open item'))
  assert.equal(righe().length, 1)
  assert.ok(righe()[0].includes('open item 64: item page'))
  // The system does not open it: the chat. Nothing opens at all: said too.
  f.dip.apriLink = async () => { throw new Error('no app') }
  const CHAT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', base = f.dip.lancia
  f.dip.lancia = async (e, a, s) => (a.slice(0, 3).join(' ') === 'bot chats open' ? JSON.stringify({ ok: true, result: { chatId: CHAT, focused: true } }) : base(e, a, s))
  const chat = await apri({ ...meta, chat: CHAT }), niente = await apri(meta)
  assert.deepEqual(chat, { aperto: true, come: 'chat', motivo: "Opened the bot's chat, not the item page: the link to Orca did not open." })
  assert.deepEqual(niente, { aperto: false, motivo: 'Cannot open the item page: the link to Orca did not open. Open the item in Orca by hand.' })
  // A bot of a paired server, an unknown bot, a number that is not one: no link is tried.
  f.dip.apriLink = async (l) => void f.link.push(l)
  const altrove = await apri({ ...meta, server: 'hub' }), ignoto = await apri({ ...meta, bot: '99999999-9999-4999-8999-999999999999' })
  assert.deepEqual([altrove.aperto, ignoto.aperto, (await apri({ ...meta, item: '1&x' })).aperto, f.link.length], [false, false, false, 1])
  assert.ok(altrove.motivo.includes('only for the bots of this computer') && ignoto.motivo.includes('the item was not found'))

  // Every click left one line in the log: the number and how far it got, and nothing else of the item.
  assert.equal(righe().length, 6)
  assert.ok(righe()[1].includes('open item 64: chat, not the item page (the link to Orca did not open)') && righe()[2].includes('open item 64: nothing opened') && righe()[5].includes('open item ?: '), righe().join('\n'))

  // The card says it, escaped, and only that card; in Chinese in its own words.
  const uid = q.coda.decidi[0], con = (m: string) => V.coda(q, NOW, { pagine: { [uid]: m } }) as string
  assert.deepEqual(carte(con(chat.motivo)).map((c) => c.includes('pagina-no')), q.coda.decidi.map((u) => u === uid))
  assert.ok(con('<b>x').includes('&lt;b&gt;x') && !h.includes('pagina-no'))
  try {
    impostaLingua('zh-TW')
    assert.ok(con(chat.motivo).includes('已改開機器人的聊天，沒開到項目頁：通往 Orca 的連結打不開。') && con(chat.motivo).includes('在 Orca 回答 ›'))
    assert.ok(con(niente.motivo).includes('無法開啟項目頁：通往 Orca 的連結打不開。'))
  } finally {
    impostaLingua('en')
  }
  assert.ok(ZH_TW.coda.answerInOrca)
  // The panel puts the reason on the card, and does not mark the chat as read.
  const regia = readFileSync(new URL('../panel/regia.js', import.meta.url), 'utf8')
  assert.ok(/if \(d\.pagina\) \{\n\s*await apriPagina\(d\)/.test(regia) && regia.includes('else if (d.apri && !d.pagina)'))
})

// The effort of the orchestration workers: `worker-show --full`, in the background, once per dispatch.
const DISPATCH_DEMO = ['ctx_demo_p2', 'ctx_demo_11', 'ctx_demo_n1', 'ctx_demo_9', 'ctx_demo_j3', 'ctx_demo_7']
/** The dispatches `worker-show` was launched for, in order. */
const mostrati = (lanci: string[][]) => lanci.filter((a) => a[1] === 'worker-show').map((a) => a[3])
/** Lets every answer already given reach the plugin: the effort calls are not awaited by anyone. */
const sfoga = () => new Promise((r) => setTimeout(r, 0))

test('worker-show takes a dispatch id and nothing else, and only through its own function', () => {
  assert.deepEqual(argomentiSforzo('ctx_demo_n1'), ['orchestration', 'worker-show', '--dispatch', 'ctx_demo_n1', '--full', '--json'])
  for (const x of ['', '-x', '--help', 'a b', 'ctx;rm', 'ctx/../x', 'ctx\n', 'x'.repeat(81)]) assert.throws(() => argomentiSforzo(x), /invalid dispatch id/)
  assert.throws(() => argomentiDi('sforzo'), /argomentiSforzo/)
})

test('the effort of a worker is asked once per dispatch, in the background, and comes in with the next round', async () => {
  const f = finte()
  const demo = f.dip.lancia
  const scadenze: (number | undefined)[] = []
  f.dip.lancia = (e, a, s) => {
    if (a[1] === 'worker-show') scadenze.push(s)
    return demo(e, a, s)
  }
  const mem = memoriaCli()
  // The round does not wait for it: nothing yet.
  assert.equal((await leggiCliAGiri(f.dip, '', mem, { tutto: true })).sforzi, undefined)
  await sfoga()
  const due = await leggiCliAGiri(f.dip, '', mem, { quanti: 1 })
  const x = (sforzo: string, agente = 'claude') => ({ agente, sforzo, conModello: true })
  // `p2` and `n1` reuse a worker: their launch names nothing, and that is passed on too (`modelliWorker` fills it in).
  const riuso = (agente: string) => ({ agente, sforzo: '' })
  assert.deepEqual(due.sforzi, { ctx_demo_p2: riuso('codex'), ctx_demo_11: x('high', 'codex'), ctx_demo_n1: riuso('claude'), ctx_demo_9: x('xhigh'), ctx_demo_j3: x('medium'), ctx_demo_7: x('medium') })
  // More rounds, full ones too: the effort of a dispatch does not change, and nobody asks again.
  for (const tutto of [true, false, false]) {
    await leggiCliAGiri(f.dip, '', mem, { tutto, quanti: 1 })
    await sfoga()
  }
  assert.deepEqual([...mostrati(f.lanci)].sort(), [...DISPATCH_DEMO].sort())
  assert.deepEqual(scadenze, DISPATCH_DEMO.map(() => SCADENZA_SFORZO_MS))
})

test('at most two worker-show at a time, and a round never waits for them', async () => {
  const f = finte()
  const demo = f.dip.lancia
  const chiesti: string[] = []
  const appese: (() => void)[] = []
  f.dip.lancia = (e, a, s) => {
    if (a[1] !== 'worker-show') return demo(e, a, s)
    chiesti.push(a[3])
    return new Promise<string>((r) => appese.push(() => r(demo(e, a, s))))
  }
  const mem = memoriaCli()
  const giro = await Promise.race([leggiCliAGiri(f.dip, '', mem, { tutto: true }), new Promise<string>((r) => setTimeout(() => r('held'), 1500))])
  assert.notEqual(giro, 'held')
  assert.equal(chiesti.length, SFORZI_INSIEME)
  // Those in flight are not asked again by the next round.
  await leggiCliAGiri(f.dip, '', mem, { quanti: 1 })
  assert.equal(chiesti.length, SFORZI_INSIEME)
  // One answers: the next in line starts, and it is still two at a time.
  appese.shift()!()
  await sfoga()
  assert.equal(chiesti.length, SFORZI_INSIEME + 1)
  assert.equal(mem.sforziInVolo.size, SFORZI_INSIEME)
  while (appese.length) {
    appese.shift()!()
    await sfoga()
  }
  assert.deepEqual([...chiesti].sort(), [...DISPATCH_DEMO].sort())
  assert.equal((await leggiCliAGiri(f.dip, '', mem, { quanti: 1 })).sforzi?.ctx_demo_7?.sforzo, 'medium')
})

test('a worker-show that does not answer is asked again after a minute; one Orca refuses is not asked again', async () => {
  const f = finte()
  const demo = f.dip.lancia
  let muto = true
  let ora = NOW
  f.dip.adesso = () => ora
  f.dip.lancia = async (e, a, s) => {
    if (a[1] === 'worker-show' && a[3] === 'ctx_demo_n1') {
      f.lanci.push(a)
      return JSON.stringify({ ok: false, error: { code: 'not_found', message: 'No dispatch ctx_demo_n1' } })
    }
    if (a[1] === 'worker-show' && muto) {
      f.lanci.push(a)
      throw Object.assign(new Error('Command failed'), { killed: true, signal: 'SIGTERM' })
    }
    return demo(e, a, s)
  }
  const volte = () => [mostrati(f.lanci).filter((x) => x === 'ctx_demo_p2').length, mostrati(f.lanci).filter((x) => x === 'ctx_demo_n1').length]
  const mem = memoriaCli()
  await leggiCliAGiri(f.dip, '', mem, { tutto: true })
  await sfoga()
  assert.deepEqual(volte(), [1, 1])
  // Before the minute is up, neither is asked again.
  ora += RIPROVA_SFORZO_MS - 1000
  await leggiCliAGiri(f.dip, '', mem, { quanti: 1 })
  await sfoga()
  assert.deepEqual(volte(), [1, 1])
  // After it, the one that did not answer is asked again, and answers; the one Orca refused is not.
  muto = false
  ora += 2000
  await leggiCliAGiri(f.dip, '', mem, { quanti: 1 })
  await sfoga()
  assert.deepEqual(volte(), [2, 1])
  const g = await leggiCliAGiri(f.dip, '', mem, { quanti: 1 })
  assert.equal(g.sforzi?.ctx_demo_11?.sforzo, 'high')
  assert.deepEqual(g.sforzi?.ctx_demo_p2, { agente: 'codex', sforzo: '' })
  assert.equal(g.sforzi?.ctx_demo_n1, undefined)
})

test('the effort is asked only for workers of this computer that say what they run on, never on a paired server', async () => {
  const f = dueComputer()
  const giu = f.dip.lancia
  const mostra = { worker: { startOptions: { launch: { effective: { agent: 'claude', effort: 'high' } } } } }
  f.dip.lancia = async (e, a, s) => {
    const qui = !a.includes('--environment')
    if (a[1] === 'worker-list' && qui) {
      // No `agent`: the panel has nothing to show it with. Not a dispatch id: it never goes into a command.
      return JSON.stringify({ ok: true, result: { workers: [{ dispatchId: 'ctx_local_1', terminal: 't1', terminalState: 'active', agent: 'claude/claude-opus-5-5' }, { dispatchId: 'ctx_local_2', terminal: 't2', terminalState: 'active' }, { dispatchId: '-ctx', terminal: 't3', terminalState: 'active', agent: 'claude/claude-opus-5-5' }] } })
    }
    if (a[1] === 'worker-list') {
      f.lanci.push(a)
      return JSON.stringify({ ok: true, result: { workers: [{ dispatchId: 'ctx_hub_1', terminal: 'term_on_server', terminalState: 'active', agent: 'claude/claude-opus-5-5' }] } })
    }
    if (a[1] === 'worker-show') {
      f.lanci.push(a)
      return JSON.stringify({ ok: true, result: mostra })
    }
    return giu(e, a, s)
  }
  const mem = memoriaCli()
  await leggiCliAGiri(f.dip, '', mem, { tutto: true, server: 'hub' })
  await sfoga()
  const g = await leggiCliAGiri(f.dip, '', mem, { quanti: 1, server: 'hub' })
  // The server's worker was read, and it is not asked about.
  assert.ok((g.operai ?? []).some((w: any) => w.dispatchId === 'ctx_hub_1'))
  assert.deepEqual(mostrati(f.lanci), ['ctx_local_1'])
  assert.deepEqual(g.sforzi, { ctx_local_1: { agente: 'claude', sforzo: 'high' } })
})

test('the picture the worker sends carries the effort: on the agents and on the queue', async () => {
  const f = finte()
  const { worker } = await monta(f)
  await worker.request('regia.aggiorna')
  await sfoga()
  const q = await worker.request('regia.aggiorna')
  const rate = q.progetti.flatMap((p: any) => p.agenti).find((a: any) => a.terminale === 'term_demo_rate')
  assert.deepEqual([rate.modello, rate.sforzo], ['claude-opus-5-5', 'xhigh'])
  const voce = q.coda.voci.find((v: any) => v.bot === 'Nova' && v.stato === 'in_progress')
  assert.deepEqual(voce?.lavora, { agente: 'Claude Code', modello: 'claude-opus-5-5', sforzo: 'xhigh' })
  // Six dispatches, six calls, however many rounds.
  await worker.request('regia.aggiorna')
  await sfoga()
  assert.equal(mostrati(f.lanci).length, DISPATCH_DEMO.length)
})

test('what is known of a dispatch is forgotten once worker-list no longer lists it, and nothing listed is asked twice', async () => {
  const f = finte()
  const demo = f.dip.lancia
  let senza = false
  f.dip.lancia = async (e, a, s) => {
    if (senza && a[1] === 'worker-list') {
      const tutti = JSON.parse(await demo(e, a, s))
      return JSON.stringify({ ok: true, result: { workers: tutti.result.workers.filter((w: any) => w.dispatchId !== 'ctx_demo_7') } })
    }
    return demo(e, a, s)
  }
  const mem = memoriaCli()
  await leggiCliAGiri(f.dip, '', mem, { tutto: true })
  await sfoga()
  assert.equal(mem.sforzi.size, DISPATCH_DEMO.length)
  senza = true
  await leggiCliAGiri(f.dip, '', mem, { tutto: true })
  await sfoga()
  assert.equal(mem.sforzi.has('ctx_demo_7'), false)
  assert.equal(mem.sforzi.size, DISPATCH_DEMO.length - 1)
  assert.equal(mostrati(f.lanci).length, DISPATCH_DEMO.length)
})

test('worker-show is asked for the most recent dispatches only: a long history does not start a long run of commands', async () => {
  const f = finte()
  const demo = f.dip.lancia
  // A worker-list with far more rows than the cap, every one with its agent, most recent first.
  const tante = Array.from({ length: MASSIMO_SFORZI + 40 }, (_, i) => ({ dispatchId: `ctx_many_${i}`, state: 'succeeded', outcome: 'succeeded', agent: 'claude/claude-opus-5-5', terminal: `term_many_${i}`, terminalState: 'released', host: 'local' }))
  f.dip.lancia = async (e, a, s) => {
    if (a[1] === 'worker-list') return JSON.stringify({ ok: true, result: { workers: tante } })
    if (a[1] === 'worker-show') {
      f.lanci.push(a)
      return JSON.stringify({ ok: true, result: { worker: { startOptions: { launch: { effective: { agent: 'claude', model: 'claude-opus-5-5', effort: 'high' } } } } } })
    }
    return demo(e, a, s)
  }
  const mem = memoriaCli()
  for (const tutto of [true, false, true]) {
    await leggiCliAGiri(f.dip, '', mem, { tutto, quanti: 1 })
    for (let i = 0; i < MASSIMO_SFORZI + 5; i++) await sfoga()
  }
  assert.deepEqual(mostrati(f.lanci), tante.slice(0, MASSIMO_SFORZI).map((w) => w.dispatchId))
})

test('with platform and model hidden in [ prefs ], no worker-show is launched; shown again, it is asked at the next full round', async () => {
  const f = finte()
  const { worker, host } = await monta(f, {}, { 'modelli.preferenze': { vedi: false, lunga: false } })
  await worker.request('regia.aggiorna')
  await sfoga()
  await worker.request('regia.aggiorna')
  await sfoga()
  assert.deepEqual(mostrati(f.lanci), [])
  // The models of worker-list still come in: they cost no command of their own.
  assert.ok(f.lanci.some((a) => a[1] === 'worker-list'))
  // The panel saves the preference again; "refresh" is a full round, and reads it.
  await host.bridge.call('storage.set', { key: 'modelli.preferenze', value: { vedi: true, lunga: false } })
  await worker.request('regia.aggiorna')
  await sfoga()
  assert.deepEqual([...mostrati(f.lanci)].sort(), [...DISPATCH_DEMO].sort())
})

test('leggiPfp and leggiRegistro treat backslashes as separators only on Windows', async () => {
  const png = new Uint8Array(33)
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  png[25] = 6 // RGBA
  const f = finte()
  const windows = process.platform === 'win32'
  const radice = windows ? 'C:\\Users\\alice' : '/x/a\\b'
  f.dip.stato = async () => ({ file: true, byte: png.length, modificato: 100 })
  f.dip.leggiByte = async () => png
  f.dip.vero = async (p) => {
    if (p.endsWith('/registri')) return p
    if (p.includes('/escape/')) return radice + '/outside/avatar.png'
    return windows ? p.replace(/\//g, '\\') : p.replace(/\\/g, '/')
  }
  const foto = await leggiPfp(f.dip, radice, 'echo', 'upload:abc')
  if (windows) assert.ok(foto && foto.url.startsWith('data:image/png;base64,'))
  else assert.equal(foto, null)
  assert.equal(await leggiPfp(f.dip, radice, 'escape', 'upload:abc'), null)

  f.dip.leggiByte = async () => new TextEncoder().encode('log line\n')
  const log = await leggiRegistro(f.dip, 'run1.log', radice)
  assert.equal(log, windows ? 'log line\n' : null)
})

// ---------- Windows (#29): paths with «\», refresh timeouts, `worktree ps` without `programStatus`, the Office guard ----------
test('Windows paths: `~\\` expands, a bot home written with «\\» is a bot home, and a click finds its tab', async () => {
  const { espandi, dividiPercorso } = await import('./fonti')
  const { casaDa, schedaPer, normaSchede } = await import('./norma')
  const WIN = 'C:\\Users\\demo'
  assert.equal(espandi('~\\.orca\\bots\\atlas', WIN), 'C:\\Users\\demo\\.orca\\bots\\atlas')
  assert.equal(espandi('~/.orca/bots/atlas', WIN), 'C:\\Users\\demo/.orca/bots/atlas')
  assert.equal(espandi('~', WIN), WIN)
  assert.equal(espandi('~nope', WIN), '~nope')
  for (const p of ['C:\\Users\\demo\\.orca\\bots\\atlas', 'C:\\Users\\demo\\.orca\\bots\\atlas\\', '~\\.orca\\bots\\atlas', '~/.orca/bots/atlas/', 'C:\\Users\\demo/.orca/bots/atlas']) assert.equal(casaDa(p), 'atlas', p)
  assert.equal(casaDa('C:\\Users\\demo\\.orca\\bots\\atlas\\sub'), null)
  // What `worktree ps` gives on Windows becomes the same short path as elsewhere: the panel and the worker meet on it.
  const riga = (path: string, repo = 'Bots') => ({ repo, displayName: 'Atlas', path, bot: 'Atlas', workspaceKind: 'folder-workspace', agents: [] })
  assert.equal(normaSchede([riga('C:\\Users\\demo\\.orca\\bots\\atlas')], WIN)[0].percorso, '~/.orca/bots/atlas')
  assert.equal(normaSchede([riga('D:\\work\\repo', 'repo')], WIN)[0].percorso, 'D:/work/repo')
  // Elsewhere a «\» is a character of a name like any other, and stays.
  assert.equal(normaSchede([riga('/home/demo/a\\b', 'x')], '/home/demo')[0].percorso, '~/a\\b')
  // The click: the short path, expanded on Windows, finds the tab Orca lists with «\».
  const schede = [{ path: WIN }, { path: 'C:\\Users\\demo\\.orca\\bots\\atlas' }, { path: 'D:\\work' }, { path: 'D:\\work\\repo' }]
  assert.equal(schedaPer(schede, espandi('~/.orca/bots/atlas', WIN), WIN)?.path, 'C:\\Users\\demo\\.orca\\bots\\atlas')
  assert.equal(schedaPer(schede, 'D:/work/repo/sub/dir', WIN)?.path, 'D:\\work\\repo')
  assert.equal(schedaPer(schede, 'D:\\work\\other', WIN)?.path, 'D:\\work')
  // The tab on the home folder still does not stand in for everything under it.
  assert.equal(schedaPer([{ path: WIN }], 'C:\\Users\\demo\\elsewhere', WIN), undefined)
  assert.equal(schedaPer([{ path: WIN }], WIN, WIN)?.path, WIN)
  // A bot whose home Orca lists with «\» gets its folder name, and with it its picture and its chat.
  const q = normaCli({ bots: [{ id: BOTS.atlas.id, name: 'Atlas', agent: 'claude' }], perBot: {}, schede: [riga('C:\\Users\\demo\\.orca\\bots\\atlas')], automazioni: [], posta: [] }, WIN)
  assert.deepEqual([q.bot[0].casa, q.bot[0].casaPercorso], ['atlas', '~/.orca/bots/atlas'])
  // The state file's folder is watched on Windows too.
  assert.deepEqual(dividiPercorso('C:\\Users\\demo\\state\\state.json'), ['C:\\Users\\demo\\state', 'state.json'])
  assert.deepEqual(dividiPercorso('C:\\Users\\demo/state/state.json'), ['C:\\Users\\demo/state', 'state.json'])
  assert.deepEqual(dividiPercorso('/home/demo/state.json'), ['/home/demo', 'state.json'])
  assert.equal(dividiPercorso('state.json'), null)
})

test('`worktree ps` without `programStatus`: what an agent is doing falls back to what Orca still gives, one short line', async () => {
  const { normaSchede, nomeAgente } = await import('./norma')
  const fa = (agente: Record<string, unknown>) => normaSchede([{ repo: 'r', displayName: 'd', path: '/x', agents: [{ address: 't1', agentType: 'claude', state: 'working', conversationName: 'Chat', ...agente }] }], '')[0].agenti[0].cosaFa
  assert.equal(fa({ programStatus: { message: 'Writes the tests' }, activity: 'Reads', lastAssistantMessage: 'Said' }), 'Writes the tests')
  assert.equal(fa({ activity: 'Reads the files' }), 'Reads the files')
  // Orca 1.4.320 gives `activity` as an object (its title is the chat's title, not what the agent does): never «[object Object]».
  assert.equal(fa({ activity: { status: 'working', title: 'Home', listed: true }, lastAssistantMessage: 'I am fixing the parser.\nSECOND LINE\nTHIRD' }), 'I am fixing the parser.')
  assert.equal(fa({ activity: { status: 'working', title: 'Home' } }), '')
  assert.equal(fa({ lastAssistantMessage: 'x'.repeat(400) }).length, 90)
  assert.equal(fa({}), '')
  // The agent ids Orca's own CLI names (`orca orchestration worker-start --help`, 1.4.320), by the name it gives them.
  assert.deepEqual(['opencode', 'opencode2', 'copilot', 'dsh', 'muse', 'omp', 'cursor', 'pi'].map(nomeAgente), ['OpenCode', 'OpenCode', 'Copilot', 'DeepSeek Harness', 'Muse', 'OMP', 'Cursor', 'Pi'])
  // One it does not know is written as it is, capitalised.
  assert.equal(nomeAgente('zcode'), 'Zcode')
})

test('the backlog of worker-show never grows past the cap, however many dispatches come and go', async () => {
  const { chiediSforzi } = await import('./fonti')
  const f = finte()
  // Nothing ever answers: what is asked stays in flight, the rest waits in line.
  f.dip.lancia = () => new Promise(() => {})
  const mem = memoriaCli()
  const raffica = (da: number) => Array.from({ length: 40 }, (_, i) => ({ dispatchId: `ctx_burst_${da + i}`, agent: 'claude/claude-opus-5-5', terminal: `t${da + i}` }))
  chiediSforzi(f.dip, 'orca', mem, raffica(0))
  assert.ok(mem.sforziInVolo.size + mem.sforziInFila.length <= MASSIMO_SFORZI, `${mem.sforziInVolo.size} + ${mem.sforziInFila.length}`)
  chiediSforzi(f.dip, 'orca', mem, raffica(100))
  chiediSforzi(f.dip, 'orca', mem, raffica(200))
  assert.equal(mem.sforziInVolo.size, SFORZI_INSIEME)
  assert.ok(mem.sforziInVolo.size + mem.sforziInFila.length <= MASSIMO_SFORZI, `${mem.sforziInVolo.size} + ${mem.sforziInFila.length}`)
  // What waits in line is of the dispatches Orca lists now: the ones that left are not asked.
  assert.ok(mem.sforziInFila.every((id) => /^ctx_burst_2\d\d$/.test(id)), mem.sforziInFila.join())
})

test('the panel waits two minutes for a picture, not the 30 seconds of the default: a slow CLI is not a dead worker', () => {
  const sorgente = readFileSync(new URL('../panel/regia.js', import.meta.url), 'utf8')
  assert.match(sorgente, /const ATTESA_QUADRO_MS = 120_000\b/)
  assert.match(sorgente, /api\.plugin\.request\(nome, \{ timeoutMs: ATTESA_QUADRO_MS \}\)/)
})

/** The avatars of an agent on the map, one per cut (narrow and wide). */
const avatarDi = (html: string, chi: string) => [...html.matchAll(/<g class="avatar [^>]*>/g)].map((m) => m[0]).filter((x) => x.includes(`data-k="av:${chi}"`))

/** What each of the two places that open a bot opens: its nodes in the diagram, its avatars in the Office. */
const apreIlBot = (V: any, q: any, nome = 'Uno') => {
  const apri = (x: string) => JSON.parse(/data-apri="([^"]+)"/.exec(x)![1].replaceAll('&quot;', '"').replaceAll('&amp;', '&'))
  const nodi = [...V.diagramma(q, NOW).matchAll(/<g class="nodo [^>]*>/g)].map((m) => m[0]).filter((x) => x.includes(`data-k="nodo:${nome}"`))
  const avatar = avatarDi(V.ufficio(q, NOW, {}), V.chiaveAgente({ bot: true, nome }, 'Bots'))
  return { nodi, avatar, tutti: [...nodi, ...avatar].map(apri) }
}

test('a click on a bot opens the last chat you had with it: not the ones of automation runs, group seats, or never used', async () => {
  const V = await import('../panel/viste.js'), { T } = await import('../panel/testi.js')
  const C = (n: number) => `44444444-0000-4000-8000-00000000000${n}`, G = 'bot-group-member-' + C(9)
  const home = { id: S1, title: 'Home', home: true, lastActivityAt: NOW - 60 * MIN }
  const AUTO = [
    { id: 'a-new', name: 'nightly', enabled: true, bot: { botId: B1, runsIn: 'new' } },
    { id: 'a-chat', name: 'digest', enabled: true, bot: { botId: B1, runsIn: 'chat', chat: { sessionId: C(1) } } }
  ]
  const giro = (automationId: string, chat: string, title: string) => ({ id: 'r-' + chat, automationId, chatSessionId: chat, title, status: 'completed', startedAt: NOW - MIN })
  const di = (chat: object[], corse: object[] = [], o: any = {}) => quadroDi(cliDiUnBot({ chat, casa: [agenteGrezzo(S1, 'done', { stateStartedAt: NOW - 61 * MIN })], ...o, altro: { automazioni: AUTO, corse } }))
  // The same chat from both places, whatever it is.
  const apre = (q: any) => {
    const { nodi, avatar, tutti } = apreIlBot(V, q), chat = [...new Set(tutti.map((a: any) => a.chat))]
    assert.deepEqual([nodi.length, avatar.length, chat.length], [2, 2, 1])
    assert.ok(tutti.every((a: any) => a.bot === B1))
    return chat[0]
  }
  // The latest, not Home, nor the one that waits on you, nor the one at work.
  const vecchie = { casa: [agenteGrezzo(C(2), 'waiting', { stateStartedAt: NOW - 50 * MIN }), agenteGrezzo(C(3), 'working', { stateStartedAt: NOW - 40 * MIN })], item: [{ uid: 'i1', number: 1, title: 'x', status: 'needs_you', chat: { id: C(2) }, links: [], createdAt: NOW - 55 * MIN }] }
  const tre = [home, { id: C(1), title: 'Shop <b>', lastActivityAt: NOW - 5 * MIN }, { id: C(2), title: 'Asks', lastActivityAt: NOW - 50 * MIN }, { id: C(3), title: 'Works', lastActivityAt: NOW - 45 * MIN }]
  const q = di(tre, [], vecchie)
  assert.equal(apre(q), C(1))
  // Its title is in the tooltip and in the accessible name of both.
  const { nodi, avatar } = apreIlBot(V, q), dice = V.e(T.hover.opens('Shop <b>'))
  for (const x of [...nodi, ...avatar]) assert.ok(/data-info="([^"]*)"/.exec(x)![1].endsWith(dice) && /aria-label="([^"]*)"/.exec(x)![1].includes(dice), x)
  // Home, when it is the latest. What `worktree ps` saw later than `bot chats` counts.
  assert.equal(apre(di([{ ...home, lastActivityAt: NOW }, tre[1]])), S1)
  assert.equal(apre(di([home, tre[1], tre[3]], [], { casa: [agenteGrezzo(C(3), 'working', { stateStartedAt: NOW })] })), C(3))
  // A chat a run opened for itself: by the title Orca gives it, or, renamed, by its run.
  assert.equal(apre(di([home, tre[1], { id: C(4), title: 'nightly run 12', lastActivityAt: NOW }])), C(1))
  assert.equal(apre(di([home, tre[1], { id: C(4), title: 'Renamed', lastActivityAt: NOW }], [giro('a-new', C(4), 'nightly run 12')])), C(1))
  assert.equal(apre(di([home, tre[1], { id: C(4), title: 'gone run 3', lastActivityAt: NOW }], [giro('a-deleted', C(4), 'gone run 3')])), C(1))
  // A chat of yours an automation runs in stays, and so does one of yours that only sounds like a run.
  assert.equal(apre(di([home, tre[1]], [giro('a-chat', C(1), 'digest run 8')])), C(1))
  assert.equal(apre(di([home, { id: C(1), title: 'my run 2', lastActivityAt: NOW }])), C(1))
  // Group seats, closed chats and one never used are not conversations with it.
  assert.equal(apre(di([home, tre[1], { id: G, title: 'Crew', lastActivityAt: NOW }])), C(1))
  assert.equal(apre(di([home, tre[1], { id: C(5), title: 'Shut', closed: true, lastActivityAt: NOW }])), C(1))
  assert.equal(apre(di([home, tre[1], { id: C(6), title: null, lastActivityAt: NOW, lastAsked: null, lastSaid: null }])), C(1))
  // None left: Home, also one never used.
  const vuota = di([{ ...home, lastAsked: null, lastSaid: null }, { id: G, title: 'Crew', lastActivityAt: NOW }, { id: C(4), title: 'nightly run 12', lastActivityAt: NOW }])
  assert.equal(apre(vuota), S1)
  assert.deepEqual(vuota.bot[0].ultimaChat, { id: S1, titolo: 'Home' })
  // `bot chats` not read yet: what `worktree ps` lists.
  const g = cliDiUnBot({ casa: [agenteGrezzo(S1, 'done'), agenteGrezzo(S2, 'done', { stateStartedAt: NOW })] })
  delete g.perBot[B1].chat
  assert.equal(quadroDi(g).bot[0].ultimaChat.id, S2)
})

test('an agent that is not a bot opens at once where it is, however many share its room', async () => {
  const V = await import('../panel/viste.js'), { T } = await import('../panel/testi.js')
  const TERM = 'term_1', A = 'orca_session_id:' + W1, C = 'orca_session_id:' + W3
  const q = quadroDi(cliDiUnBot({ schede: [
    progetto([agenteGrezzo(W1, 'done', { conversationName: 'Mine' }), agenteGrezzo(W2, 'working', { conversationName: 'In a terminal', address: TERM })]),
    { ...progetto([agenteGrezzo(W3, 'waiting', { conversationName: 'Other branch' })]), worktreeId: 'shop::/code/cms', displayName: 'cms', path: '/code/cms' }
  ] }))
  assert.equal(q.progetti.find((p: any) => p.nome === 'shop').agenti.length, 3)
  const html = V.ufficio(q, NOW, {})
  for (const [chi, percorso, dice] of [[A, '/code/shop', T.hover.itsWorkspace], [TERM, '/code/shop', T.hover.itsTerminal], [C, '/code/cms', T.hover.itsWorkspace]]) {
    const suoi = avatarDi(html, chi)
    assert.equal(suoi.length, 2)
    for (const x of suoi) {
      assert.deepEqual(JSON.parse(/data-apri="([^"]+)"/.exec(x)![1].replaceAll('&quot;', '"')), { percorso, terminale: chi })
      assert.ok(x.split(dice).length === 3, x)
    }
  }
  // One with nothing to open says so, whoever else is in the room.
  q.progetti.find((p: any) => p.nome === 'shop').agenti.find((a: any) => a.nome === 'Mine').cartella = ''
  for (const x of avatarDi(V.ufficio(q, NOW, {}), A)) assert.ok(x.includes(' data-nessuno ') && !x.includes('data-apri') && x.includes(T.ufficio.noTab), x)
})

test('an avatar with one thing to open opens it at once and says what; with nothing to open the click says so', async () => {
  const V = await import('../panel/viste.js'), { T } = await import('../panel/testi.js')
  const quadroCon = (agente: object, chat = [{ id: S1, title: 'Home', home: true }]) => quadroDi(cliDiUnBot({ chat, schede: [progetto([agente])] }))
  const apri = (x: string) => JSON.parse(/data-apri="([^"]+)"/.exec(x)![1].replaceAll('&quot;', '"'))
  const uno = V.chiaveAgente({ bot: true, nome: 'Uno' }, 'Bots'), chat = 'orca_session_id:' + W1
  const prova = (q: any, chi: string, dove: object, dice: string) => {
    const suoi = avatarDi(V.ufficio(q, NOW, {}), chi)
    assert.equal(suoi.length, 2)
    for (const x of suoi) {
      assert.deepEqual(Object.entries(dove).filter(([k, v]) => apri(x)[k] !== v), [], x)
      // In the tooltip and in the accessible name.
      assert.ok(x.includes('role="button" tabindex="0"') && x.split(dice).length === 3, x)
    }
  }
  prova(quadroCon(agenteGrezzo(W1, 'done')), uno, { bot: B1, chat: S1 }, T.hover.opens('Home'))
  prova(quadroCon(agenteGrezzo(W1, 'done')), chat, { percorso: '/code/shop', terminale: chat }, T.hover.itsWorkspace)
  prova(quadroCon(agenteGrezzo(W1, 'done', { address: 'term_1' })), 'term_1', { percorso: '/code/shop', terminale: 'term_1' }, T.hover.itsTerminal)
  const q = quadroCon(agenteGrezzo(W1, 'done'))
  q.progetti.find((p: any) => p.nome === 'shop').agenti[0].cartella = ''
  for (const x of avatarDi(V.ufficio(q, NOW, {}), chat)) assert.ok(x.includes(' data-nessuno ') && !x.includes('data-apri') && x.includes(T.ufficio.noTab), x)
  // The panel answers that click with the notice, and the card under the map is gone.
  const sorgente = readFileSync(new URL('../panel/regia.js', import.meta.url), 'utf8')
  assert.match(sorgente, /'nessuno' in d\) \{\n\s+avviso\(T\.ufficio\.noTab\)/)
  assert.ok(!V.ufficio(q, NOW, {}).includes('scheda-agente'))
})

test('the Office list leaves out the state-file rows of an agent when no state file is set', async () => {
  const V = await import('../panel/viste.js')
  const elenco = (q: any) => V.ufficio(q, NOW, { lista: true }).split('class="scrivanie"').slice(1).join('')
  const righe = ['class="r ctx', 'class="r cache', 'class="r sub']
  for (const riga of righe) assert.equal(elenco(quadro()).includes(riga), false, riga)
  for (const riga of righe) assert.equal(elenco(conStato(1000)).includes(riga), true, riga)
})

// ---------- slow is not dead (#28, #16): a CLI that takes its time, a server with one slow read ----------
/** A CLI where each command takes `durata(command)` ms: it answers only if it was given at least that long. */
function lenta(f: Finte, durata: (comando: string, server: string) => number) {
  const demo = f.dip.lancia
  const date: { comando: string; server: string; scadenza: number }[] = []
  f.dip.lancia = async (eseguibile, argomenti, scadenzaMs) => {
    const i = argomenti.indexOf('--environment')
    const server = i >= 0 ? argomenti[i + 1] : ''
    const comando = argomenti.filter((a, n) => a !== '--json' && (i < 0 || (n !== i && n !== i + 1))).join(' ')
    const scadenza = scadenzaMs ?? 10_000
    date.push({ comando, server, scadenza })
    if (durata(comando, server) > scadenza) throw Object.assign(new Error('Command failed: timed out'), { killed: true, signal: 'SIGTERM' })
    return demo(eseguibile, argomenti, scadenzaMs)
  }
  return date
}

test('a local CLI that takes 17 seconds for `bot list` and 12 for the rest is slow, not silent: the first round comes whole, with no warning', async () => {
  const { SCADENZA_LETTURA_MS, SCADENZA_PREDEFINITA_MS } = await import('./fonti')
  assert.deepEqual([SCADENZA_LETTURA_MS, SCADENZA_PREDEFINITA_MS], [30_000, 10_000])
  const f = finte()
  // The timings of #28: `bot list` 17 s, `worker-list` 12 s, a bot with 360 chats 7 s.
  const date = lenta(f, (c) => (c === 'bot list' ? 17_000 : c === 'orchestration worker-list' ? 12_000 : 7000))
  const mem = memoriaCli()
  const g = await leggiCliAGiri(f.dip, '', mem, { tutto: true, sforzi: false })
  assert.equal(g.parziale, undefined)
  assert.equal(g.bots.length, Object.keys(BOTS).length)
  assert.ok(g.bots.every((b: any) => g.perBot[b.id]?.chat && g.perBot[b.id]?.item && g.perBot[b.id]?.lavori))
  assert.ok(g.operai.length > 0 && g.schede.length > 0)
  assert.deepEqual(mem.lenti, {})
  // Every read of a round is given the long limit; none ran beside another (the fake answers at once, so order is the proof elsewhere).
  assert.ok(date.every((d) => d.scadenza === SCADENZA_LETTURA_MS), JSON.stringify(date.filter((d) => d.scadenza !== SCADENZA_LETTURA_MS)))
})

test('once a read of this computer is stopped by the limit, the rest of that round gets the short one: a dead CLI does not hold a round for minutes', async () => {
  const { SCADENZA_LETTURA_MS, SCADENZA_PREDEFINITA_MS } = await import('./fonti')
  const f = finte()
  const mem = memoriaCli()
  await leggiCliAGiri(f.dip, '', mem, { tutto: true, sforzi: false })
  // From here nothing answers but `bot list`.
  const date = lenta(f, (c) => (c === 'bot list' ? 0 : 999_000))
  await leggiCliAGiri(f.dip, '', mem, { tutto: true, sforzi: false })
  const dopo = date.filter((d) => d.comando !== 'bot list').map((d) => d.scadenza)
  assert.equal(dopo[0], SCADENZA_LETTURA_MS)
  assert.ok(dopo.length > 1 && dopo.slice(1).every((s) => s === SCADENZA_PREDEFINITA_MS), dopo.join())
  // What a dead CLI can cost stays near what it was: one long wait, then the short ones of before.
  assert.equal(dopo.reduce((a, b) => a + b, 0), dopo.length * SCADENZA_PREDEFINITA_MS + (SCADENZA_LETTURA_MS - SCADENZA_PREDEFINITA_MS))
})

test('a paired server with one read slower than the limit is not silent: only that bot and that read are skipped for a minute (#16)', async () => {
  const f = conServer()
  let ora = NOW
  f.dip.adesso = () => ora
  const lento = BOTS.atlas.id
  // `bot chats` of one bot takes longer than any limit; everything else answers.
  const date = lenta(f, (c, server) => (server && c === `bot chats --bot ${lento}` ? 999_000 : 0))
  const mem = memoriaCli()
  const uno = await leggiCliAGiri(f.dip, '', mem, { tutto: true, server: '*', sforzi: false })
  const hub = (g: any) => g.server.find((s: any) => s.via === 'hub')
  assert.deepEqual([hub(uno).letto, hub(uno).ok], [true, true])
  assert.equal(mem.muti.hub, undefined)
  // The other bots came whole, and of the slow one everything but its chats.
  for (const b of Object.values(BOTS)) assert.equal(Boolean(uno.perBot[b.id]?.chat), b.id !== lento, b.name)
  assert.ok(uno.perBot[lento]?.item && uno.perBot[lento]?.lavori)
  // In the next rounds, within the minute, that read is not asked again; the server's other reads go on.
  date.length = 0
  ora += 5000
  const due = await leggiCliAGiri(f.dip, '', mem, { quanti: 99, server: '*', sforzi: false })
  assert.equal(date.filter((d) => d.comando === `bot chats --bot ${lento}`).length, 0)
  assert.ok(date.filter((d) => d.server === 'hub').length > 3)
  assert.equal(hub(due).ok, true)
  // After the minute it is tried again.
  ora += RIPROVA_BOT_MS
  date.length = 0
  await leggiCliAGiri(f.dip, '', mem, { quanti: 99, server: '*', sforzi: false })
  assert.equal(date.filter((d) => d.comando === `bot chats --bot ${lento}`).length, 1)
})

test('a paired server whose own lists do not answer is silent, as before; the picture says since when', async () => {
  const f = conServer()
  let ora = NOW
  f.dip.adesso = () => ora
  const mem = memoriaCli()
  await leggiCliAGiri(f.dip, '', mem, { tutto: true, server: '*', sforzi: false })
  f.stato.muto = true
  ora += 10_000
  const g = await leggiCliAGiri(f.dip, '', mem, { tutto: true, server: '*', sforzi: false })
  const hub = g.server!.find((s: any) => s.via === 'hub') as any
  assert.deepEqual([hub.ok, hub.zittoDa], [false, ora])
  // Still silent at the next try: the first moment stays.
  ora += RIPROVA_SERVER_MS + 1000
  const poi = (await leggiCliAGiri(f.dip, '', mem, { quanti: 1, server: '*', sforzi: false })).server!.find((s: any) => s.via === 'hub') as any
  assert.deepEqual([poi.ok, poi.zittoDa], [false, NOW + 10_000])
  // Back: nothing left of it, and no `undefined` in what goes to the panel.
  f.stato.muto = false
  ora += RIPROVA_SERVER_MS + 1000
  const torna = await leggiCliAGiri(f.dip, '', mem, { tutto: true, server: '*', sforzi: false })
  const tornato = torna.server!.find((s: any) => s.via === 'hub') as any
  assert.deepEqual([tornato.ok, 'zittoDa' in tornato], [true, false])
  assert.deepEqual(JSON.parse(JSON.stringify(torna.server)), torna.server)
})

test('the banners tell slow from stopped: no «Not updating» while a slow round can still be running, no «not answering» for one missed read', async () => {
  const V = await import('../panel/viste.js')
  const base = quadro()
  const guasti = (q: any, ora: number) => [...V.fonti(q, ora).matchAll(/<span class="fonte (guasto|avviso)">[\s\S]*?<span>([^<]*)<\/span><\/span>/g)].map((m) => m[2])
  // As before: a picture older than 30 seconds, from rounds that take no time, is not updating.
  assert.deepEqual(guasti(base, NOW + 20_000), [])
  assert.equal(guasti(base, NOW + 45_000).length, 1)
  assert.match(guasti(base, NOW + 45_000)[0], /^Not updating: last data from /)
  // A round that took 40 seconds: the next picture is due about 84 seconds after this one began. Until well after that, nothing.
  const lento = { ...base, durataGiro: 40_000 }
  assert.deepEqual(guasti(lento, NOW + 45_000), [])
  assert.deepEqual(guasti(lento, NOW + 100_000), [])
  assert.match(guasti(lento, NOW + 130_000)[0], /^Not updating: last data from /)
  // However slow the rounds, a worker that stopped is told within five minutes.
  assert.deepEqual(guasti({ ...base, durataGiro: 3_600_000 }, NOW + 299_000), [])
  assert.match(guasti({ ...base, durataGiro: 3_600_000 }, NOW + 301_000)[0], /^Not updating/)
  assert.equal(JSON.stringify(V.fonti({ ...base, durataGiro: 'x' }, NOW + 45_000)).includes('Not updating'), true)
  // One round the CLI missed, with good data from seconds ago: no red banner. A minute later, yes.
  const mancato = { ...base, quando: NOW + 8000, fonti: { ...base.fonti, cli: { ...base.fonti.cli, ok: false, errore: 'x', quando: NOW } } }
  assert.deepEqual(guasti(mancato, NOW + 10_000), [])
  assert.match(guasti({ ...mancato, quando: NOW + 70_000 }, NOW + 75_000)[0], /^Bots: the CLI is not answering, data from /)
  // No data at all is said at once.
  assert.deepEqual(guasti({ ...mancato, fonti: { ...mancato.fonti, cli: { ...mancato.fonti.cli, quando: null } } }, NOW + 10_000), ['Bots: the Orca CLI is not answering'])
  // A paired server that just stopped answering: not yet. Still silent a minute later: said.
  const conHub = (zittoDa?: number) => ({ ...base, quando: NOW + 60_000, serverScelto: { via: 'hub', nome: 'hub' }, fonti: { ...base.fonti, cli: { ...base.fonti.cli, server: [{ via: 'hub', nome: 'hub', letto: true, ok: false, ...(zittoDa === undefined ? {} : { zittoDa }) }] } } })
  assert.deepEqual(guasti(conHub(NOW + 55_000), NOW + 62_000), [])
  assert.deepEqual(guasti(conHub(NOW - 10_000), NOW + 62_000), ['Server hub is not answering: what it holds is the last data read'])
  // A picture from before this field existed keeps the old behaviour.
  assert.deepEqual(guasti(conHub(), NOW + 62_000), ['Server hub is not answering: what it holds is the last data read'])
})

// ---------- bots on a paired server (#7): the chat link, on the server ----------
test('a chat link of a bot on a paired server runs `bot chats open` on that server, and opens the bot\'s home there', async () => {
  const CHAT = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
  const f = dueComputer()
  const lanciati = conRighe(f, (casa) => [{ ...casa, worktreeId: CASA_QUILL, agents: [] }])
  // The server's `bot chats` names the Home chat; `bot chats open`, asked of the server, opens it there.
  const conChat = f.dip.lancia
  const stato = { apre: true }
  f.dip.lancia = async (eseguibile, argomenti, scadenzaMs) => {
    const i = argomenti.indexOf('--environment')
    const c = argomenti.filter((a, n) => a !== '--json' && (i < 0 || (n !== i && n !== i + 1))).join(' ')
    if (i >= 0 && argomenti[i + 1] === 'hub' && c === `bot chats --bot ${QUILL}`) return JSON.stringify({ ok: true, result: { chats: [{ id: CHAT, title: 'Home', home: true, lastActivityAt: NOW - 1000, lastAsked: 'a', lastSaid: 'b' }] } })
    if (c === `bot chats open ${CHAT} --bot ${QUILL} --focus`) {
      lanciati.push(argomenti)
      // Asked of this computer it would be refused: the bot does not live here.
      if (i < 0) return JSON.stringify({ ok: false, error: { code: 'invalid_argument', message: 'No bot named ' + QUILL } })
      return stato.apre ? JSON.stringify({ ok: true, result: { bot: 'Quill', chatId: CHAT, title: 'Home', focused: true } }) : JSON.stringify({ ok: true, result: { chats: [] } })
    }
    return conChat(eseguibile, argomenti, scadenzaMs)
  }
  const { worker, aperti } = await montaApri(aperta, f)
  const q = await worker.request('regia.aggiorna')
  const lui = q.bot.find((b: any) => b.nome === 'Quill')
  assert.equal(lui.chatHome.id, CHAT)
  const V = await import('../panel/viste.js')
  const chat = V.chatDi(lui)
  assert.deepEqual(chat, { percorso: f.casa, terminale: null, server: 'hub', bot: QUILL, chat: CHAT })
  const prima = lanciati.length
  assert.deepEqual(await worker.request('regia.apri', chat), { aperto: true, come: 'chat' })
  // One command, to the server; then the bot's home of that server, since «in front» there is the server's own window.
  assert.deepEqual(lanciati.slice(prima), [['bot', 'chats', 'open', CHAT, '--bot', QUILL, '--focus', '--environment', 'hub', '--json']])
  assert.deepEqual(aperti, [CASA_QUILL])
  // «answer in Quill's chat» on its item goes to the same server, with the item's own chat when Orca gives it, the Home chat otherwise.
  const voce = q.coda.voci.find((v: any) => v.uid === ITEM_QUILL)
  const versoQuill = [...V.coda(q, NOW, {}).matchAll(/data-apri="([^"]*)"/g)].map((m) => JSON.parse(m[1].replace(/&quot;/g, '"'))).filter((b: any) => b.bot === QUILL)
  assert.ok(versoQuill.length > 0)
  for (const b of versoQuill) assert.deepEqual(b, { percorso: f.casa, terminale: null, server: 'hub', bot: QUILL, chat: voce.chat ?? CHAT })
  // A server whose Orca does not have the command: the home opens as before, and the note says why.
  stato.apre = false
  const esito = await worker.request('regia.apri', chat)
  assert.deepEqual([esito.aperto, esito.come], [true, 'scheda'])
  assert.match(esito.motivo, /^Opened Quill's workspace, not the chat: this Orca cannot open a chat by its id yet/)
  // The bot's id with another server's name, or with none, is not this bot: no command runs.
  const dopo = lanciati.length
  for (const altro of [{ ...chat, server: 'elsewhere' }, { percorso: null, terminale: null, bot: QUILL, chat: CHAT }]) await worker.request('regia.apri', altro)
  assert.deepEqual(lanciati.slice(dopo).filter((a) => a.includes('open')), [])
})

// ---------- which sub-agents a worker is running (#30): from the state file's `subAgentiAttivi`, one short line each ----------
const conSub = (subAgentiAttivi: unknown, altro: Record<string, unknown> = {}) => {
  const stato = demoState(NOW, 1000) as any
  const a = stato.progetti[0].agenti[0]
  Object.assign(a, { subAgentiAttivi, subAgentiConclusi: 2, ...altro })
  const m = normaMotore(stato, parte().bot, HOME)
  return { agente: m.progetti[0].agenti[0] as any, m, nome: a.nome as string }
}

test('each sub-agent at work is one line: what it is, its model and since when, as far as the state file says', async () => {
  const { MASSIMO_SUB } = await import('./norma')
  // The three shapes an entry can have: a plain line, an object with our field names, one with Claude Code's.
  const { agente } = conSub([
    'petter-pilot: Build the parser',
    { tipo: 'builder', descrizione: 'Write the migration', modello: 'haiku-5-5', daSecondi: 95 },
    { subagent_type: 'reviewer', description: 'Check the tests', model: 'claude-sonnet-5-5' },
    { descrizione: `Read ${HOME}/code/orbit-api/src and list the callers` },
    { modello: 'opus-5-5' }
  ])
  assert.equal(agente.subAttivi, 5)
  assert.deepEqual(agente.sub, [
    { cosa: 'petter-pilot: Build the parser' },
    { cosa: 'builder: Write the migration', modello: 'haiku-5-5', da: NOW - 1000 - 95_000 },
    { cosa: 'reviewer: Check the tests', modello: 'claude-sonnet-5-5' },
    { cosa: 'Read ~/code/orbit-api/src and list the callers' },
    { cosa: '', modello: 'opus-5-5' }
  ])
  // Only the number, as before: a list of anything else, or an empty one, gives no lines.
  for (const soloNumero of [[null, 3, {}, []], [], undefined]) {
    const x = conSub(soloNumero).agente
    assert.equal(x.subAttivi, Array.isArray(soloNumero) ? soloNumero.length : 0)
    assert.equal('sub' in x, false, JSON.stringify(soloNumero))
  }
  // Many: the picture carries a few, the count stays the real one. A long text is cut to one short line.
  const tanti = conSub(Array.from({ length: 40 }, (_, i) => ({ tipo: 'scout', descrizione: `Area ${i} ` + 'x'.repeat(300), daSecondi: -5 }))).agente
  assert.equal(tanti.subAttivi, 40)
  assert.equal(tanti.sub.length, MASSIMO_SUB)
  assert.ok(tanti.sub.every((s: any) => s.cosa.length <= 70 && !('da' in s) && !('modello' in s)))
  // Nothing `undefined` goes to the panel.
  assert.deepEqual(JSON.parse(JSON.stringify(tanti)), tanti)
  assert.deepEqual(JSON.parse(JSON.stringify(agente)), agente)
})

test('the card lists the sub-agents under their count, a few at most, in English and in Chinese', async () => {
  const V = await import('../panel/viste.js')
  const { T } = await import('../panel/testi.js')
  const { ZH_TW } = await import('../panel/testi.zh-TW.js')
  const a = conSub([
    { tipo: 'builder', descrizione: 'Write the migration', modello: 'haiku-5-5', daSecondi: 95 },
    'reviewer: Check <b>the</b> tests',
    { tipo: 'scout' },
    { tipo: 'scout', descrizione: 'two' },
    { tipo: 'scout', descrizione: 'three' },
    { tipo: 'scout', descrizione: 'four' },
    { tipo: 'scout', descrizione: 'five' }
  ]).agente
  const html = V.statistiche(a, NOW)
  const righe = [...html.matchAll(/<span class="r sub-uno[^"]*">([\s\S]*?)<\/span><\/span>/g)].map((m) => m[1].replace(/<[^>]+>/g, '|').replace(/\|+/g, '|'))
  // Four lines, then how many more: seven are at work.
  assert.deepEqual(righe, ['|↳ builder: Write the migration|haiku-5-5 · 2 min', '|↳ reviewer: Check &lt;b&gt;the&lt;/b&gt; tests|', '|↳ scout|', '|↳ scout: two|', '|+3 more'])
  assert.ok(html.indexOf('class="r sub ') < html.indexOf('class="r sub-uno'))
  assert.equal(html.includes('<b>the</b>'), false)
  // Without the details the card is as before: the count alone.
  assert.equal(V.statistiche(conSub([1, 2]).agente, NOW).includes('sub-uno'), false)
  // The two tables have the text, and say the same thing.
  assert.equal(T.stat.subMore(3), '+3 more')
  assert.equal(typeof (ZH_TW as any).stat.subMore, 'function')
  assert.match((ZH_TW as any).stat.subMore(3), /3/)
  assert.notEqual((ZH_TW as any).stat.subMore(3), T.stat.subMore(3))
})

// ---------- the Queue starts with the decisions, the order of the rooms, no Hierarchy ----------

test('the queue starts with what to decide, and has no list of who is working', async () => {
  const V = await import('../panel/viste.js')
  const q = quadro() as any
  const alLavoro = q.progetti.flatMap((p: any) => p.agenti).filter((a: any) => a.stato === 'al lavoro')
  assert.ok(alLavoro.length > 1)
  const html = V.coda(q, NOW, {})
  assert.match(html, /^<div class="vcoda">\s*<section class="vc-decidi"/)
  const vuota = V.coda({ ...q, coda: { ...q.coda, voci: [], decidi: [], progetti: [] } }, NOW, {})
  const senza = V.coda({ ...q, coda: { ...q.coda, presente: false } }, NOW, {})
  assert.ok(vuota.startsWith('<div class="quieto">') && senza.startsWith('<p class="niente">'))
  for (const x of [html, vuota, senza]) assert.ok(!x.includes('data-k="lavora:'))
  // How many are working stays in the line at the bottom.
  assert.equal(V.contiTabellone(q).lavoro, alLavoro.length)
})

test('what an agent was asked and the tool it is using stay out of the picture: nothing shows them', () => {
  const [s] = normaSchede([{ repo: 'web', displayName: 'main', path: '/x', agents: [{ agentType: 'claude', state: 'working', prompt: 'Do this', toolName: 'Bash', toolInput: 'ls -secret', activity: { title: 'My chat' } }] }])
  assert.equal(s.agenti[0].stato, 'al lavoro')
  assert.ok(!/Do this|ls -secret/.test(JSON.stringify(s)))
})

test('every status an item can have in Orca has its words, in both languages', async () => {
  const V = await import('../panel/viste.js'), { T, impostaLingua } = await import('../panel/testi.js'), { ZH_TW } = await import('../panel/testi.zh-TW.js')
  const q = quadro() as any
  const attese = { planned: ['planned', '已規劃'], in_progress: ['in progress', '進行中'], waiting: ['waiting', '等待中'], needs_you: ['waiting on you', '等你處理'], done: ['closed', '已關閉'], canceled: ['canceled', '已取消'] }
  const voce = q.coda.voci.find((v: any) => v.stato === 'planned')
  const chiavi: Record<string, string> = { planned: 'planned', in_progress: 'inProgress', waiting: 'waiting', needs_you: 'waitingOnYou', done: 'closed', canceled: 'canceled' }
  for (const [stato, [en, zh]] of Object.entries(attese)) {
    assert.equal((T.stato as any)[chiavi[stato]], en)
    assert.equal((ZH_TW as any).stato[chiavi[stato]], zh)
    try {
      for (const [lingua, parola] of [['en', en], ['zh-TW', zh]]) {
        impostaLingua(lingua as any)
        const html = V.coda({ ...q, coda: { ...q.coda, voci: [{ ...voce, stato }], decidi: [] } }, NOW, {})
        assert.ok(html.slice(html.indexOf('class="corsie"')).split('</ol>')[0].includes(parola), `${stato} ${lingua}`)
      }
    } finally {
      impostaLingua('en')
    }
  }
})

test('the rooms of the Office: the bots first, then the projects as in the sidebar of Orca, then by name; the same on the map and in the list', async () => {
  const V = await import('../panel/viste.js')
  const q = quadro() as any
  const agente = q.progetti.flatMap((p: any) => p.agenti).find((a: any) => !a.bot)
  const stanza = (nome: string, stato: string, vuota = false) => ({ nome, schede: ['main'], agenti: vuota ? [] : [{ ...agente, terminale: 'term_' + nome, stato }] })
  const bots = { nome: 'Bots', schede: ['b'], agenti: [{ ...agente, bot: true, nome: 'B', stato: 'fermo' }] }
  const x = { ...q, ordineProgetti: ['zeta', 'Alfa', 'vuota2', 'vuota1'], progetti: [stanza('nuovo', 'al lavoro'), stanza('Alfa', 'aspetta te'), stanza('vuota1', '', true), bots, stanza('altro', 'errore'), stanza('zeta', 'fermo'), stanza('vuota2', '', true)] }
  const atteso = ['01 Bots', '02 zeta', '03 Alfa', '04 altro', '05 nuovo']
  const lista = (y: any) => [...V.ufficio(y, NOW, { lista: true }).matchAll(/<legend><span class="t">([^<]*)</g)].map((m) => m[1])
  assert.deepEqual(lista(x), atteso)
  const mappa = V.ufficio(x, NOW, {})
  const posti = atteso.map((t) => mappa.toLowerCase().indexOf(t.toLowerCase()))
  assert.ok(posti.every((p, i) => p >= 0 && (i === 0 || p > posti[i - 1])), posti.join())
  assert.ok(mappa.indexOf('vuota2 ·') < mappa.indexOf('vuota1 ·'))
  // A change of state moves no room; without the order of Orca the names decide.
  assert.deepEqual(lista({ ...x, progetti: x.progetti.map((p: any) => ({ ...p, agenti: p.agenti.map((a: any) => ({ ...a, stato: 'fermo' })) })) }), atteso)
  assert.deepEqual(lista({ ...x, ordineProgetti: undefined }), ['01 Bots', '02 Alfa', '03 altro', '04 nuovo', '05 zeta'])
})

test('the order of the projects comes from `repo list`, and a CLI that does not know it changes nothing', async () => {
  const f = finte()
  const prima = f.dip.lancia
  const senza = await leggiCliAGiri(f.dip, '', memoriaCli(), { tutto: true })
  assert.equal(senza.ordine, undefined)
  f.dip.lancia = async (e, a, ...altro) => (a[0] === 'repo' ? JSON.stringify({ ok: true, result: { repos: [{ displayName: 'b' }, { displayName: 'a' }, { displayName: 'b' }] } }) : prima(e, a, ...altro))
  const con = await leggiCliAGiri(f.dip, '', memoriaCli(), { tutto: true })
  assert.deepEqual(con.ordine, ['b', 'a'])
  assert.deepEqual(quadro({}, { cli: { parte: normaCli(con, HOME), quando: NOW, errore: null } }).ordineProgetti, ['b', 'a'])
})

test('no Hierarchy: no tab, no link, no request the panel can make, and a hierarchy saved before is not used', async () => {
  const V = await import('../panel/viste.js')
  const q = quadro() as any
  assert.ok(!V.schede(q).some(([id]: [string]) => id === 'gerarchia'))
  const albero = { ...q, coda: { ...q.coda, diTutti: false, bot: q.bot[0].nome }, team: [{ id: 't1', nome: 'A', bot: [q.bot[0].id], origine: 'auto' }, { id: 't2', nome: 'B', bot: q.bot.slice(1).map((b: any) => b.id), origine: 'auto' }] }
  assert.ok(V.diagramma(albero, NOW).includes('con-albero') && !V.diagramma(albero, NOW).includes('data-vista="gerarchia"'))
  const f = finte()
  const livelli = [{ nome: 'Me', membri: [] }, { nome: 'Bots', membri: q.bot.map((b: any) => b.id) }]
  const { worker } = await monta(f, {}, { gerarchia: { livelli, regole: {} } })
  const r = await worker.request('regia.aggiorna')
  assert.equal(r.gerarchia, undefined)
  for (const nome of ['regia.gerarchia.leggi', 'regia.gerarchia.salva', 'regia.gerarchia.applica', 'regia.team.salva']) await assert.rejects(() => worker.request(nome, {}))
  assert.ok(!f.lanci.some((a) => a.includes('send')))
})

// ---------- who started whom, the chat that works, the direct diagram, the recent messages ----------

/** One bot with two chats and a home; `extra` adds workspaces, `altro` other parts of the raw CLI. */
const S1 = '11111111-0000-4000-8000-000000000001', S2 = '11111111-0000-4000-8000-000000000002', S3 = '11111111-0000-4000-8000-000000000003'
const B1 = 'aaaaaaaa-0000-4000-8000-000000000001', B2 = 'aaaaaaaa-0000-4000-8000-000000000002'
const riquadro = (s: string) => `structured-agent-session-${s}:any-pane`
const agenteGrezzo = (s: string, state: string, altro: object = {}) => ({ orcaSessionId: s, address: 'orca_session_id:' + s, paneKey: riquadro(s), parentPaneKey: null, state, agentType: 'claude', stateStartedAt: NOW - MIN, ...altro })
function cliDiUnBot(o: { casa?: object[]; schede?: object[]; chat?: object[]; item?: object[]; tutti?: object[]; altro?: object } = {}) {
  const casa = (nome: string, agents: object[]) => ({ worktreeId: 'home-' + nome, workspaceKind: 'folder-workspace', repo: 'Bots', displayName: nome, bot: nome, path: `${HOME}/.orca/bots/${nome.toLowerCase()}`, agents })
  return {
    bots: [{ id: B1, name: 'Uno', agent: 'claude' }, { id: B2, name: 'Due', agent: 'claude' }],
    perBot: { [B1]: { item: { items: o.item ?? [] }, tuttiItem: { items: o.tutti ?? [] }, chat: { chats: o.chat ?? [{ id: S1, title: 'Home', home: true }, { id: S2, title: 'Side' }] } }, [B2]: { chat: { chats: [{ id: S3, title: 'Home', home: true }] } } },
    schede: [casa('Uno', o.casa ?? [agenteGrezzo(S1, 'done')]), casa('Due', [agenteGrezzo(S3, 'done')]), ...(o.schede ?? [])],
    automazioni: [], posta: [], ...o.altro
  } as any
}
const progetto = (agents: object[]) => ({ worktreeId: 'shop::/code/shop', workspaceKind: 'git', repo: 'shop', displayName: 'main', bot: null, path: '/code/shop', agents })
const W1 = '22222222-0000-4000-8000-000000000001', W2 = '22222222-0000-4000-8000-000000000002', W3 = '22222222-0000-4000-8000-000000000003', W4 = '22222222-0000-4000-8000-000000000004'
const quadroDi = (g: any) => quadro({}, { cli: { parte: normaCli(g, HOME), quando: NOW, errore: null } }) as any

test('a worker in a workspace that is not the bot\'s belongs to the bot whose chat started it, and only it', async () => {
  const V = await import('../panel/viste.js')
  const q = quadroDi(cliDiUnBot({ schede: [progetto([
    agenteGrezzo(W1, 'working', { parentPaneKey: riquadro(S2), taskTitle: 'Fix the cart' }),
    agenteGrezzo(W2, 'done', { parentPaneKey: riquadro(S1), taskTitle: 'Write the tests' }),
    // Started by a worker of the bot: still of the bot. By another bot, by nobody: not.
    agenteGrezzo(W3, 'working', { parentPaneKey: riquadro(W1), taskTitle: 'Check the cart' }),
    agenteGrezzo(W4, 'working', { parentPaneKey: riquadro(S3), taskTitle: 'Of the other' }),
    agenteGrezzo('33333333-0000-4000-8000-000000000001', 'working', { conversationName: 'By hand' })
  ])] }))
  const [uno, due] = q.bot
  assert.deepEqual(uno.worker.map((w: any) => [w.progetto, w.agenti.map((a: any) => a.titolo)]), [['shop', ['Fix the cart', 'Write the tests', 'Check the cart']]])
  assert.deepEqual(due.worker.map((w: any) => w.agenti.map((a: any) => a.titolo)), [['Of the other']])
  assert.deepEqual(uno.figli.map((f: any) => [f.nome, f.tipo, f.stato]).sort(), [['Check the cart', 'worker', 'lavoro'], ['Fix the cart', 'worker', 'lavoro'], ['Write the tests', 'worker', 'finito']])
  // The project itself keeps every agent, once.
  assert.equal(q.progetti.find((p: any) => p.nome === 'shop').agenti.length, 5)
  // One card each, who works first; the bot is busy with them.
  const f = V.flusso(q, NOW)
  assert.deepEqual(f.bot[0].worker.map((w: any) => [w.nome, w.stato]), [['Fix the cart', 'al lavoro'], ['Check the cart', 'al lavoro'], ['Write the tests', 'finito']])
  assert.equal(f.bot[0].stato[0], 'lavoro')
  assert.ok(!V.diagramma(q, NOW).includes('none working'))
})

test('an item opens its own chat in the lanes of the Queue', async () => {
  const V = await import('../panel/viste.js')
  const S4 = '11111111-0000-4000-8000-000000000004', S5 = '11111111-0000-4000-8000-000000000005'
  const item = (n: number, status: string, chat: string | null, min: number, links: object[] = []) => ({ uid: 'i' + n, number: n, title: 'Item ' + n, status, lastActivityAt: NOW - min * MIN, createdAt: NOW - 99 * MIN, ...(chat ? { chat: { id: chat, kind: 'chat', title: 'x' } } : {}), links })
  const q = (o: any) => quadroDi(cliDiUnBot(o))
  // Each item in the Queue's lanes is a button that opens its own chat.
  const due = q({ item: [item(1, 'needs_you', S4, 5), item(2, 'in_progress', S5, 30)] })
  const chatIn = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => JSON.parse(m[1].replaceAll('&quot;', '"'))).map((a: any) => [a.bot, a.chat])
  assert.deepEqual(chatIn(V.coda(due, NOW, {}), /<button type="button" class="voce-testa" data-apri="([^"]+)"/g).sort(), [[B1, S4], [B1, S5]])
})

test('a click on a worker that is a chat opens that chat through its bot; when it cannot, its workspace opens and the panel says so', async () => {
  const V = await leViste()
  const TERM = 'term_demo_shop'
  const q = quadroDi(cliDiUnBot({ schede: [progetto([
    agenteGrezzo(W1, 'working', { parentPaneKey: riquadro(S2), taskTitle: 'A chat' }),
    agenteGrezzo(W2, 'working', { parentPaneKey: riquadro(S1), taskTitle: 'A terminal', address: TERM })
  ])] }))
  // The node: the chat goes with its bot and says «chat»; a terminal is as before.
  const nodo = (nome: string) => {
    const m = [...V.diagramma(q, NOW).matchAll(/<g class="nodo [^>]*>/g)].map((x) => x[0]).find((x) => x.includes(`data-k="nodo:${nome}"`))!
    return { apri: JSON.parse(/data-apri="([^"]+)"/.exec(m)![1].replaceAll('&quot;', '"')), testo: m }
  }
  const chat = nodo('A chat'), terminale = nodo('A terminal'), sessione = 'orca_session_id:' + W1
  assert.deepEqual(chat.apri, { percorso: '/code/shop', terminale: sessione, bot: B1, chat: sessione })
  assert.deepEqual(terminale.apri, { percorso: '/code/shop', terminale: TERM })
  assert.ok(chat.testo.includes('click: open its chat') && !chat.testo.includes('terminal in Orca'))
  assert.ok(terminale.testo.includes('click: its terminal in Orca'))

  const f = finte()
  const base = f.dip.lancia, aperte: string[][] = []
  let risposta: () => string = () => JSON.stringify({ ok: true, result: { chatId: sessione, focused: true } })
  f.dip.lancia = async (eseguibile, argomenti, scadenzaMs) => {
    if (argomenti.slice(0, 3).join(' ') !== 'bot chats open') return base(eseguibile, argomenti, scadenzaMs)
    aperte.push(argomenti)
    return risposta()
  }
  let focused = true
  const host = mockHost({
    results: { 'workspace.list': { workspaces: [{ id: 'shop', kind: 'worktree', name: 'main', path: '/code/shop', branch: 'main', hostId: 'local' }], truncated: false }, 'terminal.focus': () => ({ focused }), 'workspace.open': { opened: true }, 'commands.run': { ran: true }, 'notifications.show': { delivered: true }, 'statusBar.update': { ok: true } },
    settings: {}, storage: {}
  })
  const worker = await mountWorker({ default: (orca: any) => avvia(orca, f.dip), deactivate }, { host, events: ['agent.status.changed', 'workspace.changed', 'workspace.created', 'workspace.removed'], commands: COMANDI_MANIFEST })
  attivo = worker
  await worker.request('regia.aggiorna')
  const clic = { ...chat.apri, bot: ATLAS }
  assert.deepEqual(await worker.request('regia.apri', clic), { aperto: true, come: 'chat' })
  assert.deepEqual(aperte, [['bot', 'chats', 'open', sessione, '--bot', ATLAS, '--focus', '--json']])
  assert.equal(host.callsOf('workspace.open').length, 0)
  // Refused, not brought to the front, an unknown bot, no bot, an id that is not one: the workspace, and nothing to say about it.
  const soloScheda = { aperto: true, come: 'scheda' }
  risposta = () => JSON.stringify({ ok: false, error: { message: 'SECRET words of Orca' } })
  assert.deepEqual(await worker.request('regia.apri', clic), soloScheda)
  risposta = () => JSON.stringify({ ok: true, result: { chatId: sessione, focused: false } })
  assert.deepEqual(await worker.request('regia.apri', clic), soloScheda)
  assert.equal(aperte.length, 3)
  for (const altro of [{ ...clic, bot: B1 }, { percorso: '/code/shop', terminale: sessione }, { ...clic, chat: '--focus' }]) assert.deepEqual(await worker.request('regia.apri', altro), soloScheda)
  assert.equal(aperte.length, 3)
  assert.equal(host.callsOf('workspace.open').length, 5)
  // A chat is never asked for as a terminal.
  assert.equal(host.callsOf('terminal.focus').length, 0)
  assert.ok(!JSON.stringify(worker.logs ?? []).includes('SECRET'))
  // A terminal: focused as before; when it is not, its workspace and a sentence.
  assert.deepEqual(await worker.request('regia.apri', terminale.apri), { aperto: true, come: 'terminale' })
  assert.deepEqual(host.callsOf('terminal.focus'), [{ terminalId: TERM }])
  focused = false
  const senzaFuoco = await worker.request('regia.apri', terminale.apri) as any
  assert.deepEqual(senzaFuoco, { aperto: true, come: 'scheda', motivo: 'Opened its workspace: its terminal could not be brought to the front.' })
  assert.equal(aperte.length, 3)
  // Chinese has its own words for it.
  const testi: string = '../panel/testi.zh-TW.js'
  const { ZH_TW } = await import(testi)
  const inCinese = (m: string) => ZH_TW.daWorker.motivi.find(([forma]: [RegExp]) => forma.test(m))?.[1]()
  assert.equal(inCinese(senzaFuoco.motivo), '已開啟它的工作區，沒辦法直接切到它的終端機。')
  assert.equal(ZH_TW.hover.itsChat, '點擊：開啟它的聊天')
})

const ilCassetto = () => import('../panel/cassetto.js')
const leViste = () => import('../panel/viste.js')

test('unread messages: what a bot said last and was not opened; the first run starts from zero, and only ids and times are kept', async () => {
  const V = await leViste()
  const { cassetto } = await ilCassetto()
  const c = (id: string, quando: number, altro = {}) => ({ id, bot: 'b', nome: 'Uno', titolo: 'T' + id, quando, origine: 'persona', richiesta: 'SECRET ask', risposta: 'SECRET answer', ...altro })
  const m = (id: string, quando: number, ruolo = 'worker') => ({ id, tipo: 'status', da: { nome: 'w', ruolo }, a: { nome: 'x', ruolo: 'bot' }, oggetto: 'SECRET', primaRiga: 'SECRET', quando })
  const base = quadro() as any
  const q = (conversazioni: any[], messaggi: any[] = [], altro = {}) => ({ ...base, quando: 1000, conversazioni, messaggi, ...altro })
  // The first time everything there is read, but only once Orca has answered.
  const vuoto = V.lettiDa(null), prima = q([c('a', 900), c('z', 1005)], [m('1', 800)])
  assert.equal(V.nonLetti(prima, vuoto), 0)
  assert.equal(V.lettiAlGiro({ ...prima, fonti: { ...base.fonti, cli: { ...base.fonti.cli, ok: false } } }, vuoto), vuoto)
  // The panel never decides the starting point: the worker does, with this same function.
  assert.equal(V.lettiAlGiro(prima, vuoto), vuoto)
  const partito = lettiAlGiro(prima, vuoto) as any
  assert.deepEqual([partito, V.nonLetti(prima, partito)], [{ da: 1005, voci: {} }, 0])
  assert.equal(V.lettiAlGiro(prima, partito), partito)
  // Then: a new answer, a chat still being answered, one with no answer, an old one, mail of a worker, mail of Orca.
  const dopo = q([c('a', 2000), c('b', 2100, { inCorso: true }), c('d', 2200, { risposta: '' }), c('e', 900), c('f', 2300, { origine: 'automazione' })], [m('2', 2400), m('3', 2500, 'sistema')])
  // Mail between agents opens nothing, so it is never unread.
  assert.equal(V.nonLetti(dopo, partito), 2)
  const html = V.recenti(dopo, 3000, { letti: partito })
  assert.deepEqual([html.split('class="punto"').length - 1, html.split(' nuova"').length - 1], [2, 2])
  assert.ok(html.includes('2 unread') && html.includes('data-letti-tutti'))
  assert.match(html, /data-(apri="[^"]*"|nessuno) data-letta="c:a" data-letta-ora="2000"/)
  assert.ok(!html.includes('data-letta="p:') && html.includes('SECRET</span></li>'))
  // One click: one less, and it is still read when the panel is opened again. The next answer is new.
  const dati: Record<string, any> = { letti: partito }
  const storage = { get: async (k: string) => structuredClone(dati[k]), set: async (k: string, x: unknown) => void (dati[k] = structuredClone(x)) }
  const apri = () => cassetto({ storage, chiave: V.CHIAVE_LETTI, pulisci: V.lettiDa })
  assert.equal(await (await apri()).cambia((x: any) => V.segnaLetti(x, [['c:a', 2000]])), true)
  const riaperto = (await apri()).valore
  assert.equal(V.nonLetti(dopo, riaperto), 1)
  assert.ok(!V.recenti(dopo, 3000, { letti: riaperto }).includes('data-letta="c:a"'))
  assert.equal(V.nonLetti(q([c('a', 2001)]), riaperto), 1)
  // The person wrote again: read up to there, whatever was there before; the answer that follows is not.
  const scritto = V.lettiAlGiro(q([c('a', 2600, { inCorso: true })]), partito)
  assert.deepEqual([V.nonLetti(q([c('a', 2000)]), scritto), V.nonLetti(q([c('a', 2700)]), scritto)], [0, 1])
  // All of them at once: no count, no button, no dot.
  const tutti = V.segnaTutti(dopo, partito), pulito = V.recenti(dopo, 3000, { letti: tutti })
  assert.equal(V.nonLetti(dopo, tutti), 0)
  assert.ok(!/data-letti-tutti|class="punto"|class="nuovi"|data-letta/.test(pulito))
  assert.equal(V.segnaTutti(dopo, tutti), tutti)
  // The «unread» switch: in the second row, there also at zero; it lists the unread ones only, all of them.
  const filtro = (x: any, letti: any, altro = {}) => V.recenti(x, 9000, { letti, nuovi: true, ...altro }) as string
  const righe = (h: string) => [...h.matchAll(/data-k="chat:([^"]+)"/g)].map((x) => x[1])
  const file = (h: string) => [...h.matchAll(/<div class="filtri legenda[^>]*>(.*?)<\/div>/g)].map((x) => [...x[1].matchAll(/data-(filtro-fonte|solo-nuovi|filtro-tipo)="([^"]*)"[^>]*aria-pressed="(\w+)"/g)].map((y) => y.slice(1).join(' ')))
  const prima3 = (quale: string) => ['', 'chat', 'agenti'].map((id) => `filtro-fonte ${id} ${id === quale}`)
  assert.deepEqual(file(html), [prima3(''), ['solo-nuovi 1 false', 'filtro-tipo status false']])
  assert.deepEqual(file(filtro(dopo, partito)), [prima3(''), ['solo-nuovi  true', 'filtro-tipo status false']])
  assert.deepEqual(file(filtro(dopo, partito, { fonte: 'chat' })), [prima3('chat'), ['solo-nuovi  true']])
  assert.deepEqual(file(filtro(dopo, partito, { fonte: 'agenti' })), [prima3('agenti'), ['filtro-tipo status false']])
  assert.deepEqual(file(filtro(dopo, partito, { tipo: 'status' })), [prima3('agenti'), ['filtro-tipo  true']])
  assert.deepEqual(file(filtro(q([c('a', 2000)]), tutti, { fonte: 'agenti' })), [prima3('agenti')])
  assert.match(html, /aria-pressed="false"><i class="tondo"><\/i>unread <b>2<\/b>/)
  // Among the agents it does nothing: their mail is all there.
  assert.equal(filtro(dopo, partito, { fonte: 'agenti' }), V.recenti(dopo, 9000, { letti: partito, fonte: 'agenti' }))
  assert.deepEqual(righe(filtro(dopo, partito, { fonte: 'chat' })), ['f', 'a'])
  assert.deepEqual([righe(filtro(dopo, partito)), righe(filtro(dopo, riaperto))], [['f', 'a'], ['f']])
  assert.ok(!filtro(dopo, partito).includes('class="niente"'))
  assert.ok(filtro(dopo, tutti).includes('unread <b>0</b>') && filtro(dopo, tutti).includes('No unread messages') && !filtro(dopo, tutti).includes('<li'))
  const venti = q(Array.from({ length: 20 }, (_, i) => c('v' + i, 5000 + i)))
  assert.deepEqual([righe(filtro(venti, partito)).length, filtro(venti, partito).includes('data-tutti')], [20, false])
  // What an earlier version kept about mail is dropped, and breaks nothing.
  assert.deepEqual(V.lettiDa({ da: 1005, voci: { 'p:2': 2400, 'c:a': 2000 } }), { da: 1005, voci: { 'c:a': 2000 } })
  assert.equal(V.nonLetti(dopo, { da: 1005, voci: { 'p:2': 2400, 'c:a': 2000 } }), 1)
  // It never grows past 500, and what falls out stays read. No text is ever kept.
  const tante = q(Array.from({ length: 700 }, (_, i) => c('n' + i, 5000 + i))), pieno = V.segnaTutti(tante, tutti)
  assert.equal(Object.keys(pieno.voci).length, 500)
  assert.equal(V.nonLetti(tante, pieno), 0)
  assert.ok(!/SECRET/.test(JSON.stringify([dati, pieno, tutti, scritto])))
  for (const rotto of [null, 'x', [], { da: 'x', voci: [] }, { da: -1, voci: { 'c:a': 'x', altro: 3 } }]) assert.deepEqual(V.lettiDa(rotto), { da: null, voci: {} })
})

test('mail between agents looks like a record: no state colour, nothing to click, and one line that says so among the agents', async () => {
  const V = await leViste(), dove: string = '../panel/testi.js', T = (await import(dove)) as any
  const m = (tipo: string, i: number) => ({ id: 'm' + i, tipo, da: { nome: 'w', ruolo: 'worker' }, a: { nome: 'x', ruolo: 'bot' }, oggetto: 'Subject', primaRiga: 'line', quando: NOW - i })
  const q = { ...(quadro() as any), messaggi: ['handoff', 'question', 'status', 'worker_done', 'escalation', 'other'].map(m) }
  for (const [lingua, nota] of [['en', 'nothing for you to do'], ['zh-TW', '機器人之間的往來紀錄，只能看，不用你處理']]) {
    T.impostaLingua(lingua)
    try {
      const agenti = V.recenti(q, NOW, { fonte: 'agenti' }) as string, righe = [...agenti.matchAll(/<li[^>]*>.*?<\/li>/gs)].map((x) => x[0])
      assert.equal(righe.length, 6)
      for (const r of righe) assert.ok(r.startsWith('<li class="registro">') && !/\bc-|<button|data-(apri|nessuno|vai|k)=?/.test(r), r)
      const tipi = [...agenti.matchAll(/<button[^>]*data-filtro-tipo[^>]*>/g)].map((x) => x[0])
      assert.ok(tipi.length === 5 && tipi.every((x) => !x.includes('class=')))
      // Once, above the list, and only where the list is mail alone.
      assert.ok(agenti.split(nota).length === 2 && agenti.indexOf(nota) < agenti.indexOf('<ul class="posta">'))
      assert.equal((V.recenti(q, NOW, { tipo: 'question' }) as string).split(nota).length, 2)
      for (const vista of [{}, { fonte: 'chat' }]) assert.ok(!(V.recenti(q, NOW, { ...vista, tutti: true }) as string).includes(nota))
      assert.ok(!(V.recenti({ ...q, messaggi: [] }, NOW, { fonte: 'agenti' }) as string).includes(nota))
    } finally {
      T.impostaLingua('en')
    }
  }
  // The conversations keep their button and their colour.
  const chat = V.recenti(q, NOW, { fonte: 'chat' }) as string
  assert.ok(/<li class="conv[^>]*><button type="button" class="conv-r"/.test(chat) && /class="chi taglia c-/.test(chat) && !chat.includes('registro'))
})

test('fresh install: the worker sets the unread starting point once, and neither a panel nor a later round moves it', async () => {
  const V = await leViste()
  const avvio = async (iniziali: Record<string, any>, muta = false) => {
    const f = finte(), dati = structuredClone(iniziali), scritti: any[] = []
    const st = { ora: NOW, muta, rotto: false, leggeMale: false, f, dati, scritti, primaDiScrivere: () => {} }
    const lancia = f.dip.lancia
    f.dip.adesso = () => st.ora
    f.dip.lancia = async (...a) => { if (st.muta) throw new Error('mute'); return lancia(...a) }
    const storage = {
      get: async (k: string) => { if (st.leggeMale && k === 'letti') throw new Error('storage down'); return structuredClone(dati[k] ?? null) },
      set: async (k: string, x: any) => { if (k === 'letti') { if (st.rotto) throw new Error('storage down'); scritti.push(structuredClone(x)) } dati[k] = structuredClone(x) },
      delete: async (k: string) => void delete dati[k]
    }
    const host = mockHost({ results: { 'workspace.list': { workspaces: [], truncated: false }, 'notifications.show': { delivered: true }, 'statusBar.update': { ok: true } } })
    const worker = await mountWorker({ default: (orca: any) => avvia(Object.create(orca, { storage: { value: storage } }), f.dip), deactivate }, { host, events: ['agent.status.changed', 'workspace.changed', 'workspace.created', 'workspace.removed'], commands: COMANDI_MANIFEST })
    attivo = worker
    return { ...st, st, giro: async () => (await checked(worker).request('regia.aggiorna')) as any, chiudi: () => worker.deactivate() }
  }
  // The CLI is silent: nothing is decided. It answers: the starting point is stored, with the panel never opened.
  const a = await avvio({}, true)
  await a.giro()
  assert.deepEqual(a.scritti, [])
  a.st.muta = false
  const q = await a.giro(), { da } = a.dati.letti
  assert.ok(da >= NOW)
  assert.deepEqual([a.scritti, V.nonLetti(q, a.dati.letti)], [[{ da, voci: {} }], 0])
  // An answer that arrives before the first opening is unread, also for the panel that opens then.
  const c = { ...q.conversazioni[0], id: 'nuova', quando: da + 10, inCorso: false, risposta: 'x' }
  const poi = { ...q, quando: da + 5000, conversazioni: [c] }
  assert.equal(V.nonLetti(poi, V.lettiAlGiro(poi, V.lettiDa(a.dati.letti))), 1)
  // Almost together: a panel that had read an empty register decides nothing, and if it writes a click over the
  // starting point, the next round puts back the same one, not a later one, and keeps the click.
  const vecchio = V.lettiDa(null)
  assert.equal(V.lettiAlGiro(poi, vecchio), vecchio)
  a.dati.letti = { da: null, voci: { 'c:a': 7 } }
  a.st.ora = NOW + 60_000
  await a.giro()
  assert.deepEqual(a.dati.letti, { da, voci: { 'c:a': 7 } })
  await a.giro()
  assert.equal(a.scritti.length, 2)
  await a.chiudi()
  // A write that fails is tried again with the same starting point; a read that fails writes nothing.
  const b = await avvio({})
  b.st.rotto = true
  await b.giro()
  assert.deepEqual(b.scritti, [])
  b.st.rotto = false
  b.st.ora = NOW + 60_000
  await b.giro()
  assert.deepEqual(b.scritti, [{ da, voci: {} }])
  await b.chiudi()
  const d = await avvio({ letti: { da: 5, voci: { 'c:a': 7 } } })
  d.st.leggeMale = true
  await d.giro()
  d.st.leggeMale = false
  // Who already has a starting point: the worker writes nothing.
  await d.giro()
  assert.deepEqual([d.scritti, d.dati.letti], [[], { da: 5, voci: { 'c:a': 7 } }])
})

/** A chat of Uno as `bot chats` gives it, and its agent as `worktree ps` does, with what Orca says of it. */
const chatVista = (quando: number) => [{ id: S1, title: 'Home', home: true, lastActivityAt: quando, lastAsked: 'a', lastSaid: 'b' }]
const inOrca = (quando: number, unread: boolean, state = 'done', altro: object = {}) => [agenteGrezzo(S1, state, { stateStartedAt: quando, prompt: 'a', lastAssistantMessage: 'b', activity: { listed: true, status: state, unread, sortAt: quando, title: 'Home' }, ...altro })]

test('a chat opened in Orca is read here too: in the Overview, in its filter, at the bottom and in the status bar', async () => {
  const V = await leViste(), T1 = NOW - 5 * MIN, letti = { da: NOW - 60 * MIN, voci: {} }
  const q = (casa: object[], quando = T1) => quadroDi(cliDiUnBot({ chat: chatVista(quando), casa }))
  const numeri = (x: any, l: any = letti) => {
    const pan = V.panoramica(x, NOW, { letti: l })
    return [V.nonLetti(x, l), Number(/data-vai="recenti"[^>]*>(\d+) unread</.exec(V.piede(x, NOW, l))?.[1] ?? 0), Number(/class="nuovi">(\d+) unread</.exec(pan)?.[1] ?? 0), Number(/data-solo-nuovi=.*?<b>(\d+)<\/b>/.exec(pan)?.[1] ?? 0), pan.split('class="punto"').length - 1]
  }
  assert.deepEqual(numeri(q(inOrca(T1, true))), [1, 1, 1, 1, 1])
  assert.deepEqual(numeri(q(inOrca(T1, false))), [0, 0, 0, 0, 0])
  // While it answers nothing is said: neither unread nor read.
  assert.equal(q(inOrca(T1, false, 'working')).conversazioni[0].vistaFino, undefined)
  // Read here, by a click or all at once, while Orca still says unread: it stays read.
  const daLeggere = q(inOrca(T1, true))
  for (const l of [V.segnaLetti(letti, [['c:' + S1, T1]]), V.segnaTutti(daLeggere, letti)]) {
    assert.equal(V.nonLetti(daLeggere, l), 0)
    assert.equal(V.nonLetti(daLeggere, V.lettiAlGiro(daLeggere, l)), 0)
  }
  // Kept: the chat leaves `worktree ps`, and it is still read.
  const tenuti = V.lettiAlGiro(q(inOrca(T1, false)), letti)
  assert.deepEqual(tenuti, { da: letti.da, voci: { ['c:' + S1]: T1 } })
  assert.equal(V.nonLetti(q([]), letti), 1)
  assert.equal(V.nonLetti(q([]), tenuti), 0)
  // Before the starting point is set nothing is written.
  const vuoto = V.lettiDa(null)
  assert.equal(V.segnaVisteInOrca(q(inOrca(T1, false)), vuoto), vuoto)
})

test('a new answer after a look in Orca is unread, whichever of the two lists is late', async () => {
  const V = await leViste(), T1 = NOW - 5 * MIN, T2 = NOW - MIN, letti = { da: NOW - 60 * MIN, voci: {} }
  const conta = (quando: number, casa: object[]) => {
    const q = quadroDi(cliDiUnBot({ chat: chatVista(quando), casa })), dopo = V.lettiAlGiro(q, letti)
    return [V.nonLetti(q, letti), V.nonLetti(q, dopo), V.nonLetti(quadroDi(cliDiUnBot({ chat: chatVista(T2), casa: inOrca(T2, true) })), dopo)]
  }
  // `bot chats` already has the new answer, `worktree ps` still speaks of the one before.
  assert.deepEqual(conta(T2, inOrca(T1, false)), [1, 1, 1])
  // `worktree ps` has the new answer but Orca judged the one before (`sortAt`).
  assert.deepEqual(conta(T1, inOrca(T2, false, 'done', { activity: { listed: true, unread: false, sortAt: T1 } })), [1, 1, 1])
  // Read, then a new one.
  assert.deepEqual(conta(T1, inOrca(T1, false)), [0, 0, 1])
  // And read again in Orca.
  assert.deepEqual(conta(T2, inOrca(T2, false)), [0, 0, 0])
})

test('an Orca that does not say what is unread, or does not answer, changes nothing', async () => {
  const V = await leViste(), T1 = NOW - 5 * MIN, letti = { da: NOW - 60 * MIN, voci: {} }
  for (const activity of [undefined, null, {}, { listed: false }, { listed: true, unread: null }, { unread: 'false' }]) {
    const q = quadroDi(cliDiUnBot({ chat: chatVista(T1), casa: inOrca(T1, false, 'done', { activity }) }))
    assert.equal('vistaFino' in q.conversazioni[0], false)
    assert.equal(V.nonLetti(q, letti), 1)
    assert.equal(V.lettiAlGiro(q, letti), letti)
  }
  // `worktree ps` failed: no agents at all.
  const g = cliDiUnBot({ chat: chatVista(T1) })
  delete g.schede
  const q = quadroDi(g)
  assert.deepEqual([V.nonLetti(q, letti), V.lettiAlGiro(q, letti) === letti], [1, true])
})

test('worker: with the panel closed, what was read in Orca leaves the status bar and is kept; with it open the panel keeps it', async () => {
  const f = finte(), ps = f.cli['worktree ps --limit 300'], dati: Record<string, any> = { letti: { da: 1, voci: {} } }, scritti: any[] = []
  let ora = NOW, rotto = false
  f.dip.adesso = () => ora
  const storage = {
    get: async (k: string) => { if (rotto && k === 'letti') throw new Error('storage down'); return structuredClone(dati[k] ?? null) },
    set: async (k: string, x: any) => { if (k === 'letti') scritti.push(structuredClone(x)); dati[k] = structuredClone(x) },
    delete: async (k: string) => void delete dati[k]
  }
  const host = mockHost({ results: { 'workspace.list': { workspaces: [], truncated: false }, 'notifications.show': { delivered: true }, 'statusBar.update': { ok: true } } })
  const worker = await mountWorker({ default: (orca: any) => avvia(Object.create(orca, { storage: { value: storage } }), f.dip), deactivate }, { host, events: ['agent.status.changed', 'workspace.changed', 'workspace.created', 'workspace.removed'], commands: COMANDI_MANIFEST })
  attivo = worker
  const q = (await checked(worker).request('regia.aggiorna')) as any
  const nBarra = () => Number(/(\d+) unread/.exec((host.callsOf('statusBar.update').at(-1) as any).text)?.[1] ?? 0)
  const prima = nBarra()
  // Orca now says that one answer was read.
  const V = await leViste(), da = V.daLeggere(q, dati.letti).map(([k]: any) => k.slice(2))
  const a = ps.worktrees.flatMap((w: any) => w.agents ?? []).find((g: any) => g.state === 'done' && da.includes(String(g.orcaSessionId ?? g.address).replace('orca_session_id:', '')))
  assert.ok(a)
  const id = String(a.orcaSessionId ?? a.address).replace('orca_session_id:', ''), quando = q.conversazioni.find((c: any) => c.id === id).quando
  Object.assign(a, { stateStartedAt: quando, activity: { listed: true, unread: false, sortAt: quando } })
  const giro = async () => { f.timer.at(-1)!.fn(); await new Promise((r) => setTimeout(r, 60)) }
  ora += 5000
  await giro()
  assert.deepEqual([nBarra(), scritti], [prima - 1, []])
  // The panel is closed. A register that cannot be read is not written over.
  ora += 60_000
  rotto = true
  await giro()
  assert.deepEqual(scritti, [])
  rotto = false
  ora += 60_000
  await giro()
  assert.deepEqual(scritti, [{ da: 1, voci: { ['c:' + id]: quando } }])
  // Closed in Orca: gone from the list, still read, and nothing is written again.
  for (const w of ps.worktrees) w.agents = (w.agents ?? []).filter((g: any) => g !== a)
  ora += 60_000
  await giro()
  assert.deepEqual([nBarra(), scritti.length], [prima - 1, 1])
})

test('no bots: the Overview says to create one; with the CLI silent the Office says it cannot read, not that there are none', async () => {
  const V = await leViste(), dove: string = '../panel/testi.js', T = (await import(dove)) as any
  const vuoto = { ...(quadro() as any), bot: [], botInArrivo: [], progetti: [], conversazioni: [], messaggi: [] }
  const muto = { ...vuoto, fonti: { ...vuoto.fonti, cli: { ...vuoto.fonti.cli, ok: false } } }
  for (const [lingua, guida, nessuno, zitta] of [['en', 'create one in Orca first', /No bots: |No agents to show/, 'The Orca CLI is not answering: the '], ['zh-TW', '先在 Orca 建立一個', /沒有機器人：|沒有可顯示的代理程式/, 'Orca CLI 沒有回應：恢復後，']] as const) {
    T.impostaLingua(lingua)
    try {
      assert.ok(V.panoramica(vuoto, NOW).includes(guida))
      assert.ok(!V.panoramica(muto, NOW).includes(guida) && !V.panoramica(quadro() as any, NOW).includes(guida))
      for (const f of [(q: any) => V.ufficio(q, NOW, {}), (q: any) => V.ufficio(q, NOW, { lista: '1' })]) {
        assert.match(f(vuoto), nessuno)
        assert.ok(f(muto).includes(zitta) && !nessuno.test(f(muto)), f(muto).slice(-300))
      }
    } finally {
      T.impostaLingua('en')
    }
  }
})

test('the unread count is one: status bar, line at the bottom and Overview; it goes down at once, and changes neither colour nor notifications', async () => {
  const V = await leViste()
  // A plugin storage that tells its listeners, as Orca's does when the panel writes.
  const conta = async (iniziali: Record<string, unknown>) => {
    const f = finte(), dati = structuredClone(iniziali), ascolta: ((c: { key: string }) => void)[] = []
    const storage = { get: async (k: string) => structuredClone(dati[k] ?? null), set: async (k: string, x: unknown) => void (dati[k] = structuredClone(x)), delete: async (k: string) => void delete dati[k], onDidChange: (fn: any) => (ascolta.push(fn), { dispose() {} }) }
    const host = mockHost({ results: { 'workspace.list': { workspaces: [], truncated: false }, 'notifications.show': { delivered: true }, 'statusBar.update': { ok: true } } })
    const worker = await mountWorker({ default: (orca: any) => avvia(Object.create(orca, { storage: { value: storage } }), f.dip), deactivate }, { host, events: ['agent.status.changed', 'workspace.changed', 'workspace.created', 'workspace.removed'], commands: COMANDI_MANIFEST })
    attivo = worker
    const q = (await checked(worker).request('regia.aggiorna')) as any
    const scrivi = async (letti: unknown) => {
      dati.letti = letti
      for (const fn of ascolta) fn({ key: 'letti' })
      await new Promise((ok) => setTimeout(ok, 20))
    }
    return { q, scrivi, worker, barra: () => host.callsOf('statusBar.update').at(-1) as any, avvisi: () => host.callsOf('notifications.show') }
  }
  for (const [lingua, dice] of [['en', (n: number) => `${n} unread`], ['zh-TW', (n: number) => `${n} 則未讀`]] as const) {
    // Before the panel has ever been opened there is no starting point: nothing is unread.
    const senza = await conta({ 'lingua.orca': lingua })
    assert.ok(!/unread|未讀/.test(senza.barra().text))
    const voce = senza.barra(), avvisi = senza.avvisi()
    await senza.worker.deactivate()
    const inizio = { da: 1, voci: {} }, a = await conta({ 'lingua.orca': lingua, letti: inizio }), n = V.nonLetti(a.q, inizio)
    assert.ok(n >= 1, String(n))
    // Last in the text; the rest, colour included, is as it was, and so are the notifications.
    assert.deepEqual(a.barra(), { ...voce, text: `${voce.text} · ${dice(n)}` })
    assert.deepEqual(a.avvisi(), avvisi)
    const uguali = (letti: any, quanti: number) => {
      const piede = V.piede(a.q, NOW, letti), pan = V.panoramica(a.q, NOW, { letti })
      assert.equal(/data-vai="recenti"[^>]*>(\d+) unread</.exec(piede)?.[1] ?? '0', String(quanti))
      assert.equal(/class="nuovi">(\d+) unread</.exec(pan)?.[1] ?? '0', String(quanti))
      assert.equal(/data-solo-nuovi=.*?<b>(\d+)<\/b>/.exec(pan)?.[1], String(quanti))
      assert.equal(a.barra().text, quanti ? `${voce.text} · ${dice(quanti)}` : voce.text)
    }
    uguali(inizio, n)
    // One message clicked in the panel, then all of them: no new round is needed.
    const uno = V.segnaLetti(inizio, [V.daLeggere(a.q, inizio)[0]])
    await a.scrivi(uno)
    uguali(uno, n - 1)
    const tutti = V.segnaTutti(a.q, uno)
    await a.scrivi(tutti)
    uguali(tutti, 0)
    assert.equal(a.barra().tone, voce.tone)
    assert.deepEqual(a.avvisi(), avvisi)
    await a.worker.deactivate()
  }
  // The line at the bottom: errors, unread, agents, working. What waits for a decision is not there, nor how long it has waited.
  const conto = quadro() as any, sano = { ...conto, progetti: [], bot: conto.bot.map((b: any) => ({ ...b, errori: 0, figli: [] })) }
  const fermo = { ...sano, bot: sano.bot.map((b: any, i: number) => (i ? b : { ...b, errori: 1 })), sollecito: { dal: NOW - 60 * MIN, chi: 'x', titolo: 'y' } }
  assert.ok(conto.coda.decidi.length > 0)
  const testo = (x: any, letti?: any) => V.piede(x, NOW, letti).replace(/<[^>]*>/g, ''), nuovi = { da: 1, voci: {} }, quanti = V.nonLetti(conto, nuovi)
  assert.equal(testo(sano), '0 agents · 0 working')
  assert.equal(testo(sano, nuovi), `${quanti} unread · 0 agents · 0 working`)
  assert.equal(testo(fermo), '✗ 1 error · 0 agents · 0 working')
  assert.equal(testo(fermo, nuovi), `✗ 1 error · ${quanti} unread · 0 agents · 0 working`)
  assert.equal(testo({ ...fermo, coda: { ...fermo.coda, decidi: [], oggi: 0 } }), testo(fermo))
  for (const x of [conto, fermo]) assert.ok(!/data-vai="coda"|tardi|to decide|waiting/.test(V.piede(x, NOW, nuovi)))
  // Red and amber stay what they were.
  for (const tone of ['danger', 'warning', 'neutral']) assert.deepEqual(conNonLetti({ text: 'Regia Office', tone }, 2, 'en'), { text: 'Regia Office · 2 unread', tone })
  assert.ok(V.panoramica(quadro(), NOW, {}).includes('<h2 id="recenti"'))
})

test('the recent messages are in the Overview under the diagram, the Office is only its rooms, and Flows is gone; no scoreboard, no squares, no bright light', async () => {
  const V = await import('../panel/viste.js')
  const q = quadro() as any
  for (const vista of [{}, { fonte: 'chat' }, { fonte: 'agenti', tutti: true }]) {
    const elenco = V.recenti(q, NOW, vista)
    const pan = V.panoramica(q, NOW, vista)
    assert.ok(elenco.includes('data-filtro-fonte="chat"') && pan.indexOf(elenco) > pan.indexOf('class="diagramma'))
    assert.ok(pan.includes('class="diagramma') && !/data-schede-bot|class="bots"/.test(pan))
  }
  // The Office has nothing about the bots under its rooms: as a map, as a list, filtered, with bots to come and teams.
  const conTeam = { ...q, botInArrivo: ['Quill'], team: [{ nome: 'One', bot: q.bot.slice(0, 2).map((b: any) => b.nome) }, { nome: 'Two', bot: q.bot.slice(2).map((b: any) => b.nome) }] }
  for (const x of [q, conTeam]) for (const vista of [{}, { lista: true }, { stato: 'errore' }]) {
    const uff = V.ufficio(x, NOW, vista)
    assert.ok(uff.includes('data-ufficio-lista') && !/What the bots are doing|class="bots"|data-bot="|data-schede?-bot|<table|class="breve/.test(uff))
    assert.ok(!uff.includes('data-filtro-fonte'))
  }
  assert.deepEqual(V.schede({ ...q, fonti: { ...q.fonti, motore: { ...q.fonti.motore, spento: true } } }).map((x: any) => x[0]).filter((id: string) => id !== 'contesto'), ['panoramica', 'coda', 'ufficio', 'todo', 'automazioni'])
  assert.equal((V as any).flussi, undefined)
  // In the panel: no view by that name (an unknown one is the Overview).
  const regia = readFileSync(new URL('../panel/regia.js', import.meta.url), 'utf8')
  assert.ok(!/flussi:/.test(regia) && regia.includes("d.vista in VISTE ? d.vista : 'panoramica'"))
  assert.ok(!V.panoramica(q, NOW, {}).includes('id="coda"') && V.coda(q, NOW, {}).includes('id="decidi"'))
  assert.equal((V as any).tabellone, undefined)
  // Workers have a card on a wire; only sub-agents hang under a bot, as dots.
  const conFigli = { ...q, bot: q.bot.map((b: any, i: number) => (i ? b : { ...b, figli: [{ chiave: 'w', nome: 'W', tipo: 'worker', stato: 'lavoro' }, { chiave: 's', nome: 'S', tipo: 'sub', stato: 'lavoro' }] })) }
  const d = V.diagramma(conFigli, NOW)
  assert.equal((d.match(/<circle class="pip"/g) || []).length, 2)
  assert.ok(!/<rect class="pip"|class="luce"|agent started by a bot/.test(d) && d.includes('class="trattini"') && d.includes('sub-agent'))
})

test('without the chat that started it, a worker is found by the dispatch of an open item; a dispatch that ended finds nobody', () => {
  const item = [{ uid: 'i1', number: 1, title: 'Cart', status: 'in_progress', links: [{ ref: 'ctx_1', title: 'Fix the cart', state: 'working' }] }]
  const riga = (altro: object = {}) => ({ operai: [{ dispatchId: 'ctx_1', terminal: 'structworker_x', state: 'ready', terminalState: 'active', workspace: 'shop::/code/shop', agent: 'claude/x', ...altro }] })
  const schede = [progetto([agenteGrezzo(W1, 'working', { taskTitle: 'Fix the cart' }), agenteGrezzo(W2, 'working', { conversationName: 'By hand' })])]
  const di = (altro?: object) => normaCli(cliDiUnBot({ item, schede, altro: riga(altro) }), HOME).bot[0].worker.flatMap((w) => w.agenti.map((a) => a.titolo))
  assert.deepEqual(di(), ['Fix the cart'])
  assert.deepEqual(di({ terminalState: 'released', state: 'succeeded' }), [])
})

test('a bot is working when any of its chats is, whatever the order; a chat that waits shows as waiting, and both together', async () => {
  const V = await import('../panel/viste.js')
  const stato = (...casa: object[]) => V.flusso(quadroDi(cliDiUnBot({ casa })), NOW).bot[0].stato
  assert.deepEqual(stato(agenteGrezzo(S1, 'done'), agenteGrezzo(S2, 'working')), ['lavoro', 'working'])
  assert.deepEqual(stato(agenteGrezzo(S1, 'done'), agenteGrezzo(S2, 'done')), ['fermo', 'listening'])
  assert.deepEqual(stato(agenteGrezzo(S1, 'working'), agenteGrezzo(S2, 'waiting')), ['aspetta', '1 waiting on you', 'working'])
})

test('with no queue bot the lines go from you straight to each bot, and the Queue and the Office have none', async () => {
  const V = await import('../panel/viste.js')
  const fili = (html: string, k: string) => (html.match(new RegExp(`class="flusso mosso ${k} `, 'g')) ?? []).length
  const con = (stato: string) => V.diagramma(quadroDi(cliDiUnBot({ casa: [agenteGrezzo(S1, stato)] })), NOW)
  // Each drawn twice: the narrow and the wide cut.
  assert.deepEqual([fili(con('done'), 'vivo'), fili(con('working'), 'vivo'), fili(con('waiting'), 'aspetta'), fili(con('waiting'), 'vivo')], [0, 2, 2, 0])
  const html = con('done')
  for (const pezzo of ['YOU ↔ Uno', 'YOU ↔ Due', 'data-vai="coda"', 'data-vista="ufficio"', 'Lines go straight from you']) assert.ok(html.includes(pezzo), pezzo)
  for (const pezzo of ['YOU → Queue', 'YOU → Office', 'Queue ↔']) assert.ok(!html.includes(pezzo), pezzo)
  // Two teams make no tree here; with a queue bot everything is as before.
  const q = quadro() as any
  const team = [{ id: 't1', nome: 'A', bot: [q.bot[0].id], origine: 'auto' }, { id: 't2', nome: 'B', bot: q.bot.slice(1).map((b: any) => b.id), origine: 'auto' }]
  assert.ok(!V.diagramma({ ...q, team }, NOW).includes('con-albero'))
  const capo = V.diagramma(quadro({ codaBot: 'Atlas' }), NOW)
  assert.ok(capo.includes('Atlas ↔ Pixel') && capo.includes('keeps an eye on') && !capo.includes('Lines go straight') && !capo.includes('scorciatoia'))
})

test('the recent messages: the open chats of the bots and the mail between agents, newest first; «you» only when Orca says a person asked', async () => {
  const V = await import('../panel/viste.js')
  const g = cliDiUnBot({
    casa: [agenteGrezzo(S1, 'done', { stateStartedAt: NOW - 2 * MIN, botLatestRequest: { from: 'person', text: 'my <last> ask' }, lastAssistantMessage: 'the answer' }), agenteGrezzo(S2, 'working', { botLatestRequest: { from: 'automation', text: null } })],
    chat: [
      { id: S1, title: 'Home', home: true, lastActivityAt: NOW - 2 * MIN, lastAsked: '──── From: STRUCTWORKER_X (structworker_x) (worker_done) ──── Subject: Done', lastSaid: 'old' },
      { id: S2, title: 'Hook', lastActivityAt: NOW - 3 * MIN, lastAsked: 'from a webhook', lastSaid: null },
      { id: 'c3', title: 'Mail', lastActivityAt: NOW - 4 * MIN, lastAsked: `──── From: ORCA_SESSION_ID:X (orca_session_id:${S3}) (question) ──── Subject: Hello`, lastSaid: 'hi' },
      { id: 'c4', title: 'Old one', lastActivityAt: NOW - 50 * MIN, lastAsked: 'who knows', lastSaid: 'nobody' },
      { id: 'c5', title: 'Gone', closed: true, lastActivityAt: NOW, lastAsked: 'x', lastSaid: 'y' },
      { id: 'c6', title: null, lastActivityAt: NOW, lastAsked: null, lastSaid: null }
    ],
    altro: { posta: [{ id: 'm1', type: 'handoff', from_handle: 'orca_session_id:' + S1, to_handle: 'orca_session_id:' + S3, subject: 'Take this', body: 'please', created_at: new Date(NOW - 10 * MIN).toISOString() }] }
  })
  // The chat of the other bot is known by its name only once its bot has been read, whatever the order.
  g.bots.reverse()
  const q = quadroDi(g)
  const sue = q.conversazioni.filter((c: any) => c.nome === 'Uno')
  assert.deepEqual(sue.map((c: any) => [c.titolo, c.origine, c.daNome, c.richiesta, c.risposta]), [['Hook', 'automazione', undefined, '', ''], ['Home', 'persona', undefined, 'my <last> ask', 'the answer'], ['Mail', 'bot', 'Due', 'Hello', 'hi'], ['Old one', 'ignota', undefined, 'who knows', 'nobody']])
  // They are not mail: neither the messages of today nor the teams see them.
  assert.equal(q.messaggi.length, 1)
  const html = V.panoramica(q, NOW, {})
  const posti = ['· Hook', '· Home', '· Mail', 'Take this', '· Old one'].map((t) => html.indexOf(t))
  assert.ok(posti.every((p, i) => p > 0 && (!i || p > posti[i - 1])), posti.join())
  assert.equal((html.match(/class="conv mia"/g) ?? []).length, 1)
  assert.ok(html.includes('my &lt;last&gt; ask') && html.includes('unknown sender') && html.includes('Uno is answering'))
  assert.ok(html.includes(`&quot;chat&quot;:&quot;${S1}&quot;`) && html.includes('&quot;chat&quot;:&quot;c4&quot;'))
  const soloChat = V.panoramica(q, NOW, { fonte: 'chat' }), soloAgenti = V.panoramica(q, NOW, { fonte: 'agenti' }), tipo = V.panoramica(q, NOW, { tipo: 'handoff' })
  assert.ok(soloChat.includes('· Home') && !soloChat.includes('Take this') && !soloChat.includes('data-filtro-tipo'))
  for (const x of [soloAgenti, tipo]) assert.ok(!x.includes('· Home') && x.includes('Take this') && x.includes('data-filtro-tipo'))
})

test('the names in the mail: from closed items too, then from the chat that started the sender, then from who answered', () => {
  const msg = (id: string, from: string, to: string, altro: object = {}) => ({ id, type: 'status', from_handle: from, to_handle: to, subject: id, body: '', created_at: new Date(NOW).toISOString(), ...altro })
  const tutti = [{ uid: 'i9', number: 9, title: 'The old job', status: 'done', links: [{ ref: 'ctx_old', latest: 'ctx_new', title: 'The new job', state: 'completed' }] }]
  const parte = normaCli(cliDiUnBot({ tutti, schede: [progetto([agenteGrezzo(W1, 'done', { parentPaneKey: riquadro(S3), taskTitle: 'Of the other' })])], altro: { posta: [
    msg('a', 'structworker_1', 'run:r1', { run_id: 'r1', payload: '{"dispatchId":"ctx_old"}' }),
    msg('b', 'run:r1', 'dispatch:ctx_new', { run_id: 'r1' }),
    msg('c', 'structworker_2', 'run:r2', { run_id: 'r2', payload: '{"dispatchId":"ctx_unknown"}', sender_pane_key: riquadro(W1) }),
    msg('d', 'orca_session_id:' + S1, 'run:r3', { run_id: 'r3' }),
    msg('e', 'orca_session_id:' + S3, 'orca_session_id:' + S1, { run_id: 'r3', thread_id: 'd' }),
    msg('f', 'structworker_3', 'run:r4', { run_id: 'r4' })
  ] } }), HOME)
  assert.deepEqual(parte.messaggi.map((m) => [m.da.nome, m.a.nome]), [['The old job', 'Uno'], ['Uno', 'The new job'], ['Of the other', 'Due'], ['Uno', 'Due'], ['Due', 'Uno'], ['worker', 'coordinator']])
  // The closed items stay out of the queue.
  assert.deepEqual(parte.bot.map((b) => b.item.length), [0, 0])
})

// ---------- the automations ----------

const U = (n: number) => `99999999-0000-4000-8000-00000000000${n}`
const SEGRETO = 'PROMPT-SECRET send the token sk-live-0123456789abcdef to the customer', EVENTO = 'EVENT-SECRET the customer wrote their phone number'
/** Every shape `automations list` gives: a webhook, two cron schedules, a one-time reminder, a disabled one, one without a bot. */
const cinque = () => [
  { id: U(1), name: 'Hook', prompt: SEGRETO, enabled: true, bot: { botId: B1, runsIn: 'chat', chat: { sessionId: S2, title: 'Side' } }, on: [{ id: 'wh', source: 'webhook', event: 'call', where: [{ path: 'body.token', op: 'equals', value: 'FILTER-SECRET' }] }], rrule: null, timezone: 'Asia/Taipei', nextRunAt: null, lastRunAt: NOW - 5 * MIN },
  { id: U(2), name: 'Weekdays', prompt: SEGRETO, enabled: true, bot: { botId: B2, runsIn: 'new' }, rrule: '44 8 * * 1-5', timezone: 'Asia/Taipei', timezoneExplicit: true, nextRunAt: NOW + 60 * MIN, lastRunAt: NOW - 100 * MIN, precheck: { command: 'CHECK-SECRET' } },
  { id: U(3), name: 'Reminder', prompt: SEGRETO, enabled: true, bot: { botId: B2, runsIn: 'chat' }, once: { by: NOW + 30 * MIN }, rrule: null, nextRunAt: null },
  { id: U(4), name: 'Old', prompt: SEGRETO, enabled: false, bot: { botId: B2, runsIn: 'new' }, rrule: 'FREQ=DAILY;BYHOUR=9;BYMINUTE=0', nextRunAt: NOW + 20 * MIN },
  { id: U(5), name: 'Project <b>', prompt: SEGRETO, enabled: true, rrule: '0 9 1,15 * *', workspaceMode: 'new_per_run', nextRunAt: NOW + 9000 * MIN }
]
const corsa = (n: number, status: string, minuti: number, altro: object = {}) => ({ id: 'r' + minuti, automationId: U(n), status, trigger: 'event', startedAt: NOW - minuti * MIN, event: { text: EVENTO }, outputSnapshot: { content: EVENTO }, error: null, ...altro })
const corse = () => [corsa(1, 'completed', 5), corsa(1, 'dispatch_failed', 90, { error: 'Cannot start: https://x.example/?t=abc token=sk-live-0123456789abcdef refused\n' + EVENTO }), corsa(1, 'dispatch_failed', 60 * 24 * 9), corsa(2, 'skipped_needs_interactive_auth', 100)]

test('the automations: how each starts, where it runs, how it went, and nothing of the prompt, the filters or the events', async () => {
  const q = quadroDi(cliDiUnBot({ altro: { automazioni: cinque(), corse: corse() } }))
  const [hook, feriali, vecchia, progetto] = q.automazioni
  assert.deepEqual([hook.eventi, hook.dove, hook.esito, hook.fuso], [[{ fonte: 'webhook', evento: 'call' }], { modo: 'chat', chat: S2, titolo: 'Side' }, { stato: 'riuscita', quando: NOW - 5 * MIN }, undefined])
  assert.deepEqual([hook.guasto.perche, hook.fallite.length], ['spedizione', 2])
  assert.deepEqual([feriali.fuso, feriali.dove, feriali.esito.stato, feriali.esito.perche, feriali.controlloPrima], ['Asia/Taipei', { modo: 'nuova' }, 'fallita', 'accesso', true])
  assert.deepEqual([vecchia.attiva, progetto.botId, progetto.dove.modo], [false, null, 'spazioNuovo'])
  assert.ok(!/SECRET|sk-live|x\.example/.test(JSON.stringify(q)))
})

test('the prompt of an automation does not come in through the chats and the agents it wrote to either', () => {
  const chat = [
    { id: S1, title: 'Home', home: true, lastActivityAt: NOW, lastAsked: SEGRETO + ' ' + EVENTO, lastSaid: 'done' },
    { id: S2, title: 'Side', lastActivityAt: NOW - MIN, lastAsked: 'typed by hand', lastSaid: 'ok' },
    { id: 'c9', title: 'Weekdays run 3', lastActivityAt: NOW - 2 * MIN, lastAsked: EVENTO, lastSaid: 'fine' }
  ]
  const casa = [agenteGrezzo(S1, 'working', { prompt: SEGRETO, botLatestRequest: { from: 'automation', text: SEGRETO } }), agenteGrezzo(S2, 'working', { botLatestRequest: { from: 'automation', text: null }, prompt: EVENTO })]
  const q = quadroDi(cliDiUnBot({ chat, casa, altro: { automazioni: cinque() } }))
  assert.ok(!/SECRET/.test(JSON.stringify(q)))
  assert.deepEqual(q.conversazioni.filter((c: any) => c.nome === 'Uno').map((c: any) => [c.titolo, c.origine, c.daNome, c.richiesta, c.risposta]), [['Home', 'automazione', 'Hook', '', 'done'], ['Side', 'automazione', 'Hook', '', 'ok'], ['Weekdays run 3', 'automazione', 'Weekdays', '', 'fine']])
  // What a person typed is still there, unless the chat is one an automation runs in (Side is the one of Hook).
  const a = quadroDi(cliDiUnBot({ chat: [...chat, { ...chat[1], id: 'c8', title: 'Mine' }], altro: { automazioni: cinque() } }))
  assert.deepEqual(['Side', 'Mine'].map((t) => a.conversazioni.find((c: any) => c.titolo === t).richiesta), ['', 'typed by hand'])
})

test('worker: the runs are read with the list, one that is not among the last is asked alone, once; no prompt in the picture, the log or the storage', async () => {
  const f = finte()
  f.cli['automations list'] = { automations: cinque().map((a: any) => (a.id === U(5) ? { ...a, lastRunAt: NOW - 9000 * MIN } : a)) }
  f.cli['automations runs --limit 100'] = { runs: corse() }
  f.cli[`automations runs --id ${U(5)} --limit 1`] = { runs: [corsa(5, 'completed', 9000)] }
  const { host, worker } = await monta(f)
  const q = await worker.request('regia.aggiorna')
  await worker.request('regia.aggiorna')
  assert.equal(q.automazioni[3].esito.stato, 'riuscita')
  assert.equal(f.lanci.filter((a) => a.includes(U(5))).length, 1)
  // Only read commands about the automations.
  assert.deepEqual([...new Set(f.lanci.filter((a) => a[0] === 'automations').map((a) => a[1]))].sort(), ['list', 'runs'])
  assert.ok(!/SECRET|sk-live/.test(JSON.stringify([q, host])))
  assert.throws(() => argomentiDi('corsa', '--all'))
})

test('a schedule is said in words, in the three languages; one that is not understood stays as it is', async () => {
  const { regola } = await import('../panel/automazioni.js')
  const { impostaLingua } = await import('../panel/testi.js')
  const casi: [string | null, string, string][] = [
    ['44 8 * * 1-5', 'Monday to Friday at 08:44', '週一到週五 08:44'],
    ['49 8 * * 1', 'every Mon at 08:49', '每週一 08:49'],
    ['0 9 1,15 * *', 'on day 1, 15 of the month at 09:00', '每月 1、15 日 09:00'],
    ['0 9,18 * * *', 'every day at 09:00, 18:00', '每天 09:00、18:00'],
    ['*/30 * * * *', 'every 30 minutes', '每 30 分鐘'],
    ['*/10 9-17 * * MON-FRI', 'Monday to Friday every 10 minutes from 09:00 to 17:59', '週一到週五 每 10 分鐘（09:00 到 17:59）'],
    ['15 */2 * * *', 'every 2 hours at :15', '每 2 小時的第 15 分'],
    ['0 8 * * 0,6', 'Saturday and Sunday at 08:00', '每週六、日 08:00'],
    ['0 8 * * 7', 'every Sun at 08:00', '每週日 08:00'],
    ['0 8 1 JAN *', 'on day 1 of the month at 08:00 in Jan', '1 月 每月 1 日 08:00'],
    ['0 8 1 * 1', 'on day 1 of the month or every Mon at 08:00', '每月 1 日或每週一 08:00'],
    ['FREQ=DAILY;BYHOUR=2;BYMINUTE=0', 'every day at 02:00', '每天 02:00'],
    ['FREQ=WEEKLY;BYDAY=MO,WE;BYHOUR=9;BYMINUTE=5', 'every Mon, Wed at 09:05', '每週一、三 09:05'],
    ['FREQ=HOURLY;BYMINUTE=15', 'every hour at :15', '每小時的第 15 分'],
    ['FREQ=MONTHLY;BYMONTHDAY=1', 'custom schedule (FREQ=MONTHLY;BYMONTHDAY=1)', '自訂排程（FREQ=MONTHLY;BYMONTHDAY=1）'],
    ['61 8 * * *', 'custom schedule (61 8 * * *)', '自訂排程（61 8 * * *）'],
    [null, 'on demand', '手動執行']
  ]
  try {
    for (const [r, en, tw] of casi) {
      impostaLingua('en')
      assert.equal(regola(r), en)
      impostaLingua('zh-TW')
      if (r) assert.equal(regola(r), tw)
    }
  } finally {
    impostaLingua('en')
  }
})

test('how many times today: from the next run to midnight, in the time zone of the automation; an event counts for none', async () => {
  const { ancoraOggi } = await import('../panel/automazioni.js')
  const ora = new Date(2026, 5, 10, 12, 0).getTime(), alle = (h: number, m = 0) => new Date(2026, 5, 10, h, m).getTime()
  const a = (regola: string | null, prossima: number | null, altro: object = {}) => ancoraOggi({ attiva: true, regola, prossima, fallite: [], eventi: [], ...altro }, ora)
  assert.equal(a('0 9,18,21 * * *', alle(18)), 2)
  assert.equal(a('*/30 * * * *', alle(12, 30)), 23)
  assert.equal(a('0 9 * * *', alle(9) + 24 * 60 * MIN), 0)
  assert.equal(a(null, null), 0)
  assert.equal(a(null, alle(15), { unaVolta: { entro: alle(15) } }), 1)
  assert.equal(a('0 18 * * *', alle(18), { attiva: false }), 0)
  // 18:00 of here, written in UTC.
  const utc = new Date(alle(18))
  assert.equal(a(`${utc.getUTCMinutes()} ${utc.getUTCHours()} * * *`, alle(18), { fusoOre: 'UTC' }), 1)
})

test('the Automations view: by bot, with a summary; disabled ones last; a clear page when there are none', async () => {
  const V = await import('../panel/viste.js')
  const { automazioni } = await import('../panel/automazioni.js')
  const q = quadroDi(cliDiUnBot({ altro: { automazioni: cinque(), corse: corse() } }))
  const html = automazioni(q, NOW, {})
  const posti = ['>Uno <small', '>Hook<', '>Due <small', '>Weekdays<', '>Old<', '>Without a bot <small', 'Project &lt;b&gt;'].map((t) => html.lastIndexOf(t))
  assert.ok(posti.every((p, i) => p > 0 && (!i || p > posti[i - 1])), posti.join())
  for (const t of ['Webhook: when it is called', 'Monday to Friday at 08:44 (Asia/Taipei)', 'the agent needs you to sign in', 'Orca could not start it', 'has not run yet', 'Latest run', '2 failed', 'plus 1 started by events', 'a new chat each time', `&quot;chat&quot;:&quot;${S2}&quot;`]) assert.ok(html.includes(t), t)
  assert.ok(!html.includes(B1 + '<') && !/undefined|NaN/.test(html))
  assert.ok(!automazioni(q, NOW, { auto: 'accese' }).includes('>Old<') && !automazioni(q, NOW, { auto: 'spente' }).includes('auto-nome">Hook<'))
  assert.deepEqual(V.schede(q).find((x: any) => x[0] === 'automazioni'), ['automazioni', 'Automations', 3, ''])
  // The disabled one has no next run, and no filter is drawn when all are on.
  assert.ok(!automazioni({ ...q, automazioni: q.automazioni.filter((a: any) => a.attiva) }, NOW, {}).includes('data-filtro-auto'))
  assert.ok(automazioni({ ...q, automazioni: [] }, NOW, {}).includes('nothing runs by itself'))
})

test('a one-time wait is not an automation: out of the list and of every number; with nothing else the view is the empty one', async () => {
  const V = await import('../panel/viste.js')
  const { automazioni } = await vistaAutomazioni()
  // `once` is what Orca writes on it, by the clock or while it waits for an event. It is the next to run, the last that ran, and it failed.
  const attesa = { ...cinque()[2], once: { by: NOW + 10 * MIN }, lastRunAt: NOW - MIN }, aEvento = { ...attesa, id: U(6), name: 'Waiter', bot: cinque()[0].bot, on: cinque()[0].on }
  const parte = (lista: object[], corse: object[] = []) => cliDiUnBot({ altro: { automazioni: lista, corse } })
  const guasti = [corsa(3, 'dispatch_failed', 1), corsa(6, 'dispatch_failed', 2)]
  const con = parte([attesa, aEvento, cinque()[1]], [...guasti, corsa(2, 'completed', 100)]), senza = parte([cinque()[1]], [corsa(2, 'completed', 100)])
  const q = quadroDi(con), html = automazioni(q, NOW, {}) as string
  // The same page, to the letter, as with the recurring one alone: list, total, groups and the four boxes.
  assert.equal(html, automazioni(quadroDi(senza), NOW, {}))
  assert.ok(html.includes('Automations <small class="num">1</small>') && html.includes('>Due <small class="num">1</small>') && !html.includes('>Uno <small'))
  assert.deepEqual([...html.matchAll(/<h3 class="auto-nome">([^<]*)</g)].map((m) => m[1]), ['Weekdays'])
  assert.ok(/<dt>Latest run<\/dt><dd><b>Weekdays</.test(html) && html.includes('no failures') && !/Reminder|Waiter/.test(html), html)
  // The number on the tab, the automations of each bot, and the failed runs behind the red mark.
  assert.deepEqual(V.schede(q).find((x: any) => x[0] === 'automazioni'), ['automazioni', 'Automations', 1, ''])
  assert.deepEqual([q.bot.map((b: any) => q.automazioni.filter((a: any) => a.botId === b.id).length), normaCli(con, HOME).giriFalliti], [[0, 1], []])
  // Only one-time ones: nothing runs by itself.
  const vuoto = quadroDi(parte([attesa, aEvento], guasti)), pagina = automazioni(vuoto, NOW, {}) as string
  assert.ok(pagina.includes('nothing runs by itself') && !pagina.includes('auto-somma'))
  assert.equal(V.schede(vuoto).find((x: any) => x[0] === 'automazioni')[2], 0)
  // Their prompt is still recognised, and kept out of the chat it was sent to.
  const chat = [{ id: S1, title: 'Home', home: true, lastActivityAt: NOW, lastAsked: SEGRETO, lastSaid: 'ok' }]
  const letto = quadroDi(cliDiUnBot({ chat, casa: [], altro: { automazioni: [attesa] } }))
  assert.equal(letto.conversazioni[0].origine, 'automazione')
  assert.ok(!/SECRET/.test(JSON.stringify(letto)))
  // The four boxes are two by two at any width.
  assert.ok(readFileSync(new URL('../panel/regia.css', import.meta.url), 'utf8').includes('.auto-somma { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));'))
})

test('the latest run on top of the Automations: the newest of all, with its time and how it went; none has ever run', async () => {
  const { automazioni } = await vistaAutomazioni()
  const riquadro = (corse: object[], cambi: object = {}) => {
    const q = quadroDi(cliDiUnBot({ altro: { automazioni: cinque().map((a) => ({ ...a, lastRunAt: null, ...cambi })), corse } }))
    const html = automazioni(q, NOW, {})
    assert.ok(!/undefined|NaN/.test(html))
    return html.slice(html.indexOf('<dl class="auto-somma">'), html.indexOf('</div>', html.indexOf('<dl class="auto-somma">')))
  }
  // The newest across the bots, the disabled ones too, in whatever order the runs come.
  const buona = riquadro([corsa(1, 'completed', 90), corsa(4, 'completed', 5), corsa(2, 'dispatch_failed', 30)])
  assert.ok(buona.includes('<dt>Latest run</dt>') && buona.includes('<b>Old</b>') && buona.includes('5 min ago') && buona.includes('c-finito vivo">✓'), buona)
  const guasta = riquadro([corsa(1, 'completed', 90), corsa(5, 'dispatch_failed', 30, { error: EVENTO })])
  assert.ok(guasta.includes('<b>Project &lt;b&gt;</b>') && guasta.includes('30 min ago') && guasta.includes('c-errore vivo">✗') && !guasta.includes('SECRET'), guasta)
  assert.ok(riquadro([corsa(5, 'dispatched', 1)]).includes('c-lavoro vivo">/'))
  // Orca knows when it ran and not how it went: the time alone.
  const muta = riquadro([], { lastRunAt: NOW - 7 * MIN })
  assert.ok(muta.includes('7 min ago') && !muta.includes('auto-esito'))
  const mai = riquadro([])
  assert.ok(mai.includes('<b>has not run yet</b>') && !mai.includes('ago') && !mai.includes('auto-esito'), mai)
})

test('the lines beside the wires to three workers do not sit on a wire', async () => {
  const V = await import('../panel/viste.js')
  const item = [{ uid: 'i1', number: 1, title: 'Cart', status: 'in_progress', links: [{ ref: 'ctx_1', title: 'Fix the cart', state: 'working' }] }]
  const con = (n: number) => V.diagramma(quadroDi(cliDiUnBot({ item, schede: [progetto([W1, W2, W3].slice(0, n).map((w) => agenteGrezzo(w, 'working', { parentPaneKey: riquadro(S1), taskTitle: w })))] })), NOW)
  // Between two or three wires there is no room for them in the narrow cut; with one they are beside it.
  const scritta = (html: string) => [...html.matchAll(/<text class="arco-testo[^>]* x="(-?\d+)" y="(\d+)"[^>]*>([^<]*handoff[^<]*)</g)]
  assert.ok(scritta(con(1)).length > 0)
  for (const n of [2, 3]) {
    const html = con(n)
    for (const [stretto, svg] of [[true, html.split('<svg class="largo"')[0]], [false, html.split('<svg class="largo"')[1]]] as const) {
      if (!svg) continue
      for (const m of scritta(svg)) {
        const fine = m[0].includes('text-anchor="end"'), lungo = m[3].length * (stretto ? 5.9 : 6.8), x0 = fine ? Number(m[1]) - lungo : Number(m[1])
        for (const f of svg.matchAll(/M(\d+(?:\.\d+)?) (\d+(?:\.\d+)?) L(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/g)) {
          const [ax, ay, bx, by] = f.slice(1).map(Number), t = (Number(m[2]) - 3 - ay) / (by - ay)
          if (t > 0 && t < 1) assert.ok(ax + (bx - ax) * t < x0 || ax + (bx - ax) * t > x0 + lungo, m[3])
        }
      }
    }
  }
})

test('the prompt of an automation stays out of a chat with no agent alive: short, on more lines, cut short, or known only by the chat it runs in', () => {
  const casi: [string, string, string, object][] = [
    ['short prompt, then the event', 'abcdef123456', 'abcdef123456 PRIVATE_EVENT_TEST', {}],
    ['very short prompt', 'abc', 'abc PRIVATE_EVENT_TEST', {}],
    ['prompt on more lines', 'first line\n\n  second PRIVATE_LINE\nthird', 'first line second PRIVATE_LINE third PRIVATE_EVENT_TEST', {}],
    ['the lines are in the chat, not in the prompt', 'first line second PRIVATE_LINE', 'first line\nsecond PRIVATE_LINE\n\nPRIVATE_EVENT_TEST', {}],
    ['something before the prompt', 'abcdef123456', 'Your owner says:\nabcdef123456 PRIVATE_EVENT_TEST', {}],
    ['the chat keeps only the start', 'PRIVATE_START of a long prompt that goes on and on', 'PRIVATE_START of a lo…', {}],
    ['the chat keeps only a piece from the middle', 'Go on, then read the PRIVATE_FILE in the folder of the customer and answer', 'read the PRIVATE_FILE in the folder', {}],
    ['only the chat of the list says it', 'nothing alike', 'PRIVATE_EVENT_TEST', { bot: { botId: B1, runsIn: 'chat', chat: { sessionId: S2, title: 'Side' } } }]
  ]
  for (const [nome, prompt, lastAsked, altro] of casi) {
    // As the worker does it: the list cut to what is kept, then the picture. No agent is alive in the chat.
    const automazioni = [soloAutomazione({ id: U(1), name: 'Auto', prompt, enabled: true, bot: { botId: B1, runsIn: 'new' }, ...altro })]
    const q = quadroDi(cliDiUnBot({ casa: [], chat: [{ id: S2, title: 'Side', home: true, lastActivityAt: NOW, lastAsked, lastSaid: 'ok' }], altro: { automazioni } }))
    assert.deepEqual(q.conversazioni.map((c: any) => [c.origine, c.daNome, c.richiesta, c.risposta]), [['automazione', 'Auto', '', 'ok']], nome)
    assert.ok(!/PRIVATE|abcdef123456/.test(JSON.stringify(q)), nome)
  }
  // The chat is known only from a run, also of an automation that is gone.
  for (const [id, daNome] of [[U(1), 'Auto'], [U(9), undefined]] as const) {
    const corse = [soloCorsa({ automationId: id, status: 'completed', startedAt: NOW, chatSessionId: S2, event: { text: 'PRIVATE' } })]
    const q = quadroDi(cliDiUnBot({ casa: [], chat: [{ id: S2, title: 'Side', lastActivityAt: NOW, lastAsked: 'PRIVATE_EVENT_TEST', lastSaid: 'ok' }], altro: { corse, automazioni: [soloAutomazione({ id: U(1), name: 'Auto', prompt: 'nothing alike' })] } }))
    assert.deepEqual(q.conversazioni.map((c: any) => [c.origine, c.daNome, c.richiesta]), [['automazione', daNome, '']])
    assert.ok(!/PRIVATE/.test(JSON.stringify(q)))
  }
  // Another chat, another text: as before.
  const q = quadroDi(cliDiUnBot({ casa: [], chat: [{ id: S2, title: 'Side', lastActivityAt: NOW, lastAsked: 'my own question', lastSaid: 'ok' }], altro: { automazioni: [soloAutomazione({ id: U(1), name: 'Auto', prompt: 'abcdef123456' })] } }))
  assert.deepEqual([q.conversazioni[0].origine, q.conversazioni[0].richiesta], ['ignota', 'my own question'])
})

test('every failure among the runs that were read is counted: 60 in an hour are 60', async () => {
  const { automazioni } = await import('../panel/automazioni.js')
  const corse = Array.from({ length: 60 }, (_, i) => corsa(1, 'dispatch_failed', i + 1, { error: 'no' }))
  const q = quadroDi(cliDiUnBot({ altro: { automazioni: [cinque()[0]], corse } }))
  assert.equal(q.automazioni[0].fallite.length, 60)
  assert.ok(automazioni(q, NOW, {}).includes('60 failed'))
})

test('in a chat an automation runs in, what Orca says a person wrote is shown as yours, unless it has something of a prompt', () => {
  const di = (ultima: object | null, lastAsked: string) => {
    const automazioni = [soloAutomazione({ id: U(1), name: 'Auto', prompt: 'abcdef123456', enabled: true, bot: { botId: B1, runsIn: 'chat', chat: { sessionId: S2, title: 'Side' } } })]
    const casa = ultima ? [agenteGrezzo(S2, 'done', { botLatestRequest: ultima })] : []
    const q = quadroDi(cliDiUnBot({ casa, chat: [{ id: S2, title: 'Side', home: true, lastActivityAt: NOW, lastAsked, lastSaid: 'ok' }], altro: { automazioni } }))
    assert.ok(!/abcdef123456|PRIVATE/.test(JSON.stringify(q)))
    const c = q.conversazioni[0]
    return [c.origine, c.daNome, c.richiesta]
  }
  const sua = ['automazione', 'Auto', '']
  assert.deepEqual(di({ from: 'person', text: 'my own question' }, 'my own question'), ['persona', undefined, 'my own question'])
  // The automation wrote after the person: only what the person wrote is shown.
  assert.deepEqual(di({ from: 'person', text: 'my own question' }, 'abcdef123456 PRIVATE_EVENT_TEST'), ['persona', undefined, 'my own question'])
  assert.deepEqual(di({ from: 'person', text: 'run abcdef123456 now' }, 'run abcdef123456 now'), sua)
  // Without the text there is no telling whose the last request is; nor without the mark.
  assert.deepEqual(di({ from: 'person', text: null }, 'PRIVATE_EVENT_TEST'), sua)
  assert.deepEqual(di({ from: 'automation', text: 'PRIVATE_EVENT_TEST' }, 'PRIVATE_EVENT_TEST'), sua)
  assert.deepEqual(di({ text: 'PRIVATE_EVENT_TEST' }, 'PRIVATE_EVENT_TEST'), sua)
  assert.deepEqual(di(null, 'PRIVATE_EVENT_TEST'), sua)
})

test('why a run failed is said with a word of ours, never with the text of the error', async () => {
  const { automazioni } = await import('../panel/automazioni.js')
  const { impostaLingua } = await import('../panel/testi.js')
  const di = (error: unknown) => {
    const corse = [soloCorsa(corsa(1, 'dispatch_failed', 3, { error }))]
    assert.ok(!/PRIVATE/.test(JSON.stringify(corse)))
    const q = quadroDi(cliDiUnBot({ altro: { automazioni: [cinque()[0]], corse } }))
    assert.ok(!/PRIVATE/.test(JSON.stringify(q)))
    assert.deepEqual(q.automazioni[0].esito, q.automazioni[0].guasto)
    return q
  }
  const casi: [unknown, string][] = [
    ['Invalid input: PRIVATE_EVENT_TEST', 'spedizione'], [null, 'spedizione'], [{ message: 'PRIVATE_EVENT_TEST' }, 'spedizione'],
    ['Timed out waiting for PRIVATE_EVENT_TEST', 'tempo'], ['Please sign in to PRIVATE_EVENT_TEST', 'accesso'], ['The chat PRIVATE_EVENT_TEST was closed', 'nonDisponibile']
  ]
  for (const [error, perche] of casi) assert.deepEqual(di(error).automazioni[0].esito, { stato: 'fallita', perche, quando: NOW - 3 * MIN })
  // Also when the runs come as Orca gives them.
  assert.ok(!/PRIVATE/.test(JSON.stringify(quadroDi(cliDiUnBot({ altro: { automazioni: [cinque()[0]], corse: [corsa(1, 'dispatch_failed', 3, { error: 'Invalid input: PRIVATE_EVENT_TEST' })] } })))))
  try {
    for (const [lingua, parola] of [['en', 'Orca could not start it'], ['zh-TW', 'Orca 無法啟動這次執行']] as const) {
      impostaLingua(lingua)
      const html = automazioni(di('Invalid input: PRIVATE_EVENT_TEST'), NOW, {})
      assert.ok(html.includes(parola) && html.includes(`orca automations runs --id ${U(1)}`), lingua)
    }
  } finally {
    impostaLingua('en')
  }
})

test('while the automations cannot be read, only what Orca says a person wrote is shown; what was read stays good for a while, and then all is as before', async () => {
  const V = await import('../panel/viste.js')
  const { automazioni } = await import('../panel/automazioni.js')
  const f = finte()
  const chat = `bot chats --bot ${BOTS.nova.id}`
  f.cli[chat] = { chats: [{ id: S1, title: 'Side', home: true, lastActivityAt: NOW, lastAsked: 'abcdef123456 PRIVATE_EVENT_TEST', lastSaid: 'ok' }, { id: S2, title: 'Plain', lastActivityAt: NOW, lastAsked: 'no mark at all', lastSaid: 'ok' }] }
  const lista = { automations: [{ id: U(1), name: 'Auto', prompt: 'abcdef123456', enabled: true, bot: { botId: BOTS.nova.id, runsIn: 'chat', chat: { sessionId: S1, title: 'Side' } } }] }
  const mem = memoriaCli()
  let ora = NOW
  f.dip.adesso = () => ora
  const giro = async () => componi({ adesso: ora, cli: { parte: normaCli(await leggiCliAGiri(f.dip, '', mem, { tutto: true }), HOME), quando: ora, errore: null }, motore: { parte: null, errore: null }, motoreSpento: true, api: { workspaces: null }, botInArrivo: [], casa: HOME, opzioni: con({}) } as any) as any
  const visto = (q: any) => [S1, S2].map((id) => q.conversazioni.find((c: any) => c.id === id)).map((c: any) => [c.origine, c.richiesta, c.nascosta])
  const chiuso = (q: any) => {
    assert.ok(!/PRIVATE|abcdef123456|no mark at all/.test(JSON.stringify(q)))
    assert.deepEqual(visto(q), [['ignota', '', true], ['ignota', '', true]])
    assert.ok(V.panoramica(q, NOW, { fonte: 'chat', tutti: true }).includes('automations cannot be read'))
  }
  // Never read, both commands failing: the view of the automations does not say there are none.
  delete f.cli['automations list']
  delete f.cli['automations runs --limit 100']
  const mai = await giro()
  chiuso(mai)
  assert.ok(!automazioni(mai, NOW, {}).includes('nothing runs by itself'))
  // An answer without its list, and a list without its runs, are not good either.
  f.cli['automations list'] = {}
  chiuso(await giro())
  f.cli['automations list'] = lista
  const senzaCorse = await giro()
  assert.deepEqual(visto(senzaCorse), [['automazione', '', undefined], ['ignota', '', true]])
  // Back: the usual rules.
  f.cli['automations runs --limit 100'] = { runs: [] }
  const normale = [['automazione', '', undefined], ['ignota', 'no mark at all', undefined]]
  assert.deepEqual(visto(await giro()), normale)
  // Gone again: what was read is still good, until it is too old.
  delete f.cli['automations list']
  delete f.cli['automations runs --limit 100']
  ora = NOW + 9 * MIN
  assert.deepEqual(visto(await giro()), normale)
  ora = NOW + 11 * MIN
  assert.deepEqual(visto(await giro()), [['automazione', '', undefined], ['ignota', '', true]])
})

test('while the automations cannot be read, what a person wrote is shown, in the chats and in the agents; the rest is not', () => {
  const di = (ultima: object | undefined) => {
    const g = cliDiUnBot({ casa: [agenteGrezzo(S1, 'working', { prompt: 'PRIVATE_EVENT_TEST', ...(ultima ? { botLatestRequest: ultima } : {}) })], chat: [{ id: S1, title: 'Home', home: true, lastActivityAt: NOW, lastAsked: 'PRIVATE_EVENT_TEST', lastSaid: 'ok' }] })
    delete g.automazioni
    const q = quadroDi(g)
    assert.ok(!/PRIVATE/.test(JSON.stringify(q)))
    const c = q.conversazioni[0]
    return [c.origine, c.richiesta, c.nascosta]
  }
  assert.deepEqual(di({ from: 'person', text: 'my own question' }), ['persona', 'my own question', undefined])
  assert.deepEqual(di({ from: 'person', text: null }), ['ignota', '', true])
  assert.deepEqual(di(undefined), ['ignota', '', true])
})

// ---------- errors in the diagram, reminders, failed automations ----------

/** A bot with a failed worker, a working one, and (with `aspetta`) an item that waits on the person. */
const conErrore = (o: { aspetta?: boolean; lavora?: boolean } = {}) =>
  quadroDi(cliDiUnBot({
    item: o.aspetta ? [{ uid: 'i1', number: 7, title: 'Pick one', status: 'needs_you', chat: { id: S1, kind: 'chat', title: 'x' }, links: [], lastActivityAt: NOW - 45 * MIN, createdAt: NOW - 50 * MIN }] : [],
    schede: [progetto([
      agenteGrezzo(W1, 'done', { parentPaneKey: riquadro(S2), taskTitle: 'Fix the cart', address: 'term_w1' }),
      ...(o.lavora ? [agenteGrezzo(W2, 'working', { parentPaneKey: riquadro(S1), taskTitle: 'Write the tests', address: 'term_w2' })] : [])
    ])],
    altro: { operai: [{ terminal: 'term_w1', state: 'failed', outcome: 'failed', attention: ['failure'] }, { terminal: 'term_w2', state: 'running' }] }
  }))

test('a failed worker shows on its bot: after what waits on you, before the work, with the number, the wire and the total', async () => {
  const V = await import('../panel/viste.js')
  const solo = conErrore({ lavora: true }), uno = solo.bot[0]
  assert.equal(uno.errori, 1)
  assert.deepEqual(V.flusso(solo, NOW).bot[0].stato.slice(0, 2), ['errore', '1 error'])
  assert.equal(solo.progetti.find((p: any) => p.nome === 'shop').agenti.find((a: any) => a.terminale === 'term_w1').stato, 'errore')
  const html = V.diagramma(solo, NOW)
  assert.ok(html.includes('class="errori-tot') && html.includes('1 error') && /class="[^"]*flusso[^"]*errore|errore[^"]*flusso/.test(html))
  assert.match(V.piede(solo), /c-errore vivo/)
  assert.equal(V.contaErrori(solo), 1)
  // Waiting on you comes first; the error is still written.
  const due = conErrore({ aspetta: true, lavora: true })
  const st = V.flusso(due, NOW).bot[0].stato
  assert.deepEqual([st[0], Boolean(st[2]), st[3]], ['aspetta', true, '1 error'])
  // Nothing failed: no total, no count in the footer.
  const sano = quadroDi(cliDiUnBot())
  assert.equal(sano.bot[0].errori, undefined)
  assert.ok(!V.diagramma(sano, NOW).includes('errori-tot') && !V.piede(sano).includes('c-errore'))
  // The legend names it in both drawings.
  assert.ok(V.diagramma(sano, NOW).includes('class="c-errore"><i class="filo spesso"></i>error<'))
})

test('a room says branches for a git project, workspaces for a folder or some of each', async () => {
  const V = await import('../panel/viste.js')
  const { impostaLingua } = await import('../panel/testi.js')
  const riga = (repo: string, nome: string, git: boolean) => ({ worktreeId: repo + nome, workspaceKind: git ? 'git' : 'folder-workspace', repo, displayName: nome, bot: null, path: `/code/${repo}/${nome}`, agents: [] })
  const q = quadroDi(cliDiUnBot({ schede: [riga('one', 'main', true), riga('two', 'main', true), riga('two', 'dev', true), riga('notes', 'notes', false), riga('mixed', 'main', true), riga('mixed', 'docs', false)] }))
  const stanze = () => [...V.ufficio(q, NOW, {}).matchAll(/<span class="etichetta">([^<]+)</g)].map((m) => m[1]).sort()
  try {
    assert.deepEqual(stanze(), ['mixed · 2 workspaces', 'notes · 1 workspace', 'one · 1 branch', 'two · 2 branches'])
    // Without the CLI it is not known what they are.
    assert.ok(V.ufficio({ ...q, schede: [] }, NOW, {}).includes('one · 1 workspace'))
    impostaLingua('zh-TW')
    assert.deepEqual(stanze(), ['mixed · 2 個工作區', 'notes · 1 個工作區', 'one · 1 個分支', 'two · 2 個分支'])
  } finally {
    impostaLingua('en')
  }
})

const attesa = (chiave: string, da: number | null, origine: 'item' | 'agente' = 'item') => ({ chiave, origine, chi: 'Uno', dove: 'its own queue', titolo: 'Pick one', domanda: null, da, apri: null }) as any

test('a reminder: past the threshold once, again only after an answer, and a failed read forgets nothing', () => {
  const no = () => false, si = () => true
  let r = sollecita({}, [attesa('item:b:1:e1', NOW)], si, NOW + 29 * MIN, 30)
  assert.deepEqual([r.tardi.length, r.daDire.length], [0, 0])
  // Something else written in that chat moves its time, not the wait.
  r = sollecita(r.stato, [attesa('item:b:1:e1', NOW + 20 * MIN)], si, NOW + 30 * MIN, 30)
  assert.deepEqual([r.tardi.length, r.daDire.length, r.tardi[0].dal], [1, 1, NOW])
  const detta = { 'item:b:1:e1': { dal: NOW, avvisata: true } }
  r = sollecita(detta, [attesa('item:b:1:e1', NOW)], si, NOW + 90 * MIN, 30)
  assert.deepEqual([r.tardi.length, r.daDire.length], [1, 0])
  // A round that did not read it: kept. One that did: forgotten, so the next wait is a new one.
  assert.deepEqual(sollecita(detta, [], no, NOW + 91 * MIN, 30).stato, detta)
  const dopo = sollecita(detta, [], si, NOW + 91 * MIN, 30).stato
  assert.deepEqual(dopo, {})
  assert.equal(sollecita(dopo, [attesa('item:b:1:e1', NOW + 92 * MIN)], si, NOW + 122 * MIN, 30).daDire.length, 1)
  // A chat keeps its key: a later hour is a new wait, a few seconds are not.
  const chat = { 'agente:shop:t': { dal: NOW, avvisata: true } }
  assert.equal(sollecita(chat, [attesa('agente:shop:t', NOW + MIN, 'agente')], si, NOW + 99 * MIN, 30).daDire.length, 0)
  assert.equal(sollecita(chat, [attesa('agente:shop:t', NOW + 40 * MIN, 'agente')], si, NOW + 99 * MIN, 30).daDire.length, 1)
  // Off: neither colour nor notice.
  assert.deepEqual([sollecita({}, [attesa('x', NOW)], si, NOW + 999 * MIN, 0).tardi.length], [0])
  // What counts as read: the items of that bot, or that server.
  const letto = { bot: new Set(['b']), noti: new Set(['b', 'c']), server: { ok: new Set(['hub']), interi: new Set<string>() } }
  assert.deepEqual(['item:b:1:', 'item:c:1:', 'item:gone:1:', 'agente:shop:t', '"hub"item:b:1:', '"hub"agente:shop:t', '"far"agente:shop:t'].map((k) => finita(k, letto)), [true, false, true, true, false, true, false])
  const t = testoSollecito([{ ...attesa('x', NOW), dal: NOW }], 30, NOW + 45 * MIN, NOME, 'zh-TW')
  assert.deepEqual(t, { title: `${NOME}：有一件事等你超過 30 分鐘`, body: 'Uno：Pick one（已等 45 分鐘）' })
})

test('failed runs: no history, once each, close ones together with their number, also across a restart', () => {
  const giro = (id: string, quando: number, automazione = 'a') => ({ id, automazione, nome: 'Hook', bot: 'Uno', perche: 'accesso' as const, quando })
  const vecchi = [giro('old', NOW - MIN)]
  let r = falliteNuove(null, vecchi, NOW)
  assert.deepEqual([r.daDire, r.stato.nuove], [[], []])
  r = falliteNuove(r.stato, vecchi, NOW + MIN)
  assert.deepEqual([r.daDire, r.stato.nuove], [[], []])
  r = falliteNuove(r.stato, [...vecchi, giro('r1', NOW + 2 * MIN)], NOW + 2 * MIN)
  assert.deepEqual(r.daDire, [{ nome: 'Hook', bot: 'Uno', perche: 'accesso', quante: 1 }])
  // Three more within ten minutes: held, also when the worker restarts, then one notice with the number.
  const tutti = [giro('r1', NOW + 2 * MIN), giro('r2', NOW + 4 * MIN), giro('r3', NOW + 6 * MIN), giro('r4', NOW + 8 * MIN)]
  r = falliteNuove(statoFalliteDa(structuredClone(r.stato)), tutti, NOW + 8 * MIN)
  assert.deepEqual([r.daDire, r.stato.nuove.length], [[], 4])
  // Another automation does not wait for the first.
  assert.equal(falliteNuove(r.stato, [giro('z', NOW + 9 * MIN, 'other')], NOW + 9 * MIN).daDire.length, 1)
  r = falliteNuove(statoFalliteDa(structuredClone(r.stato)), tutti, NOW + 12 * MIN)
  assert.deepEqual(r.daDire.map((x) => x.quante), [3])
  assert.deepEqual(testoFallite(r.daDire, NOME, 'zh-TW'), { title: `${NOME}：自動化執行失敗`, body: 'Hook（Uno）：失敗 3 次，最近一次：代理程式需要你登入' })
  for (const dopo of [13, 23, 300]) {
    r = falliteNuove(statoFalliteDa(structuredClone(r.stato)), tutti, NOW + dopo * MIN)
    assert.deepEqual(r.daDire, [])
  }
})

test('the worker says why a run failed with the same words as the panel', async () => {
  const { T, impostaLingua } = await import('../panel/testi.js')
  try {
    for (const l of ['en', 'zh-TW'] as const) {
      impostaLingua(l)
      assert.deepEqual({ ...parole(l).perche }, { ...T.automazioni.why })
    }
  } finally {
    impostaLingua('en')
  }
})

/** The notices of one kind sent so far, by a piece of their title. */
const avvisiCon = (host: any, pezzo: string) => (host.callsOf('notifications.show') as any[]).filter((a) => a.title.includes(pezzo))

test('worker: a long wait is notified once, turns the status bar red, and stays said after a restart; with notifications off only the colour', async () => {
  let ora = NOW
  const f = finte()
  f.dip.adesso = () => ora
  const a = await monta(f, {}, {})
  const q = await a.worker.request('regia.aggiorna')
  const tante = q.attese.filter((x: any) => x.da !== null && NOW - x.da >= 30 * MIN).length
  assert.ok(tante > 0 && q.sollecito?.quante === tante && q.sollecitoMinuti === 30)
  assert.equal(avvisiCon(a.host, 'waited on you').length, 1)
  const barra = a.host.callsOf('statusBar.update').at(-1) as any
  assert.equal(barra.tone, 'danger')
  assert.match(barra.text, /waiting \d+ (min|hours?|days)$/)
  assert.ok(barra.tooltip.length <= 256)
  const V = await import('../panel/viste.js')
  assert.ok(!/tardi|waiting/.test(V.piede(q, ora)))
  ora += 5000
  await a.worker.request('regia.aggiorna')
  assert.equal(avvisiCon(a.host, 'waited on you').length, 1)
  const salvato = structuredClone(a.host.data().storage)
  await a.worker.deactivate()
  const g = finte()
  g.dip.adesso = () => ora + 5000
  const b = await monta(g, {}, salvato)
  assert.ok((await b.worker.request('regia.aggiorna')).sollecito)
  assert.equal(avvisiCon(b.host, 'waited on you').length, 0, 'after a restart')
  // The threshold: kept, and off means no colour.
  assert.deepEqual(await b.worker.request('regia.sollecito', { minuti: 0 }), { sollecitoMinuti: 0 })
  const spento = await b.worker.request('regia.aggiorna')
  assert.deepEqual([spento.sollecito, spento.sollecitoMinuti, (b.host.data().storage as any)['sollecito.minuti']], [undefined, 0, 0])
  assert.notEqual((b.host.callsOf('statusBar.update').at(-1) as any).tone, 'danger')
  assert.ok('errore' in ((await b.worker.request('regia.sollecito', { minuti: 7 })) as any))
  await b.worker.deactivate()
  const c = await monta(finte(), { notifications: false }, {})
  assert.ok((await c.worker.request('regia.aggiorna')).sollecito)
  assert.equal(c.host.callsOf('notifications.show').length, 0)
  assert.equal((c.host.callsOf('statusBar.update').at(-1) as any).tone, 'danger')
})

test('worker: when it cannot write down that it has reminded, it does not remind', async () => {
  const { host, worker } = await monta(finte(), {}, {})
  void host
  await worker.deactivate()
  const f = finte(), m = mockHost({ results: { 'workspace.list': { workspaces: [], truncated: false }, 'statusBar.update': { ok: true }, 'notifications.show': { delivered: true } } })
  const w = await mountWorker({ default: (orca: any) => avvia({ ...orca, storage: { ...orca.storage, get: async () => null, set: async () => { throw new Error('disk full') } } }, f.dip), deactivate }, { host: m, events: ['agent.status.changed', 'workspace.changed', 'workspace.created', 'workspace.removed'], commands: COMANDI_MANIFEST })
  attivo = w
  const q = (await w.request('regia.aggiorna')) as any
  assert.ok(q.sollecito, 'the colour does not need the storage')
  assert.equal(m.callsOf('notifications.show').length, 0)
})

test('worker: a failed run is notified once, without its text; old ones never; the mark goes away once the tab is seen', async () => {
  let ora = NOW
  const giri: any[] = corse()
  const prepara = () => {
    const f = finte()
    f.dip.adesso = () => ora
    const lancia = f.dip.lancia
    f.dip.lancia = async (e, a, ...r) => {
      const c = a.filter((x) => x !== '--json').join(' ')
      if (c === 'automations list') return JSON.stringify({ ok: true, result: { automations: cinque() } })
      if (c.startsWith('automations runs')) return JSON.stringify({ ok: true, result: { runs: c.includes('--id') ? [] : giri } })
      return lancia(e, a, ...r)
    }
    return f
  }
  const a = await monta(prepara(), {}, { 'sollecito.minuti': 0 })
  const giro = async (m: typeof a, dopo: number) => {
    ora += dopo
    return m.worker.request('regia.aggiorna')
  }
  // What had already failed is not said, now or later.
  assert.equal((await giro(a, 0)).falliteNuove, undefined)
  assert.equal(avvisiCon(a.host, 'automation').length, 0)
  giri.unshift(corsa(1, 'dispatch_failed', -2, { id: 'new-1', error: 'refused sk-live-0123456789abcdef ' + EVENTO }))
  const q = await giro(a, 3 * MIN)
  assert.equal(q.falliteNuove, 1)
  const [avviso] = avvisiCon(a.host, 'automation')
  assert.deepEqual(avviso, { title: `${NOME}: an automation failed`, body: 'Hook: Orca could not start it' })
  assert.ok(!JSON.stringify(q).includes('giriFalliti') && !JSON.stringify(q).includes('new-1'))
  const V = await import('../panel/viste.js')
  assert.deepEqual(V.schede(q).find((x: any) => x[0] === 'automazioni').slice(2), ['✗ 1', 'guasto'])
  await giro(a, MIN)
  assert.equal(avvisiCon(a.host, 'automation').length, 1)
  // Two more, then a restart: held until ten minutes have passed, then one notice.
  giri.unshift(corsa(1, 'dispatch_failed', -5, { id: 'new-2', error: EVENTO }), corsa(1, 'dispatch_failed', -6, { id: 'new-3', error: EVENTO }))
  await giro(a, 3 * MIN)
  assert.equal(avvisiCon(a.host, 'automation').length, 1)
  const salvato = structuredClone(a.host.data().storage)
  assert.ok(!/SECRET|sk-live/.test(JSON.stringify(salvato)))
  await a.worker.deactivate()
  const b = await monta(prepara(), {}, salvato)
  assert.equal((await giro(b, MIN)).falliteNuove, 3)
  assert.equal(avvisiCon(b.host, 'automation').length, 0)
  await giro(b, 8 * MIN)
  assert.deepEqual(avvisiCon(b.host, 'automation').map((x) => x.body), ['Hook: failed 2 times, last: Orca could not start it'])
  // Seen: no mark, also after another round.
  assert.deepEqual(await b.worker.request('regia.automazioniViste', { fino: ora }), { falliteNuove: 0 })
  assert.equal((await giro(b, MIN)).falliteNuove, undefined)
  assert.equal(avvisiCon(b.host, 'automation').length, 1)
  assert.ok(!/SECRET|sk-live/.test(JSON.stringify(b.host.callsOf('notifications.show'))))
})

// ---------- the faces of the office map ----------

const omino = (nome: string, stato: string, da: number | null, altro: object = {}) => ({ nome, bot: false, stato, dettaglio: '', daSecondi: null, da, agente: 'Claude Code', scheda: '', inSfondo: false, modello: '', sforzo: '', contesto: null, finestra: null, contestoPct: null, cacheScade: null, ruolo: '', inOrca: true, terminale: 't-' + nome, cartella: '/code/shop', domanda: '', tocca: [], subAttivi: 0, subConclusi: null, chiave: 't-' + nome, ...altro }) as any

test('who dozes or smokes: the threshold, one face each, and the error first', async () => {
  const { espressioneDi, sogliaSonno } = await import('../panel/espressioni.js')
  const q = (altro: object = {}) => ({ quando: NOW, attese: [], sollecitoMinuti: 30, ...altro }) as any
  const di = (a: any, altro: object = {}, dati: object = {}) => espressioneDi(a, { q: q(altro), ora: NOW, progetto: 'shop', ...dati } as any)?.k
  assert.equal(di(omino('a', 'aspetta te', NOW - 29 * MIN)), undefined)
  assert.equal(di(omino('a', 'aspetta te', NOW - 30 * MIN)), 'dorme')
  // The threshold is the one of the reminder; off, 30 minutes.
  assert.equal(di(omino('a', 'aspetta te', NOW - 12 * MIN), { sollecitoMinuti: 10 }), 'dorme')
  assert.equal(di(omino('a', 'aspetta te', NOW - 45 * MIN), { sollecitoMinuti: 60 }), undefined)
  assert.deepEqual([sogliaSonno({ sollecitoMinuti: 0 }), sogliaSonno({})], [30, 30])
  // The hour of the reminder wins over that of the agent.
  const sua = [{ chiave: 'agente:shop:t-a', origine: 'agente', chi: 'a', da: NOW - MIN, dal: NOW - 40 * MIN }]
  assert.equal(di(omino('a', 'aspetta te', NOW - MIN), { attese: sua }), 'dorme')
  assert.equal(di(omino('b', 'fermo', NOW - MIN), { attese: sua }), undefined)
  // A bot at rest whose item waits: it dozes too, and only the bot whose item it is.
  const item = [{ chiave: `item:${B1}:7:e`, origine: 'item', chi: 'Uno', da: NOW - 50 * MIN }]
  const uno = omino('Uno', 'fermo', NOW - 50 * MIN, { bot: true })
  assert.equal(di(uno, { attese: item }, { bot: { id: B1 } }), 'dorme')
  assert.equal(di(uno, { attese: item }, { bot: { id: B2 } }), undefined)
  // One face: the error, then the sleep. Who has just finished has none.
  assert.equal(di(omino('a', 'errore', NOW), { attese: sua }), 'fuma')
  assert.equal(di(omino('a', 'fermo', NOW), { attese: sua }), 'dorme')
  assert.equal(di(omino('a', 'fermo', NOW)), undefined)
  // A state that is not updated has no face.
  assert.equal(di(omino('a', 'errore', NOW, { statoVecchio: true })), undefined)
})

test('the office map draws the two faces without moving anything; switched off it is as before; the list uses the same words', async () => {
  const V = await import('../panel/viste.js')
  const base = quadroDi(cliDiUnBot({ schede: [progetto([])] }))
  const agenti = [omino('zed', 'aspetta te', NOW - 45 * MIN), omino('hal', 'fermo', NOW - 5000), omino('fum', 'errore', NOW - MIN), omino('new', 'aspetta te', NOW - MIN)]
  const q = { ...base, progetti: [{ nome: 'shop', schede: ['main'], agenti }] }
  const con = V.ufficio(q, NOW, {}), senza = V.ufficio(q, NOW, { espressioni: false })
  // Two cuts of the map: three Z and three puffs each.
  const quanti = (h: string, c: string) => h.split(`class="esp-v ${c}`).length - 1
  assert.deepEqual([quanti(con, 'zeta'), quanti(con, 'sbuffo')], [6, 6])
  // The sleeper loses its «?», the new one keeps it; the «!» stays.
  assert.equal(con.split('class="nuvola-v"').length - 1, 2)
  assert.equal(con.split('>!</text>').length, senza.split('>!</text>').length)
  assert.ok(con.includes('dozed off') && !/hand up/.test(con) && con.includes('more than 30 minutes'))
  // Off: none of it, not even in the legend.
  assert.ok(!/esp-v|esp-l|dozed|smok|hand up/.test(senza))
  assert.equal(senza.split('class="nuvola-v"').length - 1, 4)
  // Same size, same places.
  const misure = (h: string) => [...h.matchAll(/viewBox="0 0 (?:340|900) [\d.]+"|class="anello" x="[\d.]+" y="[\d.]+"/g)].map((m) => m[0])
  assert.deepEqual(misure(con), misure(senza))
  const lista = V.ufficio(q, NOW, { lista: true })
  assert.ok(['dozed off', 'smoking'].every((t) => lista.includes(t)) && !lista.includes('esp-v'))
  assert.ok(!/dozed|hand up|smoking/.test(V.ufficio(q, NOW, { lista: true, espressioni: false })))
})

test('the switch of the office faces: on by default, kept in the panel storage, and only transform and opacity move', async () => {
  const { sezioneEspressioni, CHIAVE_ESPRESSIONI } = await import('../panel/espressioni.js')
  const dati: Record<string, unknown> = {}, visti: boolean[] = []
  const storage = { get: async (k: string) => dati[k], set: async (k: string, v: unknown) => void (dati[k] = v) }
  const s = await sezioneEspressioni({ storage, cambiate: (v: boolean) => visti.push(v) } as any)
  assert.ok(s.vedi && s.sezione.disegna().includes(' checked'))
  assert.equal(s.sezione.cambia({ dataset: { pref: 'espressioni' }, checked: false } as any), true)
  assert.deepEqual([dati[CHIAVE_ESPRESSIONI], visti], [false, [false]])
  assert.equal((await sezioneEspressioni({ storage, cambiate: () => {} } as any)).vedi, false)
  assert.equal((await sezioneEspressioni({ storage: { get: async () => { throw new Error('no') } }, cambiate: () => {} } as any)).vedi, true)
  // The test fire: a button of the same section, off when the effects are off or it burns already.
  const dove: string = '../panel/prefs.js'
  const { conProvaFuoco } = await import(dove)
  const come = { accese: true, brucia: false }
  let accesi = 0
  const conTasto = conProvaFuoco(s.sezione, { stato: () => come, prova: () => void accesi++ })
  conTasto.premi()
  assert.equal(accesi, 1)
  assert.ok(conTasto.disegna().startsWith(s.sezione.disegna()) && /data-pref-tasto="fuoco"[^>]*>Test the fire for 5 seconds</.test(conTasto.disegna()) && !/<button[^>]* disabled/.test(conTasto.disegna()))
  for (const o of [{ accese: false, brucia: false }, { accese: true, brucia: true }]) assert.ok(/<button[^>]* disabled/.test(conProvaFuoco(s.sezione, { stato: () => o, prova: () => {} }).disegna()))
  const css = readFileSync(new URL('../panel/regia.css', import.meta.url), 'utf8')
  for (const nome of ['ronfa', 'fuma', 'scorre', 'scorre-fuoco', 'bagliore', 'fumata', 'sale', 'vampa', 'slancio', 'peso', 'spegne', 'spegne-scintille', 'raffredda', 'brilla', 'brilla-poi']) {
    const corpo = new RegExp(`@keyframes ${nome} \\{(.*)\\}\\n`).exec(css)![1]
    assert.deepEqual([...corpo.matchAll(/([a-z-]+):/g)].map((m) => m[1]).filter((p) => !['transform', 'translate', 'opacity'].includes(p)), [])
  }
})

test('no two @keyframes of the panel share a name: the page loads every stylesheet, and the last one would silently replace the others', () => {
  const cartella = new URL('../panel/', import.meta.url), dove = new Map<string, string[]>()
  for (const file of readdirSync(cartella).filter((f: string) => f.endsWith('.css')).sort()) {
    const css = readFileSync(new URL(file, cartella), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const [, nome] of css.matchAll(/@keyframes\s+([\w-]+)/g)) dove.set(nome, [...(dove.get(nome) ?? []), file])
  }
  assert.ok(dove.has('scorre') && dove.has('scorre-fuoco'))
  assert.deepEqual([...dove].filter(([, file]) => file.length > 1), [])
})

// ---------- the effects of the office map: fireworks for an item that is done, fire past three errors ----------

const voceItem = (uid: string, stato: string, altro: object = {}) => ({ uid, number: Number(uid), title: `Item ${uid}`, status: stato, createdAt: NOW - 60 * MIN, lastActivityAt: NOW - 5 * MIN, chat: { id: S2 }, ...altro })
const chiuso = (uid: string, stato: string, altro: object = {}) => voceItem(uid, stato, { closedAt: NOW - 1000, ...altro })

test('fireworks: once when an open item is done, never for what was done before the panel opened, nor for a canceled one', async () => {
  const { finiti } = await import('../panel/effetti.js')
  const con = (item: object[], tutti: object[]) => quadroDi(cliDiUnBot({ item, tutti }))
  const prima = con([voceItem('7', 'in_progress'), voceItem('8', 'needs_you'), voceItem('9', 'in_progress')], [chiuso('5', 'done')])
  // The first picture: item 5 is done already, and nothing goes off.
  let r = finiti(null, prima)
  assert.deepEqual(r.festa, [])
  // Gone from the open ones, not yet among the closed ones (an earlier reading): nothing yet.
  const manca = con([], [voceItem('7', 'in_progress')])
  r = finiti(r.visti, manca)
  assert.deepEqual(r.festa, [])
  // 7 is done, 8 was canceled, 9 is done but an hour ago (the panel was hidden meanwhile).
  const dopo = con([], [chiuso('7', 'done'), chiuso('8', 'canceled'), chiuso('9', 'done', { closedAt: NOW - 60 * MIN }), chiuso('5', 'done')])
  r = finiti(r.visti, dopo)
  assert.deepEqual(r.festa.map((x: any) => [x.k, x.bot]), [[`${B1}:7`, 'Uno']])
  // Never again: at the next picture, opened again, and done again.
  for (const q of [dopo, prima, dopo]) assert.deepEqual((r = finiti(r.visti, q)).festa, [])
  // A panel opened now replays nothing.
  assert.deepEqual(finiti(finiti(null, dopo).visti, dopo).festa, [])
})

test('fireworks go off in the room of the project, or on the bot when no room matches; fire from three errors on; both follow the switch', async () => {
  const V = await import('../panel/viste.js')
  const { centriFesta, fiamme, quadretti } = await import('../panel/effetti.js')
  const base = quadroDi(cliDiUnBot({ schede: [progetto([])] }))
  const con = (errori: number) => ({ ...base, bot: base.bot.map((b: any) => ({ ...b, figli: [] })), progetti: [
    { nome: 'Bots', schede: [], agenti: [omino('Uno', 'fermo', NOW, { bot: true, terminale: null })] },
    { nome: 'shop', schede: ['main'], agenti: [omino('ok', 'al lavoro', NOW), ...Array.from({ length: errori }, (_, i) => omino('e' + i, 'errore', NOW))] },
    { nome: 'blog', schede: ['main'], agenti: [omino('calm', 'al lavoro', NOW)] }] })
  const f = { k: 'x', bot: 'Uno', server: '', stanze: ['Shop'] }
  const quante = (h: string, c: string) => h.split(`class="${c}`).length - 1
  const due = V.ufficio(con(2), NOW, {}), tre = V.ufficio(con(3), NOW, {})
  assert.deepEqual([V.contaErrori(con(2)), V.contaErrori(con(3))], [2, 3])
  assert.equal(quante(due, 'fiamma'), 0)
  // Two cuts of the map, one room each (the one with the errors), one strip of flames and one of sparks a room.
  assert.deepEqual([quante(tre, 'incendio'), quante(tre, 'fiamma'), quante(tre, 'faville'), quante(due, 'incendio')], [2, 2, 2, 0])
  // The more errors in a room, the bigger its fire; the same picture gives the same fire, and the pieces have a limit.
  const stanzaCon = (n: number) => ({ x: 8, y: 8, w: 168, h: 220, posti: Array.from({ length: 6 }, (_, i) => ({ x: 20 + (i % 2) * 50, y: 30 + Math.floor(i / 2) * 60, lato: 28, seduto: true, a: { stato: i < n ? 'errore' : 'fermo' } })) })
  const roghi = [1, 2, 3, 6].map((n) => fiamme(stanzaCon(n)))
  // How many cells of the middle are on fire: more with every step, up to three errors.
  const accesi = [1, 2, 3, 6].map((n) => { const { col, giro, celle } = quadretti(stanzaCon(n)); return celle.filter((v: number, k: number) => v && k % col > 6 && k % col < col - 6 && giro).length })
  assert.ok(accesi[0] < accesi[1] && accesi[1] < accesi[2] && accesi[2] === accesi[3])
  // Six moving pieces whatever the size, and little markup: the pixels are painted on the canvas, not written in the page.
  const pezzi = (h: string) => ['bagliore', 'cornice', 'fumata', 'canvas data-striscia'].reduce((n, c) => n + h.split(c).length - 1, 0)
  assert.ok(roghi.every((h) => pezzi(h) === 6 && h.length < 3000) && fiamme(stanzaCon(2)) === roghi[1])
  // The test fire takes every room at its biggest, with no error at all, and follows the switch.
  const prova = V.ufficio(con(0), NOW, { provaFuoco: true })
  assert.equal(quante(prova, 'incendio l3'), 6)
  assert.ok(!V.ufficio(con(0), NOW, {}).includes('incendio') && !V.ufficio(con(0), NOW, { provaFuoco: true, espressioni: false }).includes('incendio'))
  assert.deepEqual([...tre.matchAll(/class="stanza-m[^"]*brucia" data-stanza="([^"]+)"/g)].map((m: any) => m[1]), ['shop', 'shop'])
  // Who works in the burning room keeps typing, and nothing changes place.
  assert.equal(quante(tre, 'batte-v'), 12)
  const misure = (h: string) => [...h.matchAll(/viewBox="0 0 (?:340|900) [\d.]+"|class="anello" x="[\d.]+" y="[\d.]+"/g)].map((m) => m[0])
  assert.deepEqual(misure(tre), misure(V.ufficio(con(3), NOW, { espressioni: false })))
  const festa = V.ufficio(con(3), NOW, { feste: [f] })
  assert.equal(quante(festa, 'scoppio'), 6)
  // Each one: a rocket, a flash and at least twenty sparks, all round, slow and fast, each with its tail; a redraw does not change it.
  assert.equal(festa, V.ufficio(con(3), NOW, { feste: [f] }))
  for (const uno of festa.split('class="scoppio').slice(1, 4)) {
    const punti = [...uno.slice(uno.indexOf('class="q0"'), uno.indexOf('class="caldo"')).matchAll(/<b[^>]* data-g="dx:(-?[\d.]+) dy:(-?[\d.]+)"/g)].map((m: any) => [Number(m[1]), Number(m[2])])
    const lontani = punti.map(([x, y]) => Math.hypot(x, y))
    assert.ok(uno.includes('class="razzo"') && punti.length >= 36 && ['q1', 'q2', 'q3', 'vampa', 'brilla', 'brilla poi', 'fine', 'chiara'].every((c) => uno.includes(`class="${c}"`)))
    assert.equal(new Set(punti.map(([x, y]) => Math.floor((Math.atan2(y, x) + Math.PI) / (Math.PI / 4)) % 8)).size, 8)
    assert.ok(Math.max(...lontani) > 2 * Math.min(...lontani))
  }
  assert.deepEqual(misure(festa), misure(tre))
  assert.ok(!/incendio|fiamma|scoppio|brucia/.test(V.ufficio(con(3), NOW, { feste: [f], espressioni: false })))
  // The flames stay behind the faces and the names, and below the title of the room, and the fireworks go up from the floor of the room, in every room and in both cuts.
  for (const largo of [false, true]) {
    const stanze = V.pianta(con(4).progetti.map((p: any) => ({ nome: p.nome, schede: 1, agenti: p.agenti.map((a: any) => ({ ...a, chiave: a.nome })) })), largo).stanze
    const dentro = (st: any, x: number, y: number) => x > st.x && x < st.x + st.w && y > st.y && y < st.y + st.h
    const shop = stanze.find((x: any) => x.nome === 'shop'), bots = stanze.find((x: any) => x.nome === 'Bots')
    for (const st of stanze) {
      const { col, righe, giro, celle } = quadretti(st), l = (st.w - 2) / col
      for (let k = 0; k < celle.length; k++) {
        if (!celle[k]) continue
        const x1 = st.x + 1 + (k % col) * l, y1 = st.y + st.h - 1 - (righe - Math.floor(k / (col * giro))) * 3
        assert.ok(y1 >= st.y + 16 && st.posti.every((p: any) => x1 >= p.x + p.lato || x1 + l <= p.x || y1 >= p.y + p.lato + (p.seduto ? 12 : 0) || y1 + 3 <= p.y))
      }
    }
    // The whole burst (40 wide) stays on the map, and the three are apart from each other.
    const W = Math.max(...stanze.map((x: any) => x.x + x.w)), tre = centriFesta(f, stanze)
    assert.ok(tre.every(([x, y]: number[], i: number) => x >= 40 && x <= W - 40 && tre.slice(0, i).every(([a, b]: number[]) => Math.hypot(x - a, y - b) > 24)))
    for (const [x, y, su] of tre) assert.ok(x > shop.x && x < shop.x + shop.w && y >= 40 && su >= 40 && Math.abs(y + su - (shop.y + shop.h - 3)) < 0.2)
    assert.ok(centriFesta({ ...f, stanze: ['elsewhere'] }, stanze).every(([x, y, su]: number[]) => dentro(bots, x, y + su)))
    assert.deepEqual(centriFesta({ ...f, stanze: [], bot: 'Nobody' }, stanze), [])
  }
})

test('the result of the last run of an automation: the reply only when it is surely of that run, else the chat alone', () => {
  const id = '66666666-0000-4000-8000-000000000001', altra = '66666666-0000-4000-8000-000000000002'
  const PROMPT = 'PRIVATE_PROMPT summarise the new mail of today'
  const auto = (x: string, name: string) => soloAutomazione({ id: x, name, enabled: true, prompt: x === id ? PROMPT : 'Something else entirely, every hour', bot: { botId: B1, runsIn: 'home' } })
  const giro = (o: object = {}) => soloCorsa({ id: 'r1', automationId: id, status: 'completed', startedAt: NOW - 10 * MIN, chatSessionId: S2, event: 'PRIVATE_EVENT', ...o })
  const SUA = { from: 'automation', name: 'Mail digest' }
  const agente = (o: object = {}) => agenteGrezzo(S2, 'done', { stateStartedAt: NOW - 8 * MIN, prompt: PROMPT, lastAssistantMessage: 'Three new mails, one urgent.', botLatestRequest: SUA, ...o })
  const di = (o: { g?: object | null; giri?: object[]; chat?: object }) => {
    const q = quadroDi(cliDiUnBot({ casa: o.g === null ? [] : [agente(o.g)], chat: [{ id: S2, title: 'Side', lastActivityAt: NOW - 8 * MIN, lastAsked: PROMPT, lastSaid: 'Three new mails, one urgent.', ...o.chat }], altro: { automazioni: [auto(id, 'Mail digest'), auto(altra, 'Other')], corse: o.giri ?? [giro()] } }))
    assert.ok(!/PRIVATE/.test(JSON.stringify(q)))
    return q.automazioni[0].risultato
  }
  const buono = { testo: 'Three new mails, one urgent.', chat: S2, quando: NOW - 8 * MIN }, senza = { testo: null, chat: S2, quando: null }
  // It succeeded and the last reply is its own; also when the chat is no longer open, by its prompt.
  assert.deepEqual(di({}), buono)
  assert.deepEqual(di({ g: null }), buono)
  assert.deepEqual(di({ giri: [giro({ id: 'r0', status: 'dispatch_failed', startedAt: NOW - 90 * MIN }), giro()] }), buono)
  const lungo = di({ g: { lastAssistantMessage: 'x'.repeat(900) } })!.testo!
  assert.deepEqual([lungo.length, lungo.at(-1)], [600, '…'])
  // Orca cuts a reply at 200 characters without saying so.
  assert.equal(di({ g: { lastAssistantMessage: 'x'.repeat(200) } })!.testo, 'x'.repeat(200) + '…')
  // Older than the run; a person, another automation or nobody known asked last; the chat is at work; nothing to say.
  for (const [nome, x] of Object.entries({
    older: { g: { stateStartedAt: NOW - 11 * MIN } }, olderClosed: { g: null, chat: { lastActivityAt: NOW - 11 * MIN } },
    person: { g: { botLatestRequest: { from: 'person', text: 'and what about lunch?' } } }, personSamePrompt: { g: { botLatestRequest: { from: 'person', text: PROMPT } } },
    otherName: { g: { botLatestRequest: { from: 'automation', name: 'Other' } } }, unknown: { g: null, chat: { lastAsked: 'and what about lunch?' } },
    otherRun: { giri: [giro(), giro({ id: 'r2', automationId: altra, startedAt: NOW - 9 * MIN })] },
    working: { g: { state: 'working' } }, noReply: { g: { lastAssistantMessage: 'NO_REPLY' } },
    running: { giri: [giro({ status: 'dispatched' })] }, failed: { giri: [giro({ status: 'dispatch_failed', error: 'PRIVATE_ERROR' })] }
  })) assert.deepEqual(di(x), senza, nome)
  // Something in common with the prompt proves nothing: a person writes «today's mail» too. Only the whole prompt does, spaces apart.
  for (const lastAsked of ['the new mail', 'PRIVATE_PROMPT summarise', PROMPT.slice(0, -1) + '…', PROMPT + ' and tomorrow']) assert.deepEqual(di({ g: null, chat: { lastAsked } }), senza, lastAsked)
  assert.deepEqual(di({ g: null, chat: { lastAsked: '  ' + PROMPT.replaceAll(' ', '\n ') } }), buono)
  // Orca says an automation asked, not which one: the text has to be the whole prompt.
  assert.deepEqual([di({ g: { prompt: 'the new mail', botLatestRequest: { from: 'automation' } } }), di({ g: { botLatestRequest: { from: 'automation' } } })], [senza, buono])
  // The newest run counts, not the last good one; never run: null.
  assert.deepEqual(di({ giri: [giro(), giro({ id: 'r3', status: 'dispatched', startedAt: NOW - MIN })] }), senza)
  assert.equal(di({ giri: [] }), null)
})

/** The Automations view. The address is worked out, so that TypeScript does not look for the types of a plain module. */
const vistaAutomazioni = (): Promise<any> => import(new URL('../panel/automazioni.js', import.meta.url).href)

test('in a shared chat with no agent alive, what a person asked after the run is not its result, though the words are in the prompt', async () => {
  const { automazioni } = await vistaAutomazioni()
  const PROMPT = '每天早上幫我整理今日行程和未讀郵件'
  for (const [lastAsked, sua] of [['今日行程', false], ['每天', false], [PROMPT, true], ['每天早上幫我整理 今日行程\n和未讀郵件', true]] as const) {
    const q = quadroDi(cliDiUnBot({ casa: [], chat: [{ id: S2, title: 'Side', lastActivityAt: NOW - MIN, lastAsked, lastSaid: 'THE-REPLY' }], altro: {
      automazioni: [soloAutomazione({ id: U(1), name: 'Morning', prompt: PROMPT, enabled: true, bot: { botId: B1, runsIn: 'chat', chat: { sessionId: S2, title: 'Side' } } })],
      corse: [soloCorsa({ id: 'r1', automationId: U(1), status: 'completed', startedAt: NOW - 60 * MIN, chatSessionId: S2 })] } }))
    assert.deepEqual(q.automazioni[0].risultato, sua ? { testo: 'THE-REPLY', chat: S2, quando: NOW - MIN } : { testo: null, chat: S2, quando: null }, lastAsked)
    const html = automazioni(q, NOW, {})
    assert.deepEqual([html.includes('THE-REPLY'), html.includes('open the chat of that run')], [sua, true])
  }
})

test('the latest run on top opens the chat of that very run, as its card does; with no chat to open there is no link', async () => {
  const { automazioni } = await vistaAutomazioni()
  const X = S3
  const link = (h: string) => [...h.matchAll(/<button type="button" class="collega" data-apri="([^"]+)"[^>]*>open the chat of that run ›<\/button>/g)].map((m) => JSON.parse(m[1].replaceAll('&quot;', '"'))).map((x: any) => [x.bot, x.chat])
  const pagina = (corse: object[], cambi: object = {}) => {
    const q = quadroDi(cliDiUnBot({ altro: { automazioni: cinque().map((a) => ({ ...a, lastRunAt: null, ...cambi })), corse } })), html = automazioni(q, NOW, {}) as string
    const da = html.indexOf('<dl class="auto-somma">'), fine = html.indexOf('</dl>', da)
    return { cella: html.slice(da, html.indexOf('</div>', da)), altre: html.slice(html.indexOf('</div>', da), fine), carte: html.slice(fine), html }
  }
  // An older run of the same automation, and a run of another one, each with its own chat: neither is the one that opens.
  const p = pagina([corsa(1, 'completed', 90, { chatSessionId: S1 }), corsa(2, 'completed', 30, { chatSessionId: S1 }), corsa(1, 'completed', 5, { chatSessionId: X })])
  assert.ok(p.cella.includes('<b>Hook</b>') && p.cella.includes('5 min ago'))
  assert.deepEqual(link(p.cella), [[B1, X]])
  // After the time and before how it went, only in that box, and the same as on its card.
  assert.ok(p.cella.indexOf('5 min ago') < p.cella.indexOf('open the chat') && p.cella.indexOf('open the chat') < p.cella.indexOf('auto-esito'))
  assert.deepEqual(link(p.altre), [])
  assert.deepEqual(link(p.carte).filter((x) => x[1] === X), [[B1, X]])
  // The focus is found again by `data-k`: no two alike on the page.
  const chiavi = [...p.html.matchAll(/data-k="([^"]+)"/g)].map((m) => m[1])
  assert.equal(new Set(chiavi).size, chiavi.length)
  // A failed run that got as far as a chat opens it too.
  assert.deepEqual(link(pagina([corsa(2, 'dispatch_failed', 1, { chatSessionId: X })]).cella), [[B2, X]])
  // No chat, even if an older run had one; an automation without a bot; its bot gone; never run: no link at all.
  const senza = pagina([corsa(1, 'completed', 90, { chatSessionId: S1 }), corsa(1, 'dispatch_failed', 1, { chatSessionId: null })])
  for (const x of [senza, pagina([corsa(5, 'completed', 1, { chatSessionId: X })]), pagina([corsa(1, 'completed', 1, { chatSessionId: X })], { bot: { botId: 'gone', runsIn: 'new' } }), pagina([])]) {
    assert.ok(!x.cella.includes('<button') && !x.cella.includes('open the chat'), x.cella)
    assert.deepEqual(link(x.carte), [])
  }
})

test('the result on the card of an automation: the reply as plain text and its chat, the chat alone, or no row', async () => {
  const { automazioni } = await vistaAutomazioni()
  const base = quadroDi(cliDiUnBot({ altro: { automazioni: [cinque()[0]], corse: [corsa(1, 'completed', 5)] } }))
  const con = (risultato: any, altro = {}) => automazioni({ ...base, automazioni: [{ ...base.automazioni[0], dove: { modo: 'nuova' }, risultato, ...altro }] }, NOW, {})
  // The cards only: the latest run on top has the same link.
  const apre = (h: string) => [...h.slice(h.indexOf('</dl>')).matchAll(/data-apri="([^"]+)"[^>]*>open the chat of that run ›/g)].map((m) => JSON.parse(m[1].replaceAll('&quot;', '"'))).map((x: any) => [x.bot, x.chat])
  const breve = con({ testo: '<img src=x> all good', chat: S2, quando: NOW })
  assert.ok(breve.includes('>result</th>') && breve.includes('&lt;img src=x&gt; all good') && !breve.includes('<img src=x') && !breve.includes('Show more'))
  assert.deepEqual(apre(breve), [[B1, S2]])
  assert.ok(breve.indexOf('>last run</th>') < breve.indexOf('>result</th>') && breve.indexOf('>result</th>') < breve.indexOf('>runs in</th>'))
  // Long: the whole text is there, three lines show, and the rest opens. A Chinese text is long much sooner.
  for (const [t, k] of [['x'.repeat(201), 'tanto'], ['word '.repeat(20), 'medio'], ['字'.repeat(60), 'medio'], ['字'.repeat(201), 'tanto']]) {
    const h = con({ testo: t, chat: S2, quando: NOW })
    assert.ok(h.includes(`class="ris ${k}"`) && h.includes(t) && h.includes('Show more') && h.includes('Show less'), k)
  }
  const sola = con({ testo: null, chat: S2, quando: null })
  assert.ok(sola.includes('>result</th>') && !sola.includes('class="ris'))
  assert.deepEqual(apre(sola), [[B1, S2]])
  for (const r of [null, { testo: null, chat: null, quando: null }]) assert.ok(!con(r).includes('>result</th>'))
  // Its bot is gone: the text stays, with nothing to open; without a text there is no row.
  assert.deepEqual([con({ testo: 'ok then', chat: S2, quando: NOW }, { botId: 'gone' })].map((h) => [h.includes('ok then'), apre(h).length]), [[true, 0]])
  assert.ok(!con({ testo: null, chat: S2, quando: null }, { botId: 'gone' }).includes('>result</th>'))
})

// ---------- to do ----------

/** The storage of the plugin as the panel sees it; `dati` outlives the panel, as in a restart. */
const magazzino = (dati: Record<string, any>) => ({ get: async (k: string) => structuredClone(dati[k] ?? null), set: async (k: string, v: unknown) => void (dati[k] = structuredClone(v)) })

test('the plugin storage: nothing is written before a first good reading, writes keep their order, another window is followed', async () => {
  const { cassetto } = await ilCassetto()
  const pulisci = (x: any) => (Array.isArray(x) ? x : [])
  const dati: Record<string, any> = { k: ['old'] }
  let rotto = true, sente: any = null
  const buono = magazzino(dati)
  const storage = { ...buono, get: async (k: string) => { if (rotto) throw new Error('no'); return buono.get(k) }, onDidChange: (f: any) => void (sente = f) }
  const c = await cassetto({ storage, chiave: 'k', pulisci } as any)
  assert.equal(await c.cambia((l: any) => [...l, 'new']), false)
  assert.deepEqual(dati.k, ['old'])
  rotto = false
  assert.equal(await c.cambia((l: any) => [...l, 'new']), true)
  await Promise.all([c.cambia((l: any) => [...l, 'a']), c.cambia((l: any) => [...l, 'b'])])
  assert.deepEqual([dati.k, c.valore], [['old', 'new', 'a', 'b'], ['old', 'new', 'a', 'b']])
  dati.k = ['from elsewhere']
  sente({ key: 'k' })
  await new Promise((ok) => setTimeout(ok, 5))
  assert.deepEqual(c.valore, ['from elsewhere'])
})

test('the key of an item added to the to-do list finds it, from the queue of one bot and from the queue of all', async () => {
  const V = await import('../panel/viste.js')
  const f = finte()
  for (const settings of [{}, { queueBot: 'Atlas' }]) {
    const { worker } = await monta(f, settings)
    const q = await worker.request('regia.aggiorna')
    const { itemDi } = await import('../panel/todo.js')
    const chiavi = [...V.coda(q, NOW, {}).matchAll(/data-todo="da-voce" data-id="([^"]+)"/g)].map((m: any) => m[1])
    assert.ok(chiavi.length > 3)
    // Pinning is gone: no button on the queue nor on the cards.
    assert.ok(!/fissa/.test(V.coda(q, NOW, {}) + V.ufficio(q, NOW, {})))
    for (const k of chiavi) assert.ok(itemDi(q, k).i, k)
    await worker.deactivate()
  }
})

test('to do: add, edit, order, check, clear; kept across a restart; the link opens its chat and says when it is closed', async () => {
  const { cassetto } = await ilCassetto()
  const D = await import('../panel/todo.js')
  const V = await import('../panel/viste.js')
  const chat = [{ id: S1, title: 'Home', home: true, lastAsked: 'a', lastSaid: 'b', lastActivityAt: NOW - MIN }, { id: S2, title: 'Side', lastAsked: 'c', lastSaid: 'd', lastActivityAt: NOW - 9 * MIN }]
  const con = (chats: object[]) => quadroDi(cliDiUnBot({ chat: chats, item: [voceItem('7', 'needs_you')], casa: [agenteGrezzo(S2, 'done', { stateStartedAt: NOW - 9 * MIN, botLatestRequest: { from: 'person', text: 'c' } })] }))
  const q = con(chat)
  // The default link: the last chat a person wrote in, not the most recent one. «No link» is kept.
  assert.deepEqual([D.chatProposta(q), D.chatScelta(q, undefined), D.chatScelta(q, ''), D.chatScelta(q, S1), D.chatScelta(q, 'gone')], [S2, S2, '', S1, 'gone'])
  const dati: Record<string, any> = {}
  const apri = () => cassetto({ storage: magazzino(dati), chiave: D.CHIAVE_TODO, pulisci: D.todoDa } as any)
  let c = await apri()
  await c.cambia((l: any) => D.aggiungi(l, { id: 'a', testo: '  call   the bank ', chat: D.legameDi(q, S2) }, NOW))
  await c.cambia((l: any) => D.aggiungi(l, { id: 'b', ...D.daAltrove(q, 'chat', S1)! }, NOW))
  await c.cambia((l: any) => D.aggiungi(l, { id: 'c', ...D.daAltrove(q, 'voce', `${B1}:7`)! }, NOW))
  await c.cambia((l: any) => D.aggiungi(l, { id: 'd', testo: '   ' }, NOW))
  await c.cambia((l: any) => D.sposta(D.riscrivi(l, 'a', 'call the bank today'), 'c', -1))
  await c.cambia((l: any) => D.spunta(l, 'b', NOW))
  c = await apri()
  assert.deepEqual(c.valore.map((v: any) => [v.id, v.testo, v.chat?.id, v.fatta]), [['a', 'call the bank today', S2, null], ['c', 'Item 7', S2, null], ['b', 'Home', S1, NOW]])
  assert.equal(D.sposta(c.valore, 'a', -1), c.valore)
  const html = D.vistaTodo(q, NOW, { todo: c.valore })
  assert.ok(html.includes(`&quot;bot&quot;:&quot;${B1}&quot;,&quot;chat&quot;:&quot;${S2}&quot;`) && html.includes('Uno · Side ›') && html.indexOf('Completed') > html.indexOf('Item 7'))
  assert.ok(!html.includes('chat closed') && !D.vistaTodo(q, NOW, { todo: c.valore, todoChiuse: true }).includes('>Home<'))
  // The chat is closed: the entry stays, its link opens nothing. With a silent CLI nobody says so.
  const senza = quadroDi(cliDiUnBot({ chat: [chat[0]] }))
  const dopo = D.vistaTodo(senza, NOW, { todo: c.valore })
  assert.ok(dopo.includes('call the bank today') && dopo.includes('chat closed') && !dopo.includes(`&quot;chat&quot;:&quot;${S2}`))
  assert.equal(D.scaduta(c.valore[0].chat, { ...senza, fonti: { ...senza.fonti, cli: { ...senza.fonti.cli, ok: false } } }), false)
  await c.cambia(D.pulisciFatte)
  assert.deepEqual(dati.todo.map((v: any) => v.id), ['a', 'c'])
  // The tab, before the Automations; the buttons elsewhere.
  const schede = V.schede(q, 2).map((x: any) => x[0])
  assert.equal(schede.indexOf('todo'), schede.indexOf('automazioni') - 1)
  assert.deepEqual(V.schede(q, 2).find((x: any) => x[0] === 'todo'), ['todo', 'To do', 2, ''])
  assert.ok(V.recenti(q, NOW, {}).includes(`data-todo="da-chat" data-id="${S1}"`) && V.coda(q, NOW, {}).includes(`data-todo="da-voce" data-id="${B1}:7"`))
  // What a text says stays text.
  assert.ok(D.vistaTodo(q, NOW, { todo: D.aggiungi([], { id: 'x', testo: '<img src=x>' }, NOW) }).includes('&lt;img src=x&gt;'))
})

const trentuno = (cambi: (c: any, i: number) => object = () => ({})) => quadroDi(cliDiUnBot({ chat: Array.from({ length: 31 }, (_, i) => {
  const c = { id: `55555555-0000-4000-8000-0000000000${10 + i}`, title: `Chat ${i}`, lastAsked: 'x', lastSaid: 'y', lastActivityAt: NOW - (i + 1) * MIN }
  return { ...c, ...cambi(c, i) }
}) }))
const idChat = (i: number) => `55555555-0000-4000-8000-0000000000${10 + i}`
const sceltaNelMenu = (h: string) => [...h.matchAll(/<option value="([^"]*)" selected>([^<]*)</g)].map((m) => [m[1], m[2]])

test('to do: a dragged line lands where it is left, among the open ones only, and the order is in the storage at once', async () => {
  const { cassetto } = await ilCassetto()
  const { cadeDavanti } = await import('../panel/trascina.js')
  const D = await import('../panel/todo.js')
  const righe = [{ id: 'a', alto: 0, basso: 40 }, { id: 'c', alto: 40, basso: 80 }]
  assert.deepEqual([-50, 19, 21, 59, 61, 500].map((y) => cadeDavanti(righe, y)), ['a', 'a', 'c', 'c', '', ''])
  const v = (id: string, fatta: number | null = null) => ({ id, testo: id, nata: NOW, fatta, chat: null })
  const dati: Record<string, any> = { todo: [v('a'), v('x', NOW), v('b'), v('c')] }
  const apri = () => cassetto({ storage: magazzino(dati), chiave: D.CHIAVE_TODO, pulisci: D.todoDa } as any)
  const c = await apri()
  await c.cambia((l: any) => D.posa(l, 'c', 'a'))
  assert.deepEqual(dati.todo.map((x: any) => x.id), ['c', 'x', 'a', 'b'])
  await c.cambia((l: any) => D.posa(l, 'c', ''))
  assert.deepEqual((await apri()).valore.map((x: any) => x.id), ['a', 'x', 'b', 'c'])
  // Left where it was, or in front of a line that is gone: nothing to save.
  for (const [id, davanti] of [['a', 'b'], ['c', ''], ['a', 'gone'], ['gone', 'a'], ['x', 'a']]) assert.equal(D.posa(c.valore, id, davanti), c.valore, `${id} ${davanti}`)
  // A handle on each open line, none on the completed ones, and no arrow buttons.
  const html = D.vistaTodo(quadroDi(cliDiUnBot({})), NOW, { todo: c.valore })
  assert.equal(html.split('data-maniglia').length - 1, 3)
  assert.ok(html.includes('Reorder: b, 2 of 3.') && !/data-todo="(su|giu)"/.test(html))
})

test('to do menu: one group per bot in the order of Orca, the newest chat first in each, no link on top', async () => {
  const D = await import('../panel/todo.js')
  const q = quadroDi(cliDiUnBot({}))
  const bot = ['Zed', 'Alfa', 'Muto', 'Mid'].map((nome, i) => ({ ...q.bot[0], id: `b${i}`, nome, chatAperte: null }))
  const c = (id: string, b: string, min: number, origine = '') => ({ id, bot: b, nome: b, titolo: id, quando: NOW - min * MIN, origine })
  const html = D.vistaTodo({ ...q, bot, conversazioni: [c('m1', 'b3', 1), c('z9', 'b0', 9), c('a5', 'b1', 5, 'persona'), c('z2', 'b0', 2), c('a7', 'b1', 7)] }, NOW, {})
  const menu = html.slice(html.indexOf('<select'), html.indexOf('</select>'))
  assert.deepEqual([...menu.matchAll(/<optgroup label="([^"]+)"|<option value="([^"]*)"/g)].map((m: any) => (m[1] ? '# ' + m[1] : m[2])), ['', '# Zed', 'z2', 'z9', '# Alfa', 'a5', 'a7', '# Mid', 'm1'])
  assert.deepEqual(sceltaNelMenu(html).map(([id]) => id), ['a5'])
  // The six most recent of a bot, never a chat Orca closed; a proposed one older than those stands above the groups.
  const tante = trentuno((_, i) => (i === 2 ? { closed: true } : {}))
  const voci = (h: string) => [...h.matchAll(/<option value="([^"]*)"/g)].map((m) => m[1])
  assert.deepEqual(voci(D.vistaTodo(tante, NOW, {})), ['', ...[0, 1, 3, 4, 5, 6].map(idChat)])
  const vecchia = { ...tante, conversazioni: tante.conversazioni.map((x: any) => (x.id === idChat(9) ? { ...x, origine: 'persona' } : x)) }
  assert.deepEqual(voci(D.vistaTodo(vecchia, NOW, {})), ['', ...[9, 0, 1, 3, 4, 5, 6].map(idChat)])
})

test('to do menu: a chat picked by hand stays picked and visible when the others move ahead of it', async () => {
  const D = await import('../panel/todo.js')
  const q = trentuno(), vista = { todoChat: idChat(19), todoLegame: D.legameDi(q, idChat(19)) }
  assert.deepEqual(sceltaNelMenu(D.vistaTodo(q, NOW, vista)), [[idChat(19), 'Uno · Chat 19']])
  const dopo = trentuno((_, i) => (i === 25 ? { lastActivityAt: NOW } : {}))
  const html = D.vistaTodo(dopo, NOW, vista)
  assert.deepEqual(sceltaNelMenu(html), [[idChat(19), 'Uno · Chat 19']])
  assert.equal(html.split(`<option value="${idChat(19)}"`).length - 1, 1)
  assert.deepEqual([D.legameNuovo(dopo, vista.todoChat, vista.todoLegame).chat!.id, D.legameNuovo(dopo, vista.todoChat, vista.todoLegame).scaduta], [idChat(19), false])
  // Open, but no longer among the chats of the picture: what was known when it was picked is used.
  const fuori = { ...dopo, conversazioni: dopo.conversazioni.filter((c: any) => c.id !== idChat(19)) }
  assert.deepEqual(sceltaNelMenu(D.vistaTodo(fuori, NOW, vista)), [[idChat(19), 'Uno · Chat 19']])
})

test('to do: editing changes the linked chat, on completed entries too; untouched it stays, also when closed', async () => {
  const { cassetto } = await ilCassetto()
  const D = await import('../panel/todo.js')
  const q = trentuno((_, i) => (i === 19 ? { closed: true } : {}))
  const prima = D.legameDi(trentuno(), idChat(19))
  const v = (id: string, chat: any, fatta: number | null = null) => ({ id, testo: id, nata: NOW, fatta, chat })
  const dati: Record<string, any> = { todo: [v('a', D.legameDi(q, idChat(1))), v('b', prima, NOW), v('c', D.legameDi(q, idChat(12))), v('d', null)] }
  const apri = () => cassetto({ storage: magazzino(dati), chiave: D.CHIAVE_TODO, pulisci: D.todoDa } as any)
  const c = await apri()
  // What the row being edited offers: the same menu as a new one, with its own chat picked.
  const menu = (id: string, altro = {}) => {
    const h = D.vistaTodo(q, NOW, { todo: c.valore, todoModifica: id, ...altro }), i = h.indexOf('data-todo-chat="modifica"')
    return h.slice(i, h.indexOf('</select>', i))
  }
  assert.deepEqual(['a', 'b', 'c', 'd'].map((id) => sceltaNelMenu(menu(id))[0]), [[idChat(1), 'Uno · Chat 1'], [idChat(19), 'chat closed · Uno · Chat 19'], [idChat(12), 'Uno · Chat 12'], ['', 'No linked chat']])
  assert.deepEqual([...menu('a').matchAll(/<option value="([^"]*)"/g)].map((m) => m[1]), ['', ...[0, 1, 2, 3, 4, 5].map(idChat)])
  assert.equal(sceltaNelMenu(menu('a', { todoModificaChat: idChat(4) }))[0][0], idChat(4))
  // Saved: the right id, kept across a restart. Untouched: nothing to write, even with its chat closed.
  const salva = (id: string, scelta?: string) => c.cambia((l: any) => D.ricollega(l, id, D.legameModificato(q, l.find((x: any) => x.id === id), scelta).chat))
  await salva('a', idChat(4)); await salva('c', ''); await salva('d', idChat(0))
  const cosi = c.valore
  await salva('b')
  assert.equal(c.valore, cosi)
  await salva('b', idChat(2))
  assert.deepEqual((await apri()).valore.map((x: any) => [x.id, x.chat?.id ?? null, x.fatta]), [['a', idChat(4), null], ['b', idChat(2), NOW], ['c', null, null], ['d', idChat(0), null]])
  // Picked while open, closed before saving: it says so instead of saving.
  assert.equal(D.legameModificato(q, c.valore[0], idChat(19), prima).scaduta, true)
})

test('to do menu: a picked chat that closes is said to be closed, and never replaced with another one', async () => {
  const D = await import('../panel/todo.js')
  const q = trentuno(), vista = { todoChat: idChat(19), todoLegame: D.legameDi(q, idChat(19)) }
  const chiusa = trentuno((_, i) => (i === 19 ? { closed: true } : {}))
  assert.equal(D.chatScelta(chiusa, idChat(19)), idChat(19))
  const html = D.vistaTodo(chiusa, NOW, vista)
  assert.deepEqual(sceltaNelMenu(html), [[idChat(19), 'chat closed · Uno · Chat 19']])
  assert.ok(html.includes('pick another one'))
  assert.equal(D.legameNuovo(chiusa, vista.todoChat, vista.todoLegame).scaduta, true)
  assert.deepEqual(D.legameNuovo(chiusa, '', null), { chat: null, scaduta: false })
  assert.equal(D.legameNuovo(chiusa, idChat(3), null).chat!.id, idChat(3))
})

test('to do menu: never touched, the proposed chat follows the latest one a person wrote in', async () => {
  const D = await import('../panel/todo.js')
  const q = trentuno()
  const con = (i: number) => ({ ...q, conversazioni: q.conversazioni.map((c: any) => (c.id === idChat(i) ? { ...c, origine: 'persona' } : c)) })
  for (const i of [4, 28]) {
    assert.deepEqual(sceltaNelMenu(D.vistaTodo(con(i), NOW, {})).map(([id]) => id), [idChat(i)])
    assert.equal(D.legameNuovo(con(i), undefined).chat!.id, idChat(i))
  }
  assert.deepEqual(D.legameNuovo(q, undefined), { chat: null, scaduta: false })
})

test('the words of a to-do stay in the plugin storage: not in the log, not in the picture, not in a command, a notification or a request to the worker', async () => {
  const PAROLA = 'pay-the-secret-invoice'
  const f = finte()
  const { worker, host } = await monta(f, {}, { todo: [{ id: 'a', testo: PAROLA, nata: NOW, fatta: null, chat: null }] })
  const q = await worker.request('regia.aggiorna')
  const uscito = JSON.stringify([q, f.lanci, f.invii, host.callsOf('notifications.show'), host.callsOf('statusBar.update'), worker.logs ?? []])
  assert.ok(!uscito.includes(PAROLA))
  assert.deepEqual((host.data().storage as any).todo[0].testo, PAROLA)
  // The worker never names the keys; the panel never logs a to-do nor hands one to a request.
  const leggi = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
  for (const p of ['./worker.ts', './fonti.ts', './norma.ts']) assert.ok(!/['"]todo['"]/.test(leggi(p)), p)
  for (const p of ['../panel/todo.js', '../panel/cassetto.js']) assert.ok(!/console\.|plugin\.request|\.log\(/.test(leggi(p)), p)
  assert.deepEqual([...leggi('../panel/regia.js').matchAll(/(?:console\.\w+|plugin\s*\.request)\([^\n]*/g)].map((m) => m[0]).filter((x) => /todo/i.test(x)), [])
})

// ---------- the failed runs: never twice, and nothing of when the notifications were off ----------

const fallito = (automazione: string, minuto: number) => ({ id: `${automazione}-${minuto}`, automazione, nome: automazione, bot: 'Uno', perche: 'spedizione' as const, quando: NOW + minuto * MIN })
/** From one round to the next through the storage, as the worker does. */
const avanti = (stato: any, giri: any[], minuto: number, attivi = true) => falliteNuove(stato && statoFalliteDa(JSON.parse(JSON.stringify(stato))), giri, NOW + minuto * MIN, attivi)

test('a failure already said is not said again however many others fail after it, and the memory stays bounded', () => {
  // A fails once, B every minute. Orca gives the last 100 runs, and the last run of A is kept beside them.
  let stato = avanti(null, [], 0).stato
  const diA: number[] = [], deB: any[] = []
  let massimo = 0, dette = 0
  for (let m = 1; m <= 1500; m++) {
    if (m > 1) deB.push(fallito('B', m))
    const r = avanti(stato, [...deB.slice(-100), fallito('A', 1)], m)
    if (r.daDire.some((x) => x.nome === 'A')) diA.push(m)
    dette += r.daDire.filter((x) => x.nome === 'B').reduce((n, x) => n + x.quante, 0)
    massimo = Math.max(massimo, r.stato.viste.length)
    stato = r.stato
  }
  assert.deepEqual(diA, [1])
  assert.ok(massimo <= 600)
  // Every failure of B is still counted, once (the last ones wait for their notification).
  assert.equal(dette + stato.per.B.quante, 1499)
  // What an earlier version kept, ids only, still counts as said.
  const vecchio = statoFalliteDa({ dal: NOW, viste: ['A-1'], per: {}, nuove: [] })
  assert.equal(falliteNuove(vecchio, [fallito('A', 1)], NOW + 5 * MIN).daDire.length, 0)
})

test('a failure while the notifications are off is marked but never sent, also once they are on again', () => {
  const giri = [fallito('A', 1)]
  let r = avanti(avanti(null, [], 0).stato, giri, 1)
  assert.equal(r.daDire.length, 1)
  giri.push(fallito('A', 2))
  r = avanti(r.stato, giri, 2, false)
  assert.deepEqual([r.daDire.length, r.stato.nuove.length], [0, 2])
  // On again at minute 5; at 6 comes a reading with one more run, failed at 4, when they were still off.
  r = avanti(r.stato, giri, 5)
  assert.equal(r.daDire.length, 0)
  giri.push(fallito('A', 4))
  for (const m of [6, 11, 12, 13, 30]) {
    r = avanti(r.stato, giri, m)
    assert.deepEqual([m, r.daDire.length], [m, 0])
  }
  assert.equal(r.stato.nuove.length, 3)
  // A new one is said, alone.
  giri.push(fallito('A', 31))
  r = avanti(r.stato, giri, 31)
  assert.deepEqual(r.daDire.map((x) => x.quante), [1])
  // One that was waiting its ten minutes when they were switched off is not sent later either.
  giri.push(fallito('A', 33))
  r = avanti(avanti(r.stato, giri, 33).stato, giri, 34, false)
  for (const m of [35, 45, 60]) {
    r = avanti(r.stato, giri, m)
    assert.equal(r.daDire.length, 0)
  }
})

test('worker: switching the notifications off and on again sends neither the failed runs nor the long waits of meanwhile', async () => {
  let ora = NOW, giri: any[] = []
  const f = finte()
  f.dip.adesso = () => ora
  const lancia = f.dip.lancia
  f.dip.lancia = async (e, a, ...r) => {
    const c = a.filter((x) => x !== '--json').join(' ')
    if (c === 'automations list') return JSON.stringify({ ok: true, result: { automations: cinque() } })
    if (c.startsWith('automations runs')) return JSON.stringify({ ok: true, result: { runs: c.includes('--id') ? [] : giri } })
    return lancia(e, a, ...r)
  }
  // Each switch is a restart with the same storage: the setting is read again at every round anyway.
  let m = await monta(f, { notifications: true }, { 'sollecito.minuti': 0 })
  const passa = async (notifications: boolean) => {
    const salvato = structuredClone(m.host.data().storage)
    await m.worker.deactivate()
    m = await monta(f, { notifications }, salvato)
  }
  const giro = async (minuto: number) => {
    ora = NOW + minuto * MIN
    return m.worker.request('regia.aggiorna')
  }
  await giro(0)
  giri = [corsa(1, 'dispatch_failed', -1, { id: 'on-1' })]
  await giro(1)
  assert.equal(avvisiCon(m.host, 'automation').length, 1)
  await passa(false)
  giri = [corsa(1, 'dispatch_failed', -2, { id: 'off-1' }), ...giri]
  assert.equal((await giro(2)).falliteNuove, 2)
  assert.equal(m.host.callsOf('notifications.show').length, 0)
  await passa(true)
  // Still marked on the tab, and not sent when the ten minutes are over.
  for (const minuto of [3, 11, 12, 13]) assert.equal((await giro(minuto)).falliteNuove, 2)
  assert.equal(avvisiCon(m.host, 'automation').length, 0)
  await m.worker.deactivate()
  // The same for the waits: past their time while off, they are not sent once on again.
  m = await monta(finte(), { notifications: false }, {})
  assert.ok((await m.worker.request('regia.aggiorna')).sollecito)
  await passa(true)
  assert.ok((await giro(0)).sollecito)
  assert.equal(avvisiCon(m.host, 'waited on you').length, 0)
})

test('the four numbers of the queue add up to its open items: waiting ones have their own, third', async () => {
  const [viste]: string[] = ['../panel/viste.js']
  const V = await import(viste)
  // The four statuses `bot item list` gives for open items.
  const q = quadroDi(cliDiUnBot({ item: ['waiting', 'needs_you', 'planned', 'in_progress', 'waiting'].map((status, i) => ({ uid: `w${i}`, number: i + 1, title: `Item ${i}`, status })) }))
  const conti = (h: string) => [...h.matchAll(/data-k="conto:(\w+)" aria-pressed="(\w+)"[^>]*><b class="num">(\d+)</g)].map((m) => m.slice(1).join(' '))
  const righe = (h: string) => h.match(/<li class="voce /g)?.length ?? 0
  assert.deepEqual(conti(V.coda(q, NOW)), ['decidere false 1', 'corso false 1', 'attesa false 2', 'previste false 1'])
  assert.equal(q.coda.voci.length, 5)
  // It filters, together with the bot picked in the menu, and a second click clears it.
  const h = V.coda(q, NOW, { filtro: 'attesa', progetto: q.coda.progetti[0] }) as string
  assert.ok(righe(h) === 2 && h.includes('data-filtro-coda="" data-k="conto:attesa" aria-pressed="true"'))
  // «today», the number that is gone, filters nothing.
  assert.equal(V.coda(q, NOW, { filtro: 'oggi' }), V.coda(q, NOW))
})

test('the queue counts the planned items too, and that number filters the lanes like the other three', async () => {
  const [viste, testi]: string[] = ['../panel/viste.js', '../panel/testi.js']
  const V = await import(viste), { impostaLingua } = await import(testi)
  const q = quadro()
  const previste = q.coda.voci.filter((v) => v.stato === 'planned').length
  const html = V.coda(q, NOW) as string
  const conti = (h: string) => [...h.matchAll(/data-filtro-coda="(\w*)" data-k="conto:(\w+)" aria-pressed="(\w+)"[^>]*><b class="num">(\d+)<\/b><span>([^<]+)</g)].map((m) => m.slice(1))
  assert.ok(previste > 0)
  assert.deepEqual(conti(html), [['decidere', 'decidere', 'false', String(q.coda.aspettano), 'to decide'], ['corso', 'corso', 'false', String(q.coda.inCorso), 'in progress'], ['attesa', 'attesa', 'false', String(q.coda.voci.filter((v) => v.stato === 'waiting').length), 'waiting'], ['previste', 'previste', 'false', String(previste), 'planned']])
  // The number is the same as the rows marked «planned» in the lanes, and pressing it leaves only those.
  const righe = (h: string) => [h.match(/<li class="voce /g)?.length ?? 0, h.match(/<span class="st c-previsto">/g)?.length ?? 0]
  assert.deepEqual(righe(html), [q.coda.voci.length, previste])
  const filtrata = V.coda(q, NOW, { filtro: 'previste' }) as string
  assert.deepEqual(righe(filtrata), [previste, previste])
  assert.deepEqual(conti(filtrata)[3].slice(0, 3), ['', 'previste', 'true'])
  // With none planned: a zero, and the empty lanes say so.
  const senza = { ...q, coda: { ...q.coda, voci: q.coda.voci.filter((v) => v.stato !== 'planned') } }
  assert.equal(conti(V.coda(senza, NOW))[3][3], '0')
  assert.ok((V.coda(senza, NOW, { filtro: 'previste' }) as string).includes('Nothing planned'))
  try {
    impostaLingua('zh-TW')
    assert.equal(conti(V.coda(q, NOW))[3][4], '已規劃')
  } finally {
    impostaLingua('en')
  }
})

// ---------- to do: the planned items, added by themselves ----------
const ilTodo = async (): Promise<any> => { const dove: string = '../panel/todo.js'; return import(dove) }
const contaId = () => { let n = 0; return () => `n${++n}` }
/** One bot with those items, read for real in this picture unless `altro` says otherwise. */
const conPrevisti = (item: object[], tutti: object[] = [], altro: object = {}) => ({ ...quadroDi(cliDiUnBot({ item, tutti })), itemLetti: [B1], ...altro })
/** The same picture, read at that time. */
const lettoAlle = (q: any, quando: number) => ({ ...q, fonti: { ...q.fonti, cli: { ...q.fonti.cli, quando } } })
const mandaAvanti = (D: any, id = contaId()) => (q: any, s: any, ora = NOW) => D.prossimoGiro(q, s.lista, s.messi, ora, id)

test('planned to do (a, e): every planned item gets one entry, with its title, its chat and the word planned; the ones already there at the start too', async () => {
  const D = await ilTodo()
  const q = conPrevisti([voceItem('1', 'planned'), voceItem('2', 'planned'), voceItem('3', 'in_progress'), voceItem('4', 'needs_you')]), va = mandaAvanti(D)
  const s = va(q, { lista: [], messi: {} })
  assert.deepEqual(s.lista.map((v: any) => [v.testo, v.chat.id, v.item, v.auto, v.fatta]), [['Item 1', S2, `${B1}:1`, 2, null], ['Item 2', S2, `${B1}:2`, 2, null]])
  // The same words and link as the button of the queue.
  const { testo, chat } = D.daAltrove(q, 'voce', `${B1}:1`)
  assert.deepEqual([s.lista[0].testo, s.lista[0].chat], [testo, chat])
  // Nothing new: the same objects, so nothing is written. What is saved reads back the same.
  const poi = va(q, s)
  assert.ok(poi.lista === s.lista && poi.messi === s.messi)
  assert.deepEqual([D.todoDa(structuredClone(s.lista)), D.autoDa(structuredClone(s.messi))], [s.lista, s.messi])
  const segni = (lista: any) => D.vistaTodo(q, NOW, { todo: lista }).split('class="todo-previsto"').length - 1
  assert.equal(segni(s.lista), 2)
  assert.equal(segni(D.aggiungi([], { id: 'm', testo: 'by hand' }, NOW)), 0)
})

test('planned to do: only what has been planned and still for five minutes, with no worker on it, is added', async () => {
  const D = await ilTodo()
  const T0 = NOW, vuoto = { lista: [], messi: {} }
  assert.equal(D.ATTESA_PREVISTO_MS, 5 * MIN)
  const nato = (stato: string, altro: object = {}) => conPrevisti([voceItem('1', stato, { createdAt: T0, lastActivityAt: T0, ...altro })])
  // Planned for ten seconds, then a worker takes it: never added, however long it goes on.
  const va = mandaAvanti(D)
  let s: any = vuoto
  for (const [stato, dopo] of [['planned', 0], ['planned', 9_000], ['in_progress', 10_000], ['in_progress', 20 * MIN]] as const) s = va(lettoAlle(nato(stato, stato === 'planned' ? {} : { lastActivityAt: T0 + 10_000 }), T0 + dopo), s, T0 + dopo)
  assert.deepEqual(s, vuoto)
  // Planned and still: added at five minutes, not before. Back to planned: the five minutes start from that change, not from its birth.
  const quanti = (q: any, ora: number) => va(lettoAlle(q, ora), vuoto, ora).lista.length
  assert.deepEqual([quanti(nato('planned'), T0 + 5 * MIN - 1), quanti(nato('planned'), T0 + 5 * MIN)], [0, 1])
  const tornato = nato('planned', { lastActivityAt: T0 + 60 * MIN })
  assert.deepEqual([quanti(tornato, T0 + 64 * MIN), quanti(tornato, T0 + 65 * MIN)], [0, 1])
  // A panel just opened may get a picture read ten seconds after the birth, twenty minutes ago: it says nothing of now.
  assert.equal(va(lettoAlle(nato('planned'), T0 + 10_000), vuoto, T0 + 20 * MIN).lista.length, 0)
  // No last change: its birth.
  assert.deepEqual([4, 5].map((m) => quanti(nato('planned', { lastActivityAt: null }), T0 + m * MIN)), [0, 1])
  // A worker on it, working or waiting for an answer: no. One that has finished, or a plain link: yes.
  const con = (l: object) => quanti(nato('planned', { links: [{ kind: 'dispatch', ref: 'ctx_1', title: 'w', ...l }] }), T0 + 60 * MIN)
  assert.deepEqual([con({ state: 'working', startedAt: T0 }), con({ state: 'waiting', startedAt: T0, settledAt: null }), con({ state: 'completed', startedAt: T0, settledAt: T0 + MIN }), con({ kind: 'pr', state: 'open' })], [0, 0, 1, 1])
})

test('planned to do: with no time at all from Orca, it counts from when the panel first saw it planned', async () => {
  const D = await ilTodo()
  const q = (stato: string) => conPrevisti([voceItem('1', stato, { createdAt: null, lastActivityAt: null })])
  const dati: Record<string, any> = {}, c = await D.cassettoTodo({ storage: magazzino(dati), turno: async (fai: any) => fai(() => true), nuovoId: contaId() })
  const quanti: number[] = []
  // Started in the middle: it starts over.
  for (const [stato, m] of [['planned', 0], ['in_progress', 3], ['planned', 4], ['planned', 8], ['planned', 9]] as const) {
    await c.previsti(lettoAlle(q(stato), NOW + m * MIN), NOW + m * MIN)
    quanti.push(c.valore.length)
  }
  assert.deepEqual(quanti, [0, 0, 0, 0, 1])
})

test('planned to do: entries added by the earlier rule are looked at once: out if they would not enter now; those added by hand all stay', async () => {
  const D = await ilTodo()
  const voce = (id: string, altro: object = {}) => ({ id, testo: id, nata: NOW, fatta: null, chat: null, ...altro })
  const k = (n: number) => `${B1}:${n}`, ieri = (n: number, altro: object = {}) => voce(`auto ${n}`, { item: k(n), auto: true, ...altro })
  // 1 still planned; 2 just born; 3 started; 4 done; 5 has a worker; 6 cannot be known; 7, 8 and 9 by hand, on items that would not enter.
  const mano = [voce('typed'), voce('from the queue', { item: k(7) }), voce('from the queue, done', { item: k(8), fatta: NOW + 1 }), voce('same item', { item: k(3) }), voce('typed and done', { fatta: NOW + 2 })]
  const dati: Record<string, any> = {
    todo: [ieri(3), mano[0], ieri(1), mano[1], ieri(2), mano[2], ieri(4), ieri(5), mano[3], ieri(6), mano[4], ieri(9, { fatta: NOW + 3 })],
    todoAuto: Object.fromEntries([1, 2, 3, 4, 5, 6, 9].map((n) => [k(n), NOW]))
  }
  const quadro = (uno = 'planned', altro: object = {}) => conPrevisti([
    voceItem('1', uno), voceItem('2', 'planned', { createdAt: NOW, lastActivityAt: NOW }), voceItem('3', 'in_progress'), voceItem('7', 'in_progress'), voceItem('9', 'in_progress'),
    voceItem('5', 'planned', { links: [{ kind: 'dispatch', ref: 'ctx_1', title: 'w', state: 'working', startedAt: NOW }] })
  ], [chiuso('4', 'done'), chiuso('8', 'done')], { itemLetti: [], ...altro })
  const m = magazzino(dati)
  let scritte = 0
  const storage = { ...m, set: async (c: string, v: unknown) => { scritte++; await m.set(c, v) } }
  const apri = () => D.cassettoTodo({ storage, turno: async (fai: any) => fai(() => true), nuovoId: contaId() })
  const prima = await apri()
  // The CLI is silent: nothing is touched.
  const muto = quadro()
  await prima.previsti({ ...muto, fonti: { ...muto.fonti, cli: { ...muto.fonti.cli, ok: false } } }, NOW)
  assert.deepEqual([prima.valore.length, scritte], [12, 0])
  await prima.previsti(quadro(), NOW)
  assert.deepEqual(dati.todo.map((v: any) => [v.id, v.auto]), [['typed', undefined], ['auto 1', 2], ['from the queue', undefined], ['from the queue, done', undefined], ['same item', undefined], ['auto 6', true], ['typed and done', undefined]])
  assert.deepEqual(dati.todo.filter((v: any) => !v.auto), mano)
  // Once: another opening writes nothing, and what is started afterwards is checked, not taken out.
  const fatte = scritte, poi = await apri()
  await poi.previsti(quadro(), NOW)
  assert.equal(scritte, fatte)
  await poi.previsti(quadro('in_progress'), NOW + 9)
  assert.deepEqual([dati.todo.length, dati.todo[1].id, dati.todo[1].fatta], [7, 'auto 1', NOW + 9])
  // The one that was only too young is not forgotten: it enters when its time comes. The unknown one goes when it is known.
  await poi.previsti(lettoAlle(quadro('in_progress', { itemLetti: [B1] }), NOW + 5 * MIN), NOW + 5 * MIN)
  assert.deepEqual(dati.todo.filter((v: any) => v.item && !mano.some((x) => x.id === v.id)).map((v: any) => v.testo), ['auto 1', 'Item 2'])
  assert.deepEqual(dati.todo.filter((v: any) => mano.some((x) => x.id === v.id)), mano)
})

test('planned to do (b): it is moved, edited and deleted like any other, and a deleted one never comes back', async () => {
  const D = await ilTodo()
  const q = conPrevisti([voceItem('1', 'planned'), voceItem('2', 'planned')]), va = mandaAvanti(D)
  const s = va(q, { lista: [], messi: {} })
  const mosse = D.riscrivi(D.posa(s.lista, 'n2', 'n1'), 'n1', 'my words')
  assert.equal(va(q, { ...s, lista: mosse }).lista, mosse)
  assert.deepEqual(mosse.map((v: any) => [v.id, v.testo, v.auto]), [['n2', 'Item 2', 2], ['n1', 'my words', 2]])
  const senza = D.togli(mosse, 'n1')
  assert.equal(va(q, { ...s, lista: senza }).lista, senza)
  // Checked by hand and cleared: not back either, also when it is started and then planned again.
  const pulita = D.pulisciFatte(D.spunta(senza, 'n2', NOW))
  const partita = va(conPrevisti([voceItem('1', 'in_progress'), voceItem('2', 'in_progress')]), { ...s, lista: pulita })
  assert.deepEqual(va(q, partita).lista, [])
})

test('planned to do (c): an item already added by hand is not added again, not even one saved before entries had their item', async () => {
  const D = await ilTodo()
  const q = conPrevisti([voceItem('1', 'planned'), voceItem('2', 'planned')]), va = mandaAvanti(D)
  const vecchia = { id: 'old', testo: 'Item 2', nata: 5, fatta: null, chat: { id: S2, bot: B1, nome: 'Uno', titolo: 'Side' } }
  const lista = D.riscrivi(D.aggiungi(D.todoDa([vecchia]), { id: 'm', ...D.daAltrove(q, 'voce', `${B1}:1`) }, NOW), 'm', 'reworded')
  assert.deepEqual(lista[0], vecchia)
  const s = va(q, { lista, messi: {} })
  assert.equal(s.lista, lista)
  // Deleted by hand: it does not come back as an automatic one.
  assert.deepEqual(va(q, { ...s, lista: [] }).lista, [])
})

test('planned to do (d): when the item is started, closed, canceled or gone its entry is checked; the ones added by hand are not', async () => {
  const D = await ilTodo()
  const ids = ['1', '2', '3', '4', '5'], va = mandaAvanti(D)
  const s = va(conPrevisti(ids.map((n) => voceItem(n, 'planned'))), { lista: [], messi: {} })
  const mano = D.aggiungi(s.lista, { id: 'm', testo: 'by hand', chat: null, item: `${B1}:1` }, NOW)
  const dopo = conPrevisti([voceItem('1', 'in_progress'), voceItem('5', 'planned')], [chiuso('2', 'done'), chiuso('3', 'canceled')])
  const r = va(dopo, { ...s, lista: mano }, NOW + 9)
  assert.deepEqual(r.lista.map((v: any) => v.fatta), [NOW + 9, NOW + 9, NOW + 9, NOW + 9, null, null])
  // Opened again by hand: it stays open.
  const riaperta = D.spunta(r.lista, 'n1', null)
  assert.equal(va(dopo, { ...r, lista: riaperta }).lista, riaperta)
})

test('planned to do: what cannot be read is not «no longer planned», and nothing is checked', async () => {
  const D = await ilTodo()
  const pieno = conPrevisti([voceItem('1', 'planned')]), va = mandaAvanti(D), s = va(pieno, { lista: [], messi: {} })
  const vuoto = conPrevisti([]), cli = (x: object) => ({ ...vuoto, fonti: { ...vuoto.fonti, cli: { ...vuoto.fonti.cli, ...x } } })
  const casi: Record<string, any> = {
    'the CLI is silent': cli({ ok: false }),
    'an old list of bots': cli({ parziale: { secondi: 9, da: NOW } }),
    'the items of this bot were not read': { ...vuoto, itemLetti: [B2] },
    'a worker that does not say which were read': { ...vuoto, itemLetti: undefined },
    'the bot is not listed': { ...vuoto, bot: vuoto.bot.filter((b: any) => b.id !== B1) },
    'its server does not answer': { ...vuoto, bot: vuoto.bot.map((b: any) => ({ ...b, server: { nome: 's', via: 's', vecchio: true } })) },
    'the closed ones still say planned': conPrevisti([], [voceItem('1', 'planned')])
  }
  for (const [nome, q] of Object.entries(casi)) assert.equal(va(q, s).lista, s.lista, nome)
  assert.equal(va(vuoto, s).lista[0].fatta, NOW)
})

test('planned to do: the memory of what was added has a limit, drops first what is no longer planned, and room is left to write by hand', async () => {
  const D = await ilTodo()
  const vecchi = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`${B1}:${1000 + i}`, NOW + i]))
  const q = conPrevisti([voceItem('1000', 'planned'), voceItem('1', 'planned')]), s = mandaAvanti(D)(q, { lista: [], messi: vecchi })
  assert.equal(Object.keys(s.messi).length, 500)
  // 1000 is the oldest, but still planned: it stays known, so it does not come back.
  assert.deepEqual([`${B1}:1000`, `${B1}:1`, `${B1}:1001`].map((k) => k in s.messi), [true, true, false])
  assert.deepEqual(s.lista.map((v: any) => v.testo), ['Item 1'])
  assert.equal(Object.keys(D.autoDa({ ...vecchi, a: 1, b: 2, c: 'x' })).length, 500)
  for (const x of [null, [], 'x', 3]) assert.deepEqual(D.autoDa(x), {})
  const tanti = mandaAvanti(D)(conPrevisti(Array.from({ length: 400 }, (_, i) => voceItem(String(i + 1), 'planned'))), { lista: [], messi: {} })
  assert.deepEqual([tanti.lista.length, Object.keys(tanti.messi).length], [250, 250])
})

test('planned to do: two panels and the turn of the worker: no double entries, and an edit made meanwhile is never covered', async () => {
  const D = await ilTodo()
  const { worker } = await monta(finte(), {})
  const chiedi = (x: any) => (worker as any).request('regia.turno', x)
  const dati: Record<string, any> = {}, id = contaId(), q = conPrevisti([voceItem('1', 'planned'), voceItem('2', 'planned')])
  // A slow storage, so that two writers do overlap; no event, the worst case.
  const lento = () => new Promise((ok) => setTimeout(ok, 3)), m = magazzino(dati)
  const storage = { get: async (k: string) => { const v = await m.get(k); await lento(); return v }, set: async (k: string, v: unknown) => { await lento(); await m.set(k, v) } }
  const pannello = () => D.cassettoTodo({ storage, turno: D.conTurno(chiedi), nuovoId: id })
  const a = await pannello(), b = await pannello()
  await Promise.all([a.previsti(q, NOW), b.previsti(q, NOW)])
  assert.deepEqual(dati.todo.map((v: any) => v.testo), ['Item 1', 'Item 2'])
  // While one adds the third by itself, the other reorders and rewrites.
  const [uno, due] = dati.todo.map((v: any) => v.id), tre = conPrevisti([voceItem('1', 'planned'), voceItem('2', 'planned'), voceItem('3', 'planned')])
  const esiti = await Promise.all([a.previsti(tre, NOW), b.cambia((l: any) => D.posa(l, due, uno)), b.cambia((l: any) => D.riscrivi(l, uno, 'mine')), a.previsti(tre, NOW), b.previsti(tre, NOW)])
  assert.deepEqual(esiti.slice(1, 3), [true, true])
  assert.deepEqual(dati.todo.map((v: any) => v.testo), ['Item 2', 'mine', 'Item 3'])
  // Without the worker an edit by hand is still saved; the automatic one waits.
  const sola = await D.cassettoTodo({ storage, turno: D.conTurno(async () => { throw new Error('no') }), nuovoId: id })
  await sola.previsti(conPrevisti([voceItem('9', 'planned')]), NOW)
  assert.equal(await sola.cambia((l: any) => D.togli(l, uno)), true)
  assert.deepEqual(dati.todo.map((v: any) => v.testo), ['Item 2', 'Item 3'])
  // A storage that does not answer: nothing is written over what is there.
  const rotta = await D.cassettoTodo({ storage: { ...storage, get: async () => { throw new Error('no') } }, turno: D.conTurno(chiedi), nuovoId: id })
  await rotta.previsti(q, NOW)
  assert.equal(await rotta.cambia(() => []), false)
  assert.equal(dati.todo.length, 2)
  // The picture says which bots had their items read, and only keys and times are kept beside the list.
  assert.ok(Array.isArray(((await worker.request('regia.aggiorna')) as any).itemLetti))
  assert.ok(Object.entries(dati.todoAuto).every(([k, n]) => k.startsWith(B1 + ':') && typeof n === 'number'))
})

test('planned to do: a full page of items is not the whole list, so what is missing from it is not checked; from a short page it is', async () => {
  const D = await ilTodo()
  const id = BOTS.bolt.id, f = finte(), lancia = f.dip.lancia
  const pagina = (n: number, altro: object = {}) => ({ counts: {}, items: Array.from({ length: n }, (_, i) => voceItem(String(100 + i), 'in_progress')), ...altro })
  let ora: object = { counts: {}, items: [voceItem('1', 'planned')] }
  f.dip.lancia = async (exe: any, argomenti: any, ...resto: any[]) => {
    const riga = argomenti.join(' ')
    if (!riga.startsWith(`bot item list --bot ${id}`)) return (lancia as any)(exe, argomenti, ...resto)
    return JSON.stringify({ ok: true, result: riga.includes('--all') ? pagina(50) : ora }) as any
  }
  const { worker } = await monta(f)
  const leggi = async (): Promise<any> => worker.request('regia.aggiorna')
  const va = mandaAvanti(D), k = `${id}:1`, s = va(await leggi(), { lista: [], messi: {} })
  const sua = (r: any) => r.lista.find((v: any) => v.item === k)
  assert.equal(sua(s).fatta, null)
  // Pushed off the first page by fifty newer ones, or a page that says there is another.
  for (const piena of [pagina(50), pagina(3, { nextCursor: 'x' })]) {
    ora = piena
    const q = await leggi()
    assert.deepEqual([q.itemLetti.includes(id), q.bot.find((b: any) => b.id === id).item.length > 0, sua(va(q, s)).fatta], [false, true, null])
  }
  ora = pagina(49)
  const q = await leggi()
  assert.deepEqual([q.itemLetti.includes(id), sua(va(q, s, NOW + 5)).fatta], [true, NOW + 5])
})

test('to do: checking by hand says done, not the opposite: together with the automatic check, in either order, it ends up done', async () => {
  const D = await ilTodo()
  const prima = conPrevisti([voceItem('1', 'planned')]), dopo = conPrevisti([voceItem('1', 'in_progress')])
  for (const ordine of ['auto', 'mano']) {
    const dati: Record<string, any> = {}, m = magazzino(dati), turno = async (fai: any) => fai(() => true)
    const apri = () => D.cassettoTodo({ storage: m, turno, nuovoId: contaId() })
    const a = await apri()
    await a.previsti(prima, NOW)
    const b = await apri()
    const mano = () => b.cambia((l: any) => D.spunta(l, 'n1', NOW + 1)), auto = () => a.previsti(dopo, NOW + 2)
    // `b` still shows it open when it is pressed.
    assert.equal(b.valore[0].fatta, null)
    for (const fai of ordine === 'auto' ? [auto, mano] : [mano, auto]) await fai()
    assert.equal(dati.todo[0].fatta, ordine === 'auto' ? NOW + 2 : NOW + 1, ordine)
    assert.equal(b.valore[0].fatta === null, false)
    // Read again, and round again: still done.
    const c = await apri()
    await c.previsti(dopo, NOW + 3)
    assert.deepEqual([c.valore.length, c.valore[0].fatta === null], [1, false])
  }
  const l = D.spunta(D.aggiungi([], { id: 'x', testo: 'x' }, NOW), 'x', NOW)
  assert.equal(D.spunta(l, 'x', NOW + 1), l)
  assert.equal(D.spunta(l, 'x', null)[0].fatta, null)
  // The panel decides from what it shows, outside the change that may run twice.
  assert.ok(/const fatta = todo\.valore\.find[^\n]*\n\s*await cambia\(\(l\) => TODO\.spunta\(l, id, fatta\)\)/.test(readFileSync(new URL('../panel/regia.js', import.meta.url), 'utf8')))
})

test('to do: when a change is not saved the list goes back to what the storage holds, and saving it again really writes', async () => {
  const D = await ilTodo()
  const voce = (id: string) => ({ id, testo: id, nata: NOW, fatta: null, chat: null })
  const dati: Record<string, any> = { todo: [voce('a'), voce('b')] }, m = magazzino(dati)
  let scrive = false, legge = true, disegni = 0
  const storage = { get: async (k: string) => { if (!legge) throw new Error('no'); return m.get(k) }, set: async (k: string, v: unknown) => { if (!scrive) throw new Error('no'); await m.set(k, v) } }
  const c = await D.cassettoTodo({ storage, turno: async (fai: any) => fai(() => true), cambiate: () => void disegni++, nuovoId: contaId() })
  const testi = () => c.valore.map((v: any) => v.testo)
  const modifica = () => c.cambia((l: any) => D.riscrivi(l, 'a', 'new')), via = () => c.cambia((l: any) => D.togli(l, 'b'))
  for (const fai of [modifica, via]) {
    disegni = 0
    assert.equal(await fai(), false)
    assert.deepEqual([testi(), disegni], [['a', 'b'], 2])
  }
  // Two at once, both lost; then not even a reading: the last list known to be saved.
  assert.deepEqual(await Promise.all([modifica(), via()]), [false, false])
  assert.deepEqual(testi(), ['a', 'b'])
  legge = false
  assert.equal(await modifica(), false)
  assert.deepEqual(testi(), ['a', 'b'])
  legge = scrive = true
  assert.equal(await modifica(), true)
  assert.deepEqual([dati.todo.map((v: any) => v.testo), testi()], [['new', 'b'], ['new', 'b']])
  // One lost, the next one saved: only what was saved stays.
  let prima = true
  storage.set = async (k: string, v: unknown) => { if (prima) { prima = false; throw new Error('no') } await m.set(k, v) }
  assert.deepEqual(await Promise.all([c.cambia((l: any) => D.riscrivi(l, 'a', 'lost')), via()]), [false, true])
  assert.deepEqual([dati.todo.map((v: any) => v.testo), testi()], [['new'], ['new']])
})

test('the queue under its title has only the menu of the bots; it and the four numbers filter, alone or together', async () => {
  const [viste, testi]: string[] = ['../panel/viste.js', '../panel/testi.js']
  const V = await import(viste), { impostaLingua } = await import(testi)
  const fila = (h: string) => /<div class="filtri-coda">(.*?)<\/div>/s.exec(h)![1]
  const righe = (h: string) => h.match(/<li class="voce /g)?.length ?? 0
  const titolo = (h: string) => /<h2>by [^<]*<small class="num">([^<]*)</i.exec(h)![1]
  // The queue of every bot, and the one of a single bot, whose lanes are projects.
  for (const q of [quadro(), quadro({ codaBot: 'Atlas' })]) {
    const n = q.coda.voci.length, tutto = V.coda(q, NOW) as string
    // One menu, no buttons: neither «all» nor «to decide».
    assert.ok(!fila(tutto).includes('<button') && fila(tutto).split('<select data-filtro-progetto').length === 2)
    assert.deepEqual([...fila(tutto).matchAll(/<option value="([^"]*)"/g)].map((m) => m[1]), ['·tutti', ...q.coda.progetti])
    assert.ok(fila(tutto).includes('<option value="·tutti" selected>'))
    assert.deepEqual([righe(tutto), titolo(tutto)], [n, `${n} open`])
    for (const progetto of [undefined, ...q.coda.progetti]) {
      const sue = q.coda.voci.filter((v) => progetto === undefined || v.progetto === progetto)
      const solo = V.coda(q, NOW, { progetto }) as string
      assert.equal(righe(solo), sue.length)
      if (progetto !== undefined) assert.ok(fila(solo).includes('class="scelto"') && fila(solo).includes(`<option value="${progetto}" selected>`) && titolo(solo) === `${sue.length} of ${n}`)
      for (const [filtro, passa] of [['decidere', (v: any) => v.stato === 'needs_you'], ['corso', (v: any) => v.stato === 'in_progress'], ['attesa', (v: any) => v.stato === 'waiting'], ['previste', (v: any) => v.stato === 'planned']] as const) {
        const h = V.coda(q, NOW, { filtro, progetto }) as string, quante = sue.filter(passa).length
        assert.deepEqual([righe(h), titolo(h)], [quante, `${quante} of ${n}`], `${filtro} ${progetto}`)
        assert.ok(h.includes(`data-filtro-coda="" data-k="conto:${filtro}" aria-pressed="true"`))
        // Nothing left: the way out clears both.
        assert.equal(h.includes('data-tutta-coda'), !quante)
      }
    }
    // A bot that is no longer there filters nothing.
    assert.equal(V.coda(q, NOW, { progetto: 'gone' }), tutto)
  }
  // A number pressed again clears only itself: the bot picked in the menu stays.
  const regia = readFileSync(new URL('../panel/regia.js', import.meta.url), 'utf8')
  assert.ok(/scelte\.filtro = d\.filtroCoda\n\s*if \('tuttaCoda' in d\) scelte\.progetto = undefined\n/.test(regia))
  assert.ok(regia.includes("scelte.progetto = el.value === '·tutti' ? undefined : el.value"))
  try {
    impostaLingua('zh-TW')
    assert.ok(fila(V.coda(quadro(), NOW)).includes('>全部機器人</option>'))
  } finally {
    impostaLingua('en')
  }
})

test('the queue draws a dot only for a title that says a priority or an item due today, the dot says what it means, and there is no legend', async () => {
  const [viste, testi]: string[] = ['../panel/viste.js', '../panel/testi.js']
  const V = await import(viste), { impostaLingua } = await import(testi)
  const base = quadro(), v0 = base.coda.voci[0]
  const voce = (testo: string, priorita: number, conPallino: boolean, progetto: string) => ({ ...v0, uid: testo, testo, priorita, conPallino, progetto, bot: progetto, stato: 'planned', domanda: null })
  const q = { ...base, coda: { ...base.coda, decidi: [], progetti: ['Uno', 'Due'], voci: [voce('due', 0, false, 'Uno'), voce('red', 0, true, 'Uno'), voce('orange', 1, true, 'Uno'), voce('yellow', 2, true, 'Uno'), voce('white', 3, true, 'Uno'), voce('plain', 3, false, 'Uno'), voce('bare', 3, false, 'Due')] } }
  const elenchi = (h: string) => [...h.matchAll(/<ol class="voci([^"]*)"[^>]*>(.*?)<\/ol>/gs)].map((m) => [m[1], m[2]])
  const pal = (h: string) => [...h.matchAll(/<span class="pal (p\d[^"]*)" role="img" aria-label="([^"]+)" title="([^"]+)"><\/span><span class="cosa">([^<]+)</g)].map((m) => m.slice(1))
  const html = V.coda(q, NOW) as string, [uno, due] = elenchi(html)
  const dice = ['P0: today or overdue', 'P0: today or overdue', 'P1: within 3 days', 'P2: this week', 'P3: whenever']
  assert.deepEqual(pal(uno[1]), ['due', 'red', 'orange', 'yellow', 'white'].map((t, i) => [dice[i].slice(0, 2).toLowerCase(), dice[i], dice[i], t]))
  // Mixed, the plain one keeps in line with the others; with no dot at all there is no column for it.
  assert.deepEqual([uno[0], due[0], due[1].includes('class="pal')], [' con-pal', '', false])
  assert.ok(uno[1].includes('>plain<') && due[1].includes('>bare<'))
  assert.ok(!html.includes('legenda-p'))
  // The numbers in the title of a lane stay.
  assert.deepEqual([...html.matchAll(/<span class="u" title="([^"]+)"/g)].map((m) => m[1]), ['2 today or overdue', '1 within 3 days'])
  try {
    impostaLingua('zh-TW')
    assert.deepEqual(pal(V.coda(q, NOW)).map((x) => x[2]), ['P0：今天或已逾期', 'P0：今天或已逾期', 'P1：3 天內', 'P2：本週', 'P3：不急'])
  } finally {
    impostaLingua('en')
  }
})

/** A picture with `nb` bots and `nw` workers, at most one each, handed out in a scattered order. */
const conNodi = (nb: number, nw: number, nome = (i: number) => `Bot ${i}`) => {
  const base = quadro() as any
  const bot = Array.from({ length: nb }, (_, i) => ({ ...base.bot[i % base.bot.length], id: `b0000000-0000-4000-8000-0000000000${10 + i}`, nome: nome(i), worker: [] as any[], figli: [] }))
  for (let i = 0; i < nw; i++) bot[(i * 3) % nb].worker.push({ nome: `w${i}`, progetto: 'shop', pr: null, agenti: [{ agente: 'Claude Code', titolo: '', worker: true, stato: 'al lavoro', da: NOW, terminale: `t${i}`, percorso: '/x' }] })
  return { ...base, bot }
}
/** The cards and the wires of a drawing, as they are drawn. */
const geometria = (html: string) => {
  const carte = [...html.matchAll(/<g class="nodo [^>]*><rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].map((m) => ({ nome: /data-k="nodo:([^"]*)"/.exec(m[0])?.[1] ?? '', x: +m[1], y: +m[2], w: +m[3], h: +m[4] }))
  const fili = [...html.matchAll(/<path class="tocco[^"]*" d="([^"]+)"/g)].map((m) => {
    let x = 0, y = 0
    return [...m[1].matchAll(/([MLHV])\s*([-\d.\s]+)/g)].map(([, c, a]) => {
      const n = a.trim().split(/\s+/).map(Number)
      if (c === 'H') x = n[0]
      else if (c === 'V') y = n[0]
      else [x, y] = n
      return [x, y]
    })
  })
  return { carte, fili, W: Number(/viewBox="0 0 ([\d.]+)/.exec(html)![1]) }
}
const perRiga = (carte: any[], inizia: string) => {
  const righe = new Map<number, number>()
  for (const c of carte.filter((x) => x.nome.startsWith(inizia))) righe.set(c.y, (righe.get(c.y) ?? 0) + 1)
  return [...righe].sort((x, y) => x[0] - y[0]).map((x) => x[1])
}

test('the diagram decides how many cards stand in a row from the width and how many they are', async () => {
  const viste: string = '../panel/viste.js', V = await import(viste)
  const quanti = (nb: number, nw: number, larghezza: number) => {
    const { carte } = geometria(V.diagramma(conNodi(nb, nw), NOW, { larghezza }))
    return [perRiga(carte, 'Bot '), perRiga(carte, 'w')]
  }
  // The inner width of the diagram in a panel of 420, 520, 700 and 1100 pixels.
  assert.deepEqual([376, 480, 656, 1040].map((px) => quanti(5, 3, px)), [[[3, 2], [3]], [[5], [3]], [[5], [3]], [[5], [3]]])
  assert.deepEqual([quanti(8, 5, 480), quanti(8, 5, 1040), quanti(4, 4, 376)], [[[4, 4], [3, 2]], [[8], [5]], [[4], [2, 2]]])
  assert.deepEqual([[5, 3], [8, 6], [7, 3], [3, 3], [1, 4]].map(([n, per]) => V.inRighe(n, per)), [[3, 2], [4, 4], [3, 2, 2], [3], [1]])
  // Few cards do not grow past their size; long names get wider cards before they are cut.
  for (const n of [1, 2, 3]) for (const px of [376, 656, 1040]) assert.ok(geometria(V.diagramma(conNodi(n, n), NOW, { larghezza: px })).carte.filter((c) => /^(Bot |w)/.test(c.nome)).every((c) => c.w <= 150))
  const lunghi = V.diagramma(conNodi(5, 0, (i) => `Longname number${i}`), NOW, { larghezza: 480 }) as string
  assert.ok(!/<text class="nome"[^>]*>[^<]*…/.test(lunghi))
  // One drawing when the width is known, the two cuts otherwise.
  assert.deepEqual([lunghi.split('role="group"').length - 1, V.diagramma(conNodi(5, 0), NOW).split('role="group"').length - 1], [1, 2])
})

test('no wire of the diagram crosses a card, two wires never run on top of each other, and no card overlaps another or leaves the drawing', async () => {
  const viste: string = '../panel/viste.js', V = await import(viste)
  for (const px of [300, 376, 430, 480, 560, 656, 800, 1040]) for (const nb of [1, 2, 3, 4, 5, 6, 7, 8, 10, 13]) for (const nw of [0, 1, 3, 5, 8]) {
    if (nw > nb || (nw && nb % 3 === 0 && nw > nb / 3)) continue
    const dove = `${px}px ${nb} bots ${nw} workers`, { carte, fili, W } = geometria(V.diagramma(conNodi(nb, nw), NOW, { larghezza: px }))
    // The wires of the cards that are there (beyond two rows, the rest is «+N»), and the one to the pull requests.
    assert.equal(fili.length, nb + carte.filter((c) => c.nome.startsWith('w')).length + 1, dove)
    carte.forEach((a, i) => {
      assert.ok(a.x >= 2 && a.x + a.w <= W - 2, dove)
      for (const b of carte.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${dove}: ${a.nome} on ${b.nome}`)
    })
    const tratti = fili.flatMap((f, k) => f.slice(1).map((p, i) => ({ k, a: f[i], b: p })))
    for (const t of tratti) for (let i = 0; i <= 40; i++) {
      const x = t.a[0] + ((t.b[0] - t.a[0]) * i) / 40, y = t.a[1] + ((t.b[1] - t.a[1]) * i) / 40
      const c = carte.find((c) => x > c.x + 1 && x < c.x + c.w - 1 && y > c.y + 1 && y < c.y + c.h - 1)
      assert.ok(!c, `${dove}: a wire on ${c?.nome}`)
    }
    for (const t of tratti) for (const u of tratti) if (t.k < u.k) for (const asse of [0, 1]) {
      const altro = 1 - asse
      if ([t.b, u.a, u.b].some((p) => Math.abs(p[asse] - t.a[asse]) > 1.5)) continue
      const sopra = Math.min(Math.max(t.a[altro], t.b[altro]), Math.max(u.a[altro], u.b[altro])) - Math.max(Math.min(t.a[altro], t.b[altro]), Math.min(u.a[altro], u.b[altro]))
      assert.ok(sopra < 3, `${dove}: two wires together for ${sopra}: ${JSON.stringify([t, u])}`)
    }
  }
})

test('the words of the diagram shrink with the cards: whole at full size, never under 13 and 11 pixels, the same along a row', async () => {
  const viste: string = '../panel/viste.js', V = await import(viste)
  /** Name and state sizes in pixels, of the cards whose name starts so. */
  const corpi = (html: string, inizia: string, larghezza: number) => {
    const px = larghezza / geometria(html).W
    const carte = html.split('<g class="nodo ').slice(1).filter((g) => (/data-k="nodo:([^"]*)"/.exec(g)?.[1] ?? '').startsWith(inizia))
    const di = (classe: string) => [...new Set(carte.flatMap((g) => [...g.matchAll(new RegExp(`<text class="${classe}[^"]*" font-size="([\\d.]+)"`, 'g'))].map((m) => +(Number(m[1]) * px).toFixed(1))))]
    return [di('nome'), di('ruolo')]
  }
  const nomi = ['青蛙主管', '公鯊小助理', '蛋定一點', '貓頭鷹糾察', '章魚參謀'], di = (px: number, nome = (i: number) => nomi[i]) => V.diagramma(conNodi(5, 3, nome), NOW, { larghezza: px }) as string
  const nome = (px: number) => corpi(di(px), '', px)[0]
  assert.deepEqual([480, 656, 1040].map((px) => corpi(di(px, (i) => `Bot ${i}`), 'Bot ', px)), [[[13], [11]], [[13.6], [11]], [[14.4], [12.1]]])
  for (const px of [300, 376, 480, 520, 560, 656, 800, 1040]) {
    const html = di(px), [n, s] = corpi(html, '青', px), minimo = Math.min(1, px / geometria(html).W / 1.1)
    assert.ok(n.length === 1 && n[0] >= 12.9 * minimo && s[0] >= 10.9 * minimo, `${px}: ${n} ${s}`)
    // Names of four or five characters stay on one line, whole.
    for (const t of nomi) assert.ok(html.includes(`>${t}</text>`), `${px}: ${t}`)
  }
  assert.ok(Math.max(...nome(480)) < Math.max(...nome(656)) && Math.max(...nome(656)) < Math.max(...nome(1040)))
  // One long name brings the whole row down together. The two fixed cuts leave the sizes to the CSS.
  assert.deepEqual(corpi(di(656, (i) => (i ? `Bot ${i}` : 'Bot with a long name')), 'Bot ', 656)[0], [13])
  assert.ok(!/font-size=/.test(V.diagramma(conNodi(5, 3), NOW)))
})

test('the words of the Office map are as big as those of the diagram, and the names are cut only where there is no room', async () => {
  const viste: string = '../panel/viste.js', V = await import(viste)
  const agente = (nome: string, i: number) => ({ nome, agente: 'Claude Code', titolo: '', bot: false, stato: 'al lavoro', da: NOW, terminale: `m${nome}${i}`, cartella: '', percorso: '/x', subAttivi: 0, dettaglio: '' })
  const stanze: [string, string[]][] = [['BOTS · 其他機器人', ['青蛙主管', '免編譯模組檢查']], ['噪音自動處理', ['免編譯模組檢查', '離線同步測試員']], ['客戶官網改版與後台報表整合專案', ['修正登入流程']]]
  const q = { ...(quadro() as any), progetti: stanze.map(([nome, chi]) => ({ nome, schede: [{}], agenti: chi.map(agente) })) }
  /** The narrow or the wide map: the words of a class, with their size in pixels, at the inner width `larghezza`. */
  const scritte = (larghezza: number, taglio: string, classe: string) => {
    const html = V.ufficio(q, NOW, { larghezza }).split('<figure class="mappa">')[1].split(`<svg class="${taglio}"`)[1].split('</svg><div class="strato')[0] as string
    const px = (larghezza + 12) / (taglio === 'largo' ? 900 : 340)
    return [...html.matchAll(new RegExp(`<text class="${classe}" font-size="([\\d.]+)"[^>]*>([^<]*)`, 'g'))].map((m) => [m[2], +(Number(m[1]) * px).toFixed(1)])
  }
  // A panel of 560 pixels: the sizes of a bot's name and of its state; a long name takes the room its neighbour leaves.
  const titoli = scritte(520, 'stretto', 'nome-stanza')
  assert.deepEqual([titoli[0], titoli[1], titoli[2][1]], [['01 BOTS · 其他機器人', 13.3], ['02 噪音自動處理', 13.3], 13.3])
  assert.match(String(titoli[2][0]), /^03 客戶官網改版與後台.*…$/)
  assert.ok(scritte(520, 'stretto', 'conta-stanza').every((x) => x[1] === 13.3))
  const nomi = scritte(520, 'stretto', 'chi')
  assert.ok(nomi.every((x) => x[1] === 11))
  assert.deepEqual(nomi.map((x) => String(x[0]).endsWith('…')), [false, false, true, true, false])
  assert.deepEqual([scritte(1040, 'largo', 'nome-stanza')[0], scritte(1040, 'largo', 'chi')[0]], [['01 BOTS · 其他機器人', 14.4], ['青蛙主管', 11]])
  // The whole name is in the box that shows on hover.
  assert.ok(V.ufficio(q, NOW, { larghezza: 520 }).includes('data-info="03 客戶官網改版與後台報表整合專案"'))
})

test('a change of width redraws the overview and the Office map only, and on the map it touches nothing but the words', async () => {
  const viste: string = '../panel/viste.js', V = await import(viste)
  const q = quadro() as any
  q.progetti = [{ nome: 'shop', schede: [{}], agenti: ['errore', 'errore', 'errore', 'aspetta te', 'al lavoro'].map((stato, i) => ({ nome: `agent number ${i}`, agente: 'Claude Code', titolo: '', bot: false, stato, da: NOW - 9 * 3600_000, terminale: `m${i}`, cartella: '', percorso: '/x', subAttivi: 1, dettaglio: '' })) }]
  const festa = [{ k: 'x', bot: '', server: '', stanze: ['shop'] }]
  const mappa = (larghezza: number) => (V.ufficio(q, NOW, { larghezza, provaFuoco: true, feste: festa }) as string)
  const a = mappa(400), b = mappa(560), senza = (h: string) => h.replace(/<text class="(nome-stanza|conta-stanza|chi)".*?<\/text>/g, '')
  assert.ok(a !== b && /class="incendio/.test(a) && /class="scoppio/.test(a) && /class="esp-v/.test(a))
  assert.equal(senza(a), senza(b))
  const regia = readFileSync(new URL('../panel/regia.js', import.meta.url), 'utf8')
  assert.ok(regia.includes("const segueLarghezza = () => vista === 'panoramica' || (vista === 'ufficio' && !scelte.lista)"))
  assert.ok(regia.includes('if (ridisponi || !segueLarghezza()) return') && regia.includes('larghezza: (largaVista = larghezzaDiagramma())'))
})

test('teams: only an Orca group chat makes one; mail, shared projects, servers and the links saved by earlier versions do not', async () => {
  const { proponiTeam, squadreDi } = await import('./norma')
  const base = quadro().bot[0]
  const bot = (n: number, gruppi?: string[], altro: object = {}): any => ({ ...base, id: `b${n}`, nome: `Bot ${n}`, worker: [], gruppi, ...altro })
  const letti = (team: any[]) => team.map((t) => [t.nome, t.bot])
  const lavoro = { worker: [{ ...(base.worker[0] ?? {}), progetto: 'shop' }] }
  const posta: any[] = [[1, 3], [3, 1], [4, 5], [5, 4]].map(([a, b], i) => ({ id: `m${i}`, da: { ruolo: 'bot', nome: `Bot ${a}` }, a: { ruolo: 'bot', nome: `Bot ${b}` }, quando: NOW }))
  // Bot 3 wrote to Bot 1, shares a project with it and is not in the chat; Bot 5 lives on a paired server.
  const cinque = [bot(1, ['Party'], lavoro), bot(2, ['Party']), bot(3, undefined, lavoro), bot(4, ['Party']), bot(5, undefined, { server: { nome: 'mini', via: 'mini' } })]
  const atteso = [['Party', ['b1', 'b2', 'b4']], ['Other bots', ['b3', 'b5']]]
  assert.deepEqual(letti(proponiTeam(cinque)), atteso)
  const vecchi = { manuali: [], legami: [{ a: 'b1', b: 'b3', forza: 1 }], gerarchia: null } as any
  assert.deepEqual(letti(squadreDi(cinque, posta, vecchi).team!), atteso)
  // No group chat: one team, whatever the mail says, so no team name is shown anywhere.
  const senza = [1, 2, 3, 4, 5].map((n) => bot(n, undefined, lavoro))
  assert.deepEqual(letti(squadreDi(senza, posta, vecchi).team!), [['All bots', ['b1', 'b2', 'b3', 'b4', 'b5']]])
  // A bot in two chats joins them; two chats with nobody in common are two teams; alone in a chat is like in none.
  assert.deepEqual(letti(proponiTeam([bot(1, ['A']), bot(2, ['A', 'B']), bot(3, ['B'])])), [['A', ['b1', 'b2', 'b3']]])
  assert.deepEqual(letti(proponiTeam([bot(1, ['A']), bot(2, ['B']), bot(3, ['A']), bot(4, ['B']), bot(5, ['C'])])), [['A', ['b1', 'b3']], ['B', ['b2', 'b4']], ['Other bots', ['b5']]])
  assert.deepEqual(proponiTeam([]), [])
  // The worker neither reads nor writes the saved links.
  assert.ok(!/get\([^)]*legami|CHIAVE_LEGAMI|unisciLegami/i.test(readFileSync(new URL('./worker.ts', import.meta.url), 'utf8')))
})

// ---------- the commands that open the panel on a view ----------

/** A CLI that answers `plugin list` and `plugin open`; everything else as the demo does. */
function conPlugin(aperto: () => string, plugins: unknown[] = [{ pluginKey: 'acme.other', status: 'running' }, { pluginKey: 'old.regia-office', status: 'disabled' }, { pluginKey: 'local.regia-office', status: 'running' }]) {
  const f = finte(), prima = f.dip.lancia, aperture: string[][] = []
  f.dip.lancia = async (eseguibile, argomenti, scadenza) => {
    if (argomenti[0] !== 'plugin') return prima(eseguibile, argomenti, scadenza)
    if (argomenti[1] === 'list') return JSON.stringify({ ok: true, result: { plugins } })
    aperture.push(argomenti)
    return aperto()
  }
  return { f, aperture }
}
const APERTO = () => JSON.stringify({ ok: true, result: {} })

test('each of the five commands opens the panel and hands over its own view, once', async () => {
  const { f, aperture } = conPlugin(APERTO)
  const { host, worker } = await monta(f)
  const attese = { 'show-overview': 'panoramica', 'show-queue': 'coda', 'show-office': 'ufficio', 'show-todo': 'todo', 'show-automations': 'automazioni' }
  assert.deepEqual(COMANDI_VISTE, attese)
  for (const [comando, vista] of Object.entries(attese)) {
    assert.match(String(await worker.command(comando)), /right sidebar/)
    assert.deepEqual(aperture.at(-1), ['plugin', 'open', 'local.regia-office', '--panel', 'regia', '--json'])
    // An open panel hears the event and asks; the view is handed over once, so a later opening starts on the Overview.
    assert.equal(worker.posts.filter((p) => p.event === 'regia.vista').length, aperture.length)
    assert.deepEqual(await worker.request('regia.vista'), { vista })
    assert.deepEqual(await worker.request('regia.vista'), { vista: null })
  }
  assert.equal(aperture.length, 5)
  // Never the toggle, which would close a sidebar that is already open.
  assert.equal(host.callsOf('commands.run').length, 0)
  await assert.rejects(async () => worker.command('show-hierarchy'))
})

test('a panel that starts while the command opens it already finds its view', async () => {
  let vista: unknown
  let worker: any
  const { f } = conPlugin(APERTO)
  const lancia = f.dip.lancia
  f.dip.lancia = async (e, a, s) => {
    if (a[1] === 'open') vista = await worker.request('regia.vista')
    return lancia(e, a, s)
  }
  worker = (await monta(f)).worker
  await worker.command('show-queue')
  assert.deepEqual(vista, { vista: 'coda' })
  // The event that follows finds nothing more: the panel stays where it is.
  assert.deepEqual(await worker.request('regia.vista'), { vista: null })
})

test('when Orca does not open the panel the command says why, and no view is left waiting', async () => {
  for (const [aperto, plugins] of [[() => JSON.stringify({ ok: false, error: { message: 'no window' } }), undefined], [() => { throw new Error('no window') }, undefined], [APERTO, []]] as const) {
    const { f } = conPlugin(aperto as () => string, plugins as unknown as unknown[] | undefined)
    const { worker } = await monta(f)
    assert.match(String(await worker.command('show-todo')), /^Cannot open the sidebar: .*(no window|as running)/)
    assert.deepEqual(await worker.request('regia.vista'), { vista: null })
    assert.equal(worker.posts.filter((p) => p.event === 'regia.vista').length, 0)
    await worker.deactivate()
  }
})

test('the panel takes only the five views of the commands', () => {
  assert.deepEqual(VISTE_COMANDI, Object.values(COMANDI_VISTE))
  for (const vista of VISTE_COMANDI) assert.equal(vistaDa({ vista }), vista)
  for (const x of [{ vista: 'gerarchia' }, { vista: 'constructor' }, { vista: '' }, { vista: null }, {}, null, undefined]) assert.equal(vistaDa(x), null)
})

test('no click leads to a bot card any more: it opens the chat, or the notice bar says there is none', async () => {
  const V = await import('../panel/viste.js')
  const regia = readFileSync(new URL('../panel/regia.js', import.meta.url), 'utf8')
  // A chat of a bot Orca no longer lists, a bot to come, a bot known only by the state file: nothing to open.
  const base = quadro() as any
  const q = { ...base, botInArrivo: ['Quill'], bot: base.bot.map((b: any, i: number) => (i ? b : { ...b, sessione: null, casaPercorso: undefined, chatHome: null, ultimaChat: null, server: undefined })) }
  const viste = [V.panoramica(q, NOW, { tutti: true }), V.coda(q, NOW, {}), V.ufficio(q, NOW, {}), V.ufficio(q, NOW, { lista: true })]
  for (const html of viste) assert.ok(!/data-vai="bot:|data-ripiego|data-schede?-bot/.test(html))
  const nodi = [...V.diagramma(q, NOW).matchAll(/<g class="nodo [^>]*>/g)].map((m) => m[0])
  assert.ok(nodi.some((x) => x.includes('data-k="nodo:Quill"') && x.includes(' data-nessuno')))
  // Everything drawn as a button has an answer to the click.
  const premuti = nodi.filter((x) => x.includes('role="button"'))
  assert.ok(premuti.length > 2)
  for (const x of premuti) assert.match(x, / data-(apri|nessuno|vista|vai|url|pagina|prova)/)
  assert.match(regia, /'nessuno' in d\) \{\n\s+avviso\(T\.ufficio\.noTab\)/)
  assert.ok(!/'bot:'\)|ripiego|schedeBot|schedaBot/.test(regia))
})

test('which bot cards were open, kept by an earlier version, is not read any more', () => {
  const regia = readFileSync(new URL('../panel/regia.js', import.meta.url), 'utf8')
  assert.ok(!regia.includes('panoramica.schedeBot'))
})

test('the title bar has no decoration, and its title is centred on the whole bar', () => {
  const html = readFileSync(new URL('../panel/index.html', import.meta.url), 'utf8'), css = readFileSync(new URL('../panel/regia.css', import.meta.url), 'utf8')
  const barra = html.slice(html.indexOf('class="barra"'), html.indexOf('</header>'))
  assert.ok(barra.includes('<h1') && !/<i>|<i /.test(barra))
  assert.ok(!/--sem\d/.test(css + readFileSync(new URL('../panel/colors.css', import.meta.url), 'utf8')) && /\.barra::before \{ content: ""; flex: 0 9999 55px; \}/.test(css))
})

// ---------- to do: due dates ----------
const leScadenze = async (): Promise<any> => { const dove: string = '../panel/scadenze.js'; return import(dove) }
// A Wednesday, two days before the year ends.
const MER = new Date(2026, 11, 30, 10, 0).getTime()

test('due dates: read at the start or at the end of the line, in Chinese and in English, and taken off the title', async () => {
  const S = await leScadenze()
  const casi: [string, string, string, string?][] = [
    ['今天交報告', '交報告', '2026-12-30'], ['交報告 明天', '交報告', '2026-12-31'], ['後天開會', '開會', '2027-01-01'],
    ['週五交報告', '交報告', '2027-01-01'], ['交報告星期五', '交報告', '2027-01-01'], ['禮拜三買菜', '買菜', '2026-12-30'],
    ['本週五交稿', '交稿', '2027-01-01'], ['下週一開會', '開會', '2027-01-04'], ['下週五開會', '開會', '2027-01-08'],
    ['1/5 報稅', '報稅', '2027-01-05'], ['報稅 1月5日', '報稅', '2027-01-05'], ['2027/1/5 報稅', '報稅', '2027-01-05'], ['打掃 12/30', '打掃', '2026-12-30'], ['打掃 12/29', '打掃', '2027-12-29'],
    ['明天 15:00 開會', '開會', '2026-12-31', '15:00'], ['週五下午3點交報告', '交報告', '2027-01-01', '15:00'], ['開會 明天下午3點半', '開會', '2026-12-31', '15:30'], ['明天早上9點開會', '開會', '2026-12-31', '09:00'],
    ['today call mom', 'call mom', '2026-12-30'], ['call mom Tomorrow', 'call mom', '2026-12-31'], ['call mom fri', 'call mom', '2027-01-01'], ['friday: call mom', 'call mom', '2027-01-01'],
    ['pay rent next mon', 'pay rent', '2027-01-04'], ['pay rent by 1/5', 'pay rent', '2027-01-05'], ['call mom fri 3pm', 'call mom', '2027-01-01', '15:00'], ['call mom 3pm tomorrow', 'call mom', '2026-12-31', '15:00'], ['lunch 1/5 at 12am', 'lunch', '2027-01-05', '00:00']
  ]
  for (const [scritto, testo, giorno, ore] of casi) {
    const t = S.trovaData(scritto, MER)
    assert.deepEqual([t?.testo, t?.scade], [testo, ore ? { giorno, ore } : { giorno }], scritto)
  }
  // The same words one minute before and after midnight, across the year.
  const prima = new Date(2026, 11, 31, 23, 59, 59).getTime()
  assert.deepEqual([prima, prima + 1000].map((ora) => S.trovaData('x 明天', ora).scade.giorno), ['2027-01-01', '2027-01-02'])
  assert.deepEqual([prima, prima + 1000].map((ora) => S.trovaData('x 12/31', ora).scade.giorno), ['2026-12-31', '2027-12-31'])
})

test('due dates: nothing is read in the middle of a line, from a date alone, from a day that does not exist, or from several dates', async () => {
  const S = await leScadenze()
  for (const t of ['會議改到明天再說', '整理 1/5 的資料夾', 'the today show notes', '今天', '明天 15:00', 'fri 3pm', '2/30 報稅', '報稅 2/30', '報稅 2027/2/30', '報稅 13/1', '交稿 明天25:00', '每週五開會', '開會上週五', '出差 1/5-1/7', '週六和週日出門', '週六日出門', '明天的會議準備', 'fix v1/2', '24/7 support', '1/5 of the budget', "today's notes", 'every friday sync', 'monitor setup', 'sundays off', '本週一交稿', '', '   ']) assert.equal(S.trovaData(t, MER), null, t)
})

test('due dates: the days left follow the calendar, not the hours; a time makes today overdue once it passes', async () => {
  const S = await leScadenze()
  const alle = (g: number, h: number, m = 0, s = 0) => new Date(2026, 11, g, h, m, s).getTime()
  const m = (giorno: string, ora: number, ore?: string) => Object.values(S.mancano({ giorno, ore }, ora))
  assert.deepEqual(m('2027-01-01', alle(31, 23, 59, 59)), [1, 'domani'])
  assert.deepEqual(m('2027-01-01', alle(32, 0)), [0, 'oggi'])
  assert.deepEqual(m('2027-01-01', alle(33, 0)), [-1, 'passata'])
  assert.deepEqual(m('2027-03-01', new Date(2027, 1, 27, 23).getTime()), [2, ''])
  assert.deepEqual(m('2028-03-01', new Date(2028, 1, 28, 1).getTime()), [2, ''])
  assert.deepEqual([alle(30, 14, 59), alle(30, 15), alle(30, 15, 0, 1)].map((t) => m('2026-12-30', t, '15:00')[1]), ['oggi', 'oggi', 'passata'])
  // The quick choices: by date, one name for each day, none in the past.
  const scelte = (a: number, m: number, g: number) => S.pronte(new Date(a, m - 1, g, 23, 59).getTime()).map((x: any) => `${x[0]} ${x[1].slice(5)}`)
  // A Thursday in the middle of a month, and the one that ends the year.
  assert.deepEqual(scelte(2027, 1, 14), ['today 01-14', 'tomorrow 01-15', 'dayAfter 01-16', 'nextTuesday 01-19', 'nextThursday 01-21', 'monthEnd 01-31'])
  assert.deepEqual(scelte(2026, 12, 31), ['today 12-31', 'tomorrow 01-01', 'dayAfter 01-02', 'nextTuesday 01-05', 'nextThursday 01-07'])
  // Friday, Sunday, Monday, and the last day of a short month.
  assert.deepEqual(scelte(2027, 1, 1), ['today 01-01', 'tomorrow 01-02', 'dayAfter 01-03', 'nextTuesday 01-05', 'nextThursday 01-07', 'inAWeek 01-08', 'monthEnd 01-31'])
  assert.deepEqual(scelte(2026, 12, 27), ['today 12-27', 'tomorrow 12-28', 'dayAfter 12-29', 'nextThursday 12-31', 'inAWeek 01-03'])
  assert.deepEqual(scelte(2027, 1, 11), ['today 01-11', 'tomorrow 01-12', 'dayAfter 01-13', 'thisThursday 01-14', 'inAWeek 01-18', 'nextTuesday 01-19', 'nextThursday 01-21', 'monthEnd 01-31'])
  assert.deepEqual(scelte(2027, 2, 28), ['today 02-28', 'tomorrow 03-01', 'dayAfter 03-02', 'nextThursday 03-04', 'inAWeek 03-07'])
})

test('to do: due dates are kept, bad ones are dropped, old entries stay, the order never changes, and the tab takes the worst tone', async () => {
  const D = await ilTodo()
  const V = await import('../panel/viste.js')
  const v = (id: string, scade?: any, fatta: number | null = null) => ({ id, testo: id, nata: MER - 3 * 3_600_000, fatta, chat: null, ...(scade === undefined ? {} : { scade }) })
  // As stored: a version before had no field at all; what is not a date is as if it were not set.
  const lette = D.todoDa([v('vecchia'), v('b', { giorno: '2026-02-30' }), v('c', 'domani'), v('d', { giorno: '2027-01-05', ore: '27:00' }), v('e', { giorno: '2027-01-05', ore: '15:00', altro: 1 })])
  assert.deepEqual(lette.map((x: any) => x.scade), [undefined, undefined, undefined, { giorno: '2027-01-05' }, { giorno: '2027-01-05', ore: '15:00' }])
  assert.deepEqual(lette[0], v('vecchia'))
  const lista = [v('fra', { giorno: '2027-01-01' }), v('ieri', { giorno: '2026-12-29' }), v('oggi', { giorno: '2026-12-30' }), v('domani', { giorno: '2026-12-31', ore: '15:00' }), v('niente'), v('fatta', { giorno: '2026-12-01' }, MER)]
  const html = D.vistaTodo(quadroDi(cliDiUnBot({})), MER, { todo: lista })
  const tasti = [...html.matchAll(/class="todo-data num([^"]*)"[^>]*>([^<]*)</g)].map((m: any) => [m[1].trim(), m[2]])
  assert.deepEqual(tasti, [['', '2 days left'], ['passata', '1 day overdue'], ['oggi', 'due today'], ['domani', 'due tomorrow · 15:00'], ['da-mettere', '+ date'], ['', 'due Tue 1 Dec']])
  // «added … ago» stays only where there is no due date; elsewhere it is in the tooltip, with the whole date.
  assert.equal(html.split('>added ').length - 1, 1)
  assert.ok(html.includes('title="Fri 1 Jan 2027\nadded 07:00"'))
  assert.deepEqual(['passata', 'oggi', 'domani', ''], [lista, lista.filter((x) => x.id !== 'ieri'), lista.filter((x) => !['ieri', 'oggi'].includes(x.id)), []].map((l) => D.tonoScadenze(l, MER)))
  // One due tomorrow colours the tab too; a later one does not, and a completed one has no colour.
  assert.equal(D.tonoScadenze(lista.slice(3, 4), MER), 'domani')
  assert.equal(D.tonoScadenze(lista.slice(0, 1), MER), '')
  assert.ok(!D.vistaTodo(quadroDi(cliDiUnBot({})), MER, { todo: [{ ...lista[3], fatta: MER }] }).includes('num domani'))
  assert.equal(D.tonoScadenze(lista.slice(3, 4), new Date(2026, 11, 31, 0, 0).getTime()), 'oggi')
  const q = quadroDi(cliDiUnBot({}))
  assert.deepEqual(V.schede(q, 5, 'passata').find(([id]: any) => id === 'todo'), ['todo', 'To do', 5, 'passata'])
  // Set, change, clear: same place in the list, and the same list when nothing changes.
  const dopo = D.scadenza(lista, 'niente', { giorno: '2026-12-01', ore: '' })
  assert.deepEqual([dopo.map((x: any) => x.id), dopo[4].scade], [lista.map((x) => x.id), { giorno: '2026-12-01' }])
  assert.deepEqual(D.scadenza(dopo, 'niente', null), lista)
  assert.equal(D.scadenza(lista, 'niente', null), lista)
  assert.equal(D.scadenza(lista, 'ieri', { giorno: '2026-12-29' }), lista)
  assert.ok(D.riscrivi(lista, 'ieri', 'altro')[1].scade)
})

test('to do: the date read while typing has a preview, a click keeps the sentence, and an edit takes only a date that was not there', async () => {
  const D = await ilTodo()
  const q = quadroDi(cliDiUnBot({}))
  const nuova = (altro: any) => D.vistaTodo(q, MER, { todo: [], ...altro })
  assert.ok(nuova({ todoNuova: '交報告 週五下午3點' }).includes('Due date: Fri 1 Jan 2027 · 15:00'))
  assert.ok(!nuova({ todoNuova: '版本 1/2', todoNoData: '>1/2' }).includes('data-todo="rifiuta-data"'))
  assert.equal(D.dataScritta('版本 1/2', MER, '>1/2'), null)
  assert.equal(D.dataScritta('版本 1/20', MER, '>1/2').scade.giorno, '2027-01-20')
  assert.equal(D.dataScritta('新版本 1/2', MER, '', '版本 1/2'), null)
  assert.equal(D.dataScritta('版本 1/3', MER, '', '版本 1/2').testo, '版本')
  const [v] = D.aggiungi([], { id: 'a', ...D.dataScritta('交報告 明天', MER) }, MER)
  assert.deepEqual([v.testo, v.scade], ['交報告', { giorno: '2026-12-31' }])
  // The choices open under their entry, without «this Friday» at the weekend; «clear» only when there is something to clear.
  const aperta = (todo: any, ora: number) => D.vistaTodo(q, ora, { todo, todoData: 'a' })
  assert.ok(aperta([v], MER).includes('>Next Thursday</button>') && aperta([v], MER).includes('data-todo="senza-data"'))
  const senza = aperta(D.scadenza([v], 'a', null), new Date(2026, 11, 26, 9).getTime())
  assert.ok(senza.includes('type="date"') && !senza.includes('This Thursday') && !senza.includes('data-todo="senza-data"'))
  const { readFileSync } = await import('node:fs')
  assert.ok(!/console\.|plugin\.request|\.log\(/.test(readFileSync(new URL('../panel/scadenze.js', import.meta.url), 'utf8')))
})

test('recent messages: the search looks at bots, chat names and text, works with the filters, and its numbers match the list', async () => {
  const V = await import('../panel/viste.js')
  const base = quadro() as any
  const bot = [{ ...base.bot[0], id: 'b1', nome: 'Atlas', chatAperte: ['a', 'b', 'x'], ultimaChat: { id: 'z', titolo: 'Old pricing plan' } }, { ...base.bot[1], id: 'b2', nome: 'Nova', chatAperte: ['c'], ultimaChat: { id: 'c', titolo: 'Backups' } }]
  const c = (id: string, b: string, nome: string, titolo: string, richiesta: string, risposta: string, quando: number) => ({ id, bot: b, nome, titolo, quando, origine: 'persona', richiesta, risposta })
  const chat = [c('a', 'b1', 'Atlas', 'Home', 'Check the Pricing page', 'Done', 900), c('b', 'b1', 'Atlas', '報價', '把報價單寄出', '寄出了', 800), c('c', 'b2', 'Nova', 'Backups', 'How long?', 'Thirty days, see the pricing', 700), ...Array.from({ length: 12 }, (_, i) => c('n' + i, 'b2', 'Nova', 'Chat ' + i, 'filler', 'filler', 600 - i))]
  const m = (id: string, tipo: string, da: string, oggetto: string) => ({ id, tipo, da: { nome: da, ruolo: 'worker' }, a: { nome: 'Atlas', ruolo: 'bot' }, oggetto, primaRiga: 'first line', quando: 500 })
  const q = { ...base, bot, automazioni: [{ id: 'r', nome: 'r', botId: 'b1', dove: { modo: 'chat', chat: 'x', titolo: 'Nightly pricing' } }, { id: 's', nome: 's', botId: 'b1', dove: { modo: 'chat', chat: 'gone', titolo: 'Closed pricing' } }], conversazioni: chat, messaggi: [m('1', 'status', 'w1', 'pricing ready'), m('2', 'question', 'w2', 'colour')] } as any
  const vedi = (altro: any) => {
    const h = V.recenti(q, NOW, altro) as string
    return { h, id: [...h.matchAll(/data-k="chat:([^"]*)"/g)].map((x) => x[1]), posta: h.split('class="registro"').length - 1, n: Object.fromEntries([...h.matchAll(/data-k="(fonte|solo-nuovi|tipo)(?::([^"]*))?"[^>]*><i[^>]*><\/i>[^<]*<b>(\d+)<\/b>/g)].map((x) => [x[2] ?? x[1], Number(x[3])])), tot: h.split('<li').length - 1 }
  }
  // Any case, title or text or bot; chats known only by name come last, unless they are closed.
  const p = vedi({ cerca: ' PRICING ' })
  assert.deepEqual([p.id, p.posta, p.n, p.tot], [['a', 'c', 'z', 'x'], 1, { tutto: 5, chat: 4, agenti: 1, 'solo-nuovi': 0, status: 1, question: 0 }, 5])
  assert.ok(/data-k="chat:z"[^>]*&quot;chat&quot;:&quot;z&quot;/.test(p.h) && p.h.includes('Old pricing plan'))
  // Every word must be there, wherever it is; Chinese and full-width letters too.
  assert.deepEqual(vedi({ cerca: 'nova pricing' }).id, ['c'])
  assert.deepEqual([vedi({ cerca: '報價 寄出' }).id, vedi({ cerca: 'ＮＯＶＡ　thirty' }).id], [['b'], ['c']])
  // With the filters: chats, agents, one type, unread. What is found is all shown, also beyond the first eight.
  assert.deepEqual([vedi({ cerca: 'pricing', fonte: 'chat' }).posta, vedi({ cerca: 'pricing', fonte: 'agenti' }).id.length, vedi({ cerca: 'pricing', tipo: 'question' }).tot], [0, 0, 0])
  const nuove = vedi({ cerca: 'pricing', nuovi: true, letti: { da: 850, voci: {} } })
  assert.deepEqual([nuove.id, nuove.n['solo-nuovi'], nuove.tot], [['a'], 1, 1])
  // The heading keeps the count of all the unread and its button while searching: nothing jumps.
  assert.ok(vedi({ cerca: 'zzz', letti: { da: 850, voci: {} } }).h.includes('data-letti-tutti'))
  assert.deepEqual([vedi({ cerca: 'filler' }).id.length, vedi({ cerca: 'filler' }).h.includes('data-tutti')], [12, false])
  // Nothing found: one line, escaped. Nothing searched: as before, and the chats known only by name are not listed.
  const niente = vedi({ cerca: '<b>zzz' })
  assert.ok(niente.h.includes('Nothing matches “&lt;b&gt;zzz” here.') && niente.tot === 0 && !niente.h.includes('class="posta"'))
  for (const cerca of ['', '   ', undefined]) assert.deepEqual([vedi({ cerca, tutti: true }).id.length, vedi({ cerca }).n.tutto], [15, 17])
  // The search stays in the page: no storage, no worker, no log.
  const { readFileSync } = await import('node:fs')
  const js = readFileSync(new URL('../panel/regia.js', import.meta.url), 'utf8')
  assert.ok(js.split('\n').filter((r) => /scelte\.cerca/.test(r)).every((r) => !/storage|request|console|\.log/.test(r)))
})
