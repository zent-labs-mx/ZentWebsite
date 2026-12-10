import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { ArrowUpRight, CheckCircle2, Menu, MessageCircle, ShoppingCart, X } from 'lucide-react'
import { Brand } from './Brand'
import { getWhatsAppLink, hasDirectWhatsAppNumber } from '../../services/contact'
import { useCart } from '../../contexts/CartContext'
import { CartPanel } from '../CartPanel'

export function SiteLayout() {
  const [menuOpen, setMenuOpen] = useState(false)
  const { itemCount, openCart, toastMessage, dismissToast } = useCart()
  const { pathname, hash } = useLocation()
  const isPrintsArea = pathname.startsWith('/3dprints')
  const whatsappLink = getWhatsAppLink('Hola, quiero información sobre ZENT 3D Prints.')

  useEffect(() => {
    if (!hash) return
    const targetId = decodeURIComponent(hash.slice(1))
    requestAnimationFrame(() => document.getElementById(targetId)?.scrollIntoView())
  }, [hash, pathname])

  return (
    <>
      <a className="skip-link" href="#contenido">Saltar al contenido</a>
      <header className={`site-header${isPrintsArea ? ' store-header' : ''}`}>
        <div className="header-inner">
          <Brand />
          {isPrintsArea ? (
            <>
              <nav id="main-navigation" className={`main-nav store-nav${menuOpen ? ' store-nav-open' : ''}`} aria-label="Navegación de ZENT 3D Prints">
                <Link to="/" onClick={() => setMenuOpen(false)}>ZENT IT</Link>
                <NavLink to="/3dprints#catalogo" onClick={() => setMenuOpen(false)}>Catálogo de impresión 3D</NavLink>
              </nav>
              <a className="store-order-cta" href={whatsappLink} target="_blank" rel="noreferrer" aria-label="Pedir por WhatsApp, no necesitas cuenta en la tienda"><MessageCircle size={17} /><span>Pedir por WhatsApp</span></a>
              <button className="store-cart-button" type="button" aria-label={`Abrir carrito, ${itemCount} ${itemCount === 1 ? 'pieza' : 'piezas'}`} onClick={openCart}><ShoppingCart size={20} /><span>Carrito</span>{itemCount > 0 && <b>{itemCount}</b>}</button>
              <button className="mobile-menu" type="button" aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={menuOpen} aria-controls="main-navigation" onClick={() => setMenuOpen((open) => !open)}>{menuOpen ? <X size={21} /> : <Menu size={21} />}</button>
            </>
          ) : (
            <>
              <nav id="main-navigation" className={`main-nav${menuOpen ? ' main-nav-open' : ''}`} aria-label="Navegación principal">
                <NavLink to="/" end onClick={() => setMenuOpen(false)}>ZENT IT</NavLink>
                <NavLink to="/3dprints" onClick={() => setMenuOpen(false)}>Catálogo de impresión 3D</NavLink>
              </nav>
              <a className="header-contact" href="mailto:hola@zent.mx">Hablemos <ArrowUpRight size={15} /></a>
              <button className="mobile-menu" type="button" aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={menuOpen} aria-controls="main-navigation" onClick={() => setMenuOpen((open) => !open)}>{menuOpen ? <X size={21} /> : <Menu size={21} />}</button>
            </>
          )}
        </div>
      </header>
      <main id="contenido"><Outlet /></main>
      {isPrintsArea && <CartPanel />}
      {isPrintsArea && toastMessage && <div className="store-toast" role="status" aria-live="polite"><CheckCircle2 size={19} aria-hidden="true" /><span>{toastMessage}</span><button type="button" aria-label="Cerrar confirmación" onClick={dismissToast}>×</button></div>}
      {isPrintsArea ? (
        <footer className="site-footer store-footer">
          <div className="store-footer-brand"><Brand /><p>Ideas que toman forma.<br />Objetos hechos para tu día a día.</p></div>
          <div className="store-footer-links"><span className="footer-label">EXPLORA</span><Link to="/">ZENT Studio</Link><Link to="/3dprints">Catálogo</Link><Link to="/3dprints/personalizados">Piezas personalizadas</Link></div>
          <div className="store-footer-links"><span className="footer-label">HABLEMOS</span><a href={whatsappLink} target="_blank" rel="noreferrer">WhatsApp <ArrowUpRight size={13} /></a>{!hasDirectWhatsAppNumber && <span>Elige ZENT en tus contactos para enviar tu mensaje.</span>}<span>Redes sociales · por configurar</span></div>
          <div className="store-footer-bottom"><span>© {new Date().getFullYear()} ZENT</span><span>Tecnología con intención.</span></div>
        </footer>
      ) : (
        <footer className="site-footer"><Brand /><span>Tecnología con intención.</span><span>© {new Date().getFullYear()} ZENT</span></footer>
      )}
    </>
  )
}
