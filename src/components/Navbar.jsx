import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useBrandTheme } from '../lib/brandTheme'
import { BRANDS } from '../lib/brands'

export default function Navbar({ session }) {
  const navigate = useNavigate()
  const theme = useBrandTheme()   // 'all' | 'seniors' | 'business'
  const logo = theme === 'all' ? `${import.meta.env.BASE_URL}logos/master.png` : BRANDS[theme].logo

  async function handleLogout() {
    await supabase.auth.signOut()
    navigate('/login')
  }

  return (
    <nav className="navbar">
      <Link to="/" className="navbar-brand">
        <img
          src={logo}
          alt="AI With Robert"
          className="navbar-logo"
          onError={e => { e.target.style.display = 'none' }}
        />
        <div className="navbar-title">
          <span className="navbar-name">AI With Robert</span>
          <span className="navbar-sub">Invoicing · {theme === 'all' ? 'Both businesses' : BRANDS[theme].label}</span>
        </div>
      </Link>

      <div className="navbar-actions">
        <Link
          to="/tax-summary"
          className="nav-link"
        >
          Tax Summary
        </Link>
        <Link
          to="/tax-settings"
          className="nav-link"
        >
          Tax Settings
        </Link>
        <Link
          to="/"
          className="nav-link"
        >
          Invoices
        </Link>
        {session?.user?.email && (
          <span className="navbar-user" style={{ display: 'none' }}>{session.user.email}</span>
        )}
        <button onClick={handleLogout} className="btn btn-ghost btn-sm" style={{ color: 'rgba(255,255,255,.8)', borderColor: 'rgba(255,255,255,.2)' }}>
          Sign Out
        </button>
      </div>
    </nav>
  )
}
