import { Link, NavLink, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useBrandTheme } from '../lib/brandTheme'
import { BRANDS } from '../lib/brands'

const Icon = ({ children }) => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)

export default function Navbar({ session }) {
  const navigate = useNavigate()
  const theme = useBrandTheme()   // 'all' | 'seniors' | 'business'
  const logo = BRANDS[theme]?.logo || `${import.meta.env.BASE_URL}logos/master.png`

  async function handleLogout() {
    await supabase.auth.signOut()
    navigate('/login')
  }

  return (
    <>
      <nav className="navbar">
        <Link to="/" className="navbar-brand">
          <img src={logo} alt="AI With Robert" className="navbar-logo" onError={e => { e.target.style.display = 'none' }} />
          <div className="navbar-title">
            <span className="navbar-name">AI With Robert</span>
            <span className="navbar-sub">Invoicing · {theme === 'all' ? 'Both businesses' : BRANDS[theme].label}</span>
          </div>
        </Link>

        {/* Wide screens: links in the top bar. Phones use the tab bar below instead. */}
        <div className="navbar-actions">
          <Link to="/expenses" className="nav-link nav-desktop">Expenses</Link>
          <Link to="/tax-summary" className="nav-link nav-desktop">Tax Summary</Link>
          <Link to="/profiles" className="nav-link nav-desktop">Profiles</Link>
          <Link to="/clients" className="nav-link nav-desktop">Clients</Link>
          <Link to="/tax-settings" className="nav-link nav-desktop">Tax Settings</Link>
          <Link to="/" className="nav-link nav-desktop">Invoices</Link>
          {session?.user?.email && (
            <span className="navbar-user" style={{ display: 'none' }}>{session.user.email}</span>
          )}
          <button onClick={handleLogout} className="btn btn-ghost btn-sm navbar-signout">Sign Out</button>
        </div>
      </nav>

      <nav className="tabbar" aria-label="Main">
        <NavLink to="/" end className="tab">
          <Icon><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><polyline points="14 3 14 8 19 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="15" y2="17"/></Icon>
          <span>Invoices</span>
        </NavLink>
        <NavLink to="/expenses" className="tab">
          <Icon><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/><line x1="7" y1="15" x2="11" y2="15"/></Icon>
          <span>Expenses</span>
        </NavLink>
        <Link to="/invoice/new" className="tab tab-new">
          <span className="tab-new-btn"><Icon><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></Icon></span>
          <span>New</span>
        </Link>
        <NavLink to="/tax-summary" className="tab">
          <Icon><line x1="5" y1="20" x2="5" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="19" y1="20" x2="19" y2="14"/></Icon>
          <span>Tax</span>
        </NavLink>
        <NavLink to="/tax-settings" className="tab">
          <Icon><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></Icon>
          <span>Settings</span>
        </NavLink>
      </nav>
    </>
  )
}
