// Trascinare le righe di un elenco: si prende la maniglia, o la riga dove non ci sono tasti (col mouse), e si lascia dove
// deve stare. Qui c'è solo il gesto: quando la riga cade, `posa(id, prima)` dice quale e davanti a quale altra.
const SOGLIA = 4

/** Davanti a quale riga cade, dato il punto `y`: la prima col centro più in basso. Vuoto: in fondo. `righe`: le altre, in ordine. */
export const cadeDavanti = (righe, y) => righe.find((r) => y < (r.alto + r.basso) / 2)?.id ?? ''

/** Monta il gesto sulla pagina. `fine()`: il gesto è finito, si può ridisegnare. Torna `{ attivo() }`: mentre si trascina non si ridisegna. */
export function montaTrascina({ posa, fine }) {
  let preso = null
  const altre = () => [...preso.lista.children].filter((r) => r !== preso.riga)
  const segna = (davanti) => {
    const righe = altre()
    for (const r of righe) r.classList.toggle('cade-qui', r.dataset.riga === davanti)
    righe.at(-1)?.classList.toggle('cade-dopo', !davanti)
  }
  const lascia = (vale) => {
    if (!preso) return
    const { riga, lista, mosso, davanti } = preso
    if (mosso) {
      for (const r of altre()) r.classList.remove('cade-qui', 'cade-dopo')
      riga.classList.remove('trascinata')
      lista.classList.remove('si-trascina')
      riga.style.removeProperty('--giu')
    }
    preso = null
    if (!mosso) return
    if (vale) posa(riga.dataset.riga, davanti)
    fine()
  }
  document.addEventListener('pointerdown', (evento) => {
    if (preso || evento.button !== 0 || !evento.isPrimary || !(evento.target instanceof Element)) return
    const riga = evento.target.closest('[data-riga]')
    if (!riga) return
    // Col dito la riga scorre la pagina: si trascina solo dalla maniglia.
    if (!evento.target.closest('[data-maniglia]') && (evento.pointerType !== 'mouse' || evento.target.closest('button, input, select, a, [data-ferma]'))) return
    const lista = riga.parentElement
    preso = { riga, lista, dito: evento.pointerId, y: evento.clientY, alto: lista.getBoundingClientRect().top, mosso: false, davanti: '' }
  })
  document.addEventListener('pointermove', (evento) => {
    if (!preso || evento.pointerId !== preso.dito) return
    if (!evento.buttons || !preso.riga.isConnected) return lascia(false)
    if (!preso.mosso) {
      if (Math.abs(evento.clientY - preso.y) < SOGLIA) return
      preso.mosso = true
      preso.riga.classList.add('trascinata')
      preso.lista.classList.add('si-trascina')
      // Il clic che segue va alla riga, non al tasto che sta sotto.
      try { preso.riga.setPointerCapture(preso.dito) } catch { /* il puntatore non c'è già più */ }
    }
    const righe = altre()
    preso.davanti = cadeDavanti(righe.map((r) => { const m = r.getBoundingClientRect(); return { id: r.dataset.riga, alto: m.top, basso: m.bottom } }), evento.clientY)
    segna(preso.davanti)
    // Un elenco più lungo della pagina scorre da sé: resta in vista il posto dove la riga cade.
    ;(righe.find((r) => r.dataset.riga === preso.davanti) ?? righe.at(-1))?.scrollIntoView?.({ block: 'nearest' })
    preso.riga.style.setProperty('--giu', evento.clientY - preso.y - (preso.lista.getBoundingClientRect().top - preso.alto) + 'px')
  })
  document.addEventListener('pointerup', (evento) => { if (evento.pointerId === preso?.dito) lascia(true) })
  document.addEventListener('pointercancel', (evento) => { if (evento.pointerId === preso?.dito) lascia(false) })
  document.addEventListener('keydown', (evento) => { if (evento.key === 'Escape') lascia(false) })
  window.addEventListener('blur', () => lascia(false))
  return { attivo: () => Boolean(preso?.mosso) }
}
