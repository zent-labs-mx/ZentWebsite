import { ArrowLeft, ArrowUpRight, Layers3 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { SectionEyebrow } from '../components/SectionEyebrow'
import { getWhatsAppLink, hasDirectWhatsAppNumber } from '../services/contact'

const requestTypes = ['Llaveros y accesorios', 'Regalos personalizados', 'Recuerdos para eventos', 'Ideas para proyectos empresariales']

export function CustomPage() {
  const whatsappUrl = getWhatsAppLink('Hola, quiero solicitar una cotización para un proyecto personalizado de ZENT 3D Prints.')

  return (
    <section className="custom-page custom-request-page page-shell">
      <Link to="/3dprints" className="back-link"><ArrowLeft size={16} /> Volver a ZENT 3D Prints</Link>
      <div className="custom-request-grid">
        <div>
          <SectionEyebrow>PROYECTOS A MEDIDA</SectionEyebrow>
          <h1>Una idea también<br />puede <span>imprimirse.</span></h1>
          <p>Desde un detalle para regalar hasta una pieza para un proyecto especial: cuéntanos qué te gustaría crear y revisamos sus posibilidades contigo.</p>
          <a className="button button-dark" href={whatsappUrl} target="_blank" rel="noreferrer">Solicitar una cotización <ArrowUpRight size={17} /></a>
          {!hasDirectWhatsAppNumber && <div className="contact-setup-note"><strong>WhatsApp abre el selector de contactos.</strong><span>El número oficial aún no está configurado para abrir el chat directamente.</span></div>}
          <small>La cotización y las opciones se confirman para cada solicitud.</small>
        </div>
        <div className="request-types"><span className="request-types-title"><Layers3 size={16} /> PODEMOS EXPLORAR</span>{requestTypes.map((type, index) => <div key={type}><span>0{index + 1}</span><p>{type}</p><ArrowUpRight size={15} /></div>)}<span className="request-orbit" aria-hidden="true" /></div>
      </div>
    </section>
  )
}
