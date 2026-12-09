import { useState } from 'react'

export default function SupportWidget({ whatsappUrl, phone }) {
  const [open, setOpen] = useState(false)

  return (
    <aside className="support-widget" aria-label="Soporte de PetCocha">
      {open && <section className="support-panel" aria-labelledby="support-title">
        <button className="support-close" type="button" aria-label="Cerrar soporte" onClick={() => setOpen(false)}>×</button>
        <h2 id="support-title">¿Necesitas ayuda?</h2>
        <p>Escríbenos por WhatsApp y te ayudaremos con tu compra.</p>
        <span className="support-phone">+{phone}</span>
        <a className="button coral support-link" href={whatsappUrl} target="_blank" rel="noreferrer">Contactar por WhatsApp</a>
      </section>}
      <button className="support-trigger" type="button" aria-expanded={open} aria-controls="support-title" onClick={() => setOpen((value) => !value)}>
        <span aria-hidden="true">◉</span> Soporte
      </button>
    </aside>
  )
}
