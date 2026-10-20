import { ArrowDownRight, ArrowUpRight, Cpu, Layers3, MoveUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { SectionEyebrow } from '../components/SectionEyebrow'

export function HomePage() {
  return (
    <div className="home-page">
      <section className="home-hero page-shell">
        <div className="hero-copy">
          <SectionEyebrow>ESTUDIO DE TECNOLOGÍA · MÉXICO</SectionEyebrow>
          <h1>Ideas que<br />toman <span>forma.</span></h1>
          <p className="hero-lede">Diseñamos soluciones digitales y objetos físicos para hacer que lo complejo se sienta simple.</p>
          <div className="hero-actions"><Link className="button button-dark" to="/3dprints">Explora ZENT 3D <ArrowUpRight size={17} /></Link><a className="text-link" href="mailto:hola@zent.mx">Conoce nuestra consultoría <ArrowUpRight size={16} /></a></div>
        </div>
        <div className="hero-art" aria-label="Detalle de impresión 3D naranja" role="img">
          <div className="art-index">01 / 03 <span>OBJETO EN ESTUDIO</span></div>
          <div className="art-disc"><div className="art-core" /><div className="art-ring" /></div>
          <div className="art-caption"><span>Forma / 001</span><span>PLA · Tangerine</span></div>
          <span className="art-coordinate">19°25' N&nbsp;&nbsp; 99°08' W</span>
        </div>
        <a className="hero-scroll" href="#enfoque"><ArrowDownRight size={17} /> Desliza para descubrir</a>
      </section>
      <section className="focus-section page-shell" id="enfoque">
        <div className="section-heading"><SectionEyebrow>LO QUE HACEMOS</SectionEyebrow><p>Un mismo pensamiento.<br /><span>Distintas posibilidades.</span></p></div>
        <div className="focus-grid">
          <Link to="/" className="focus-card focus-it"><span className="focus-number">01 — DIGITAL</span><Cpu size={27} strokeWidth={1.4} /><h2>Consultoría<br />IT</h2><span className="focus-link">Sistemas que resuelven <MoveUpRight size={16} /></span></Link>
          <Link to="/3dprints" className="focus-card focus-print"><span className="focus-number">02 — MATERIAL</span><Layers3 size={27} strokeWidth={1.4} /><h2>ZENT 3D<br />Prints</h2><span className="focus-link">Objetos con propósito <MoveUpRight size={16} /></span></Link>
        </div>
      </section>
    </div>
  )
}
