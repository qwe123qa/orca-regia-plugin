// Un valore nello storage del plugin (storage:own), con le regole giuste per non perderlo: non si scrive finché non lo si
// è letto almeno una volta (se no una lettura andata male cancellerebbe quello che c'era), le scritture vanno in fila, e
// quello che cambia un'altra finestra del pannello arriva da solo.

/**
 * `pulisci(x)`: da quello che c'è nello storage (qualunque cosa) a un valore buono. `cambiate()`: il valore è cambiato, si
 * ridisegna. `cambia(fai)`: da un valore al prossimo (lo stesso oggetto: niente da fare); torna false se non si è salvato.
 */
export async function cassetto({ storage, chiave, pulisci, cambiate = () => {} }) {
  let valore = pulisci(null), letto = false, giro = 0, inVolo = 0, fila = Promise.resolve()
  const leggi = async () => {
    const mio = giro, dentro = pulisci(await storage.get(chiave))
    // Intanto qui è cambiato qualcosa: vale quello.
    if (letto && (mio !== giro || inVolo)) return false
    valore = dentro
    return (letto = true)
  }
  try {
    await leggi()
  } catch {
    // Lo storage non risponde: si riprova alla prima modifica, e fino ad allora non si scrive.
  }
  try {
    storage?.onDidChange?.((cambio) => {
      if (cambio && typeof cambio.key === 'string' && cambio.key !== chiave) return
      leggi().then((nuovo) => nuovo && cambiate()).catch(() => {})
    })
  } catch {
    // Un Orca senza questo evento: le modifiche fatte altrove arrivano alla prossima apertura.
  }
  return {
    get valore() { return valore },
    async cambia(fai) {
      try {
        if (!letto) await leggi()
        const nuovo = fai(valore)
        if (nuovo === valore) return true
        valore = nuovo
        giro++
        inVolo++
        cambiate()
        const scrivi = fila.then(() => storage.set(chiave, nuovo)).finally(() => inVolo--)
        fila = scrivi.catch(() => {})
        await scrivi
        return true
      } catch {
        return false
      }
    }
  }
}
