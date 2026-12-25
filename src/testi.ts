// Le parole che il worker scrive da sé fuori dal pannello: la voce nella barra di stato, gli avvisi del sistema e la
// risposta del comando. Quello che il pannello mostra sta in panel/testi*.js, e i messaggi per i bot restano in inglese.
//
// L'inglese è la lingua di base; una lingua del pannello che qui non c'è resta in inglese.
import type { EsitoAutomazione, LinguaPannello } from './protocol'

/** Minuti fino a un'ora, poi ore, poi giorni. */
const aPassi = (ms: number): [number, 'm' | 'h' | 'g'] => {
  const m = Math.max(0, Math.floor(ms / 60_000))
  return m < 60 ? [m, 'm'] : m < 48 * 60 ? [Math.floor(m / 60), 'h'] : [Math.floor(m / 1440), 'g']
}

export type Parole = {
  daDecidere: (n: number) => string
  oggi: (n: number) => string
  datiFermi: string
  cliMutaConApi: string
  cliMuta: string
  tuttoMuto: string
  ferma: { ferma: string; fermaBreve: string; nonAggiornati: string; riavvia: string }
  /** L'avviso del file di stato fermo; `da`: l'ora dell'ultimo stato, vuota se non si sa. */
  fermaDa: (x: { ferma: string; nonAggiornati: string }, da: string) => string
  decidiAdesso: string
  nienteDaDecidere: string
  altreInCorsia: (n: number) => string
  scadutiOggi: (n: number) => string
  /** `di`: il bot che tiene la coda, vuoto se la coda è di tutti. */
  riposo: (di: string, lavoro: number, agenti: number) => string
  nuove: (nome: string, n: number) => string
  /** Una riga di un avviso, e le frasi fisse che il worker mette al posto di una domanda senza testo. */
  riga: (chi: string, cosa: string) => string
  frasi: Record<string, string>
  fuori: (nome: string, n: number) => string
  /** I nomi di `via` arrivano già in fila con `elenco`; vuoto: nessuno. */
  salto: (da: string, via: string, cosa: string) => string
  scritto: (da: string, a: string, via: string) => string
  elenco: (nomi: string[]) => string
  nellaBarraDestra: (nome: string) => string
  /** Le risposte del comando «chat di prima»: aperta (di che bot), non ce n'è un'altra, non si apre. */
  chatDiPrima: { aperta: (bot: string) => string; nessuna: string; no: (motivo: string) => string }
  barraNonSiApre: (motivo: string) => string
  /** Quanto tempo, a passi larghi: la voce nella barra non si riscrive a ogni giro. */
  tempo: (ms: number) => string
  piuVecchia: (tempo: string) => string
  aspettaDaTanto: (nome: string, n: number, minuti: number) => string
  daQuanto: (cosa: string, tempo: string) => string
  altre: (n: number) => string
  automazioniFallite: (nome: string, n: number) => string
  /** `bot` vuoto: l'automazione non è di un bot. `perche` è una frase di `perche` qui sotto, mai l'errore di Orca. */
  fallita: (nome: string, bot: string, perche: string, quante: number) => string
  /** Le stesse frasi di `automazioni.why` in panel/testi*.js (le confronta un test). */
  perche: Record<NonNullable<EsitoAutomazione['perche']>, string>
}

const EN: Parole = {
  daDecidere: (n) => `${n} to decide`,
  oggi: (n) => `${n} today`,
  datiFermi: 'data stalled',
  cliMutaConApi: 'The Orca CLI is not answering: the queue may be stale. Agent states come from the Orca window.',
  cliMuta: 'The Orca CLI is not answering: the data may be stale.',
  tuttoMuto: 'Neither the Orca CLI nor the state file is answering: the data may be stale.',
  ferma: { ferma: 'State file stopped', fermaBreve: 'state file stopped', nonAggiornati: 'sub-agents, context and overlaps are not updated', riavvia: 'Restart the program that writes it.' },
  fermaDa: (x, da) => `${x.ferma}${da ? ` since ${da}` : ''}: ${x.nonAggiornati}.`,
  decidiAdesso: 'Decide now',
  nienteDaDecidere: 'Nothing to decide',
  altreInCorsia: (n) => `+${n} more in lanes`,
  scadutiOggi: (n) => `${n} due today or overdue`,
  riposo: (di, lavoro, agenti) => `Nothing to decide in ${di ? `${di}'s queue` : 'the queue'}. ${lavoro} of ${agenti} agents working.`,
  nuove: (nome, n) => (n === 1 ? `${nome}: something new is waiting on you` : `${nome}: ${n} new things are waiting on you`),
  riga: (chi, cosa) => `${chi}: ${cosa}`,
  frasi: {},
  fuori: (nome, n) => (n === 1 ? `${nome}: something is outside the hierarchy` : `${nome}: ${n} things are outside the hierarchy`),
  salto: (da, via, cosa) => `${da} asked you directly${via ? `, not ${via}` : ''}: ${cosa}`,
  scritto: (da, a, via) => `${da} wrote to ${a}${via ? `, not through ${via}` : ''}`,
  elenco: (nomi) => (nomi.length <= 1 ? (nomi[0] ?? '') : `${nomi.slice(0, -1).join(', ')} and ${nomi[nomi.length - 1]}`),
  nellaBarraDestra: (nome) => `${nome} is in the right sidebar.`,
  chatDiPrima: { aperta: (bot) => `Switched to a chat of ${bot}.`, nessuna: 'There is no other recent chat to switch to.', no: (motivo) => 'Cannot open the previous chat: ' + motivo },
  barraNonSiApre: (motivo) => 'Cannot open the sidebar: ' + motivo,
  tempo: (ms) => {
    const [n, u] = aPassi(ms)
    return `${n} ${u === 'm' ? 'min' : u === 'h' ? (n === 1 ? 'hour' : 'hours') : 'days'}`
  },
  piuVecchia: (t) => `waiting ${t}`,
  aspettaDaTanto: (nome, n, minuti) => (n === 1 ? `${nome}: something has waited on you for over ${minuti} minutes` : `${nome}: ${n} things have waited on you for over ${minuti} minutes`),
  daQuanto: (cosa, t) => `${cosa} (${t})`,
  altre: (n) => `and ${n} more`,
  automazioniFallite: (nome, n) => (n === 1 ? `${nome}: an automation failed` : `${nome}: ${n} automations failed`),
  fallita: (nome, bot, perche, n) => `${nome}${bot ? ` (${bot})` : ''}: ${n > 1 ? `failed ${n} times, last: ` : ''}${perche}`,
  perche: { mancata: 'its time passed while Orca was not running', controllo: 'the check before the run said no', nonDisponibile: 'its chat, bot or workspace was not available', accesso: 'the agent needs you to sign in', tempo: 'it timed out', spedizione: 'Orca could not start it' }
}

const ZH_TW: Parole = {
  daDecidere: (n) => `${n} 項待決定`,
  oggi: (n) => `今天 ${n} 項`,
  datiFermi: '資料已停止更新',
  cliMutaConApi: 'Orca CLI 沒有回應：佇列可能不是最新的。代理程式的狀態來自 Orca 視窗。',
  cliMuta: 'Orca CLI 沒有回應：資料可能不是最新的。',
  tuttoMuto: 'Orca CLI 和狀態檔都沒有回應：資料可能不是最新的。',
  ferma: { ferma: '狀態檔已停止更新', fermaBreve: '狀態檔已停止更新', nonAggiornati: '子代理程式、上下文和重疊資訊未更新', riavvia: '請重新啟動寫入該檔案的程式。' },
  fermaDa: (x, da) => `${x.ferma}${da ? `（自 ${da} 起）` : ''}：${x.nonAggiornati}。`,
  decidiAdesso: '現在決定',
  nienteDaDecidere: '沒有待決定的事',
  altreInCorsia: (n) => `泳道裡還有 ${n} 項`,
  scadutiOggi: (n) => `${n} 項今天到期或已逾期`,
  riposo: (di, lavoro, agenti) => `${di ? `${di} 的佇列` : '佇列'}裡沒有待決定的事。${agenti} 個代理程式中有 ${lavoro} 個工作中。`,
  nuove: (nome, n) => (n === 1 ? `${nome}：有新的事項等你處理` : `${nome}：有 ${n} 件新的事項等你處理`),
  riga: (chi, cosa) => `${chi}：${cosa}`,
  frasi: { 'Asking for a permission': '正在要求權限', 'Waiting for your answer': '正在等你回答' },
  fuori: (nome, n) => (n === 1 ? `${nome}：有一件事不符合階層規則` : `${nome}：有 ${n} 件事不符合階層規則`),
  salto: (da, via, cosa) => `${da} 直接向你提問${via ? `，沒有經過 ${via}` : ''}：${cosa}`,
  scritto: (da, a, via) => `${da} 寫給了 ${a}${via ? `，沒有經過 ${via}` : ''}`,
  elenco: (nomi) => nomi.join('、'),
  nellaBarraDestra: (nome) => `${nome} 在右側邊欄。`,
  chatDiPrima: { aperta: (bot) => `已切換到 ${bot} 的對話。`, nessuna: '沒有其他最近的對話可以切換。', no: (motivo) => `無法開啟上一個對話：${motivo}` },
  barraNonSiApre: (motivo) => `無法開啟側邊欄：${motivo}`,
  tempo: (ms) => {
    const [n, u] = aPassi(ms)
    return `${n} ${u === 'm' ? '分鐘' : u === 'h' ? '小時' : '天'}`
  },
  piuVecchia: (t) => `最久已等 ${t}`,
  aspettaDaTanto: (nome, n, minuti) => (n === 1 ? `${nome}：有一件事等你超過 ${minuti} 分鐘` : `${nome}：有 ${n} 件事等你超過 ${minuti} 分鐘`),
  daQuanto: (cosa, t) => `${cosa}（已等 ${t}）`,
  altre: (n) => `還有 ${n} 項`,
  automazioniFallite: (nome, n) => (n === 1 ? `${nome}：自動化執行失敗` : `${nome}：${n} 個自動化執行失敗`),
  fallita: (nome, bot, perche, n) => `${nome}${bot ? `（${bot}）` : ''}：${n > 1 ? `失敗 ${n} 次，最近一次：` : ''}${perche}`,
  perche: { mancata: '到時間時 Orca 沒有在執行', controllo: '執行前的檢查未通過', nonDisponibile: '聊天、機器人或工作區無法使用', accesso: '代理程式需要你登入', tempo: '執行逾時', spedizione: 'Orca 無法啟動這次執行' }
}

const PAROLE: Partial<Record<LinguaPannello, Parole>> = { en: EN, 'zh-TW': ZH_TW }
export const parole = (lingua: LinguaPannello = 'en'): Parole => PAROLE[lingua] ?? EN
