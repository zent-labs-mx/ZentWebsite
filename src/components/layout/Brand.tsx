import { Link } from 'react-router-dom'

export function Brand() {
  return (
    <Link className="brand" to="/" aria-label="ZENT, inicio">
      <span className="brand-word">ZENT<span className="brand-period">.</span></span>
    </Link>
  )
}
