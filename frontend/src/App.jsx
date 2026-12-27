import React, { lazy, Suspense } from 'react'
import { Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import Watt from './components/Watt.jsx'
import { useAuth } from './auth.jsx'
import { api } from './api.js'
import { useT } from './i18n.js'
import { Avatar, Icon, LangButton, Logo, ThemeButton } from './components/ui.jsx'
import './app.css'

import Landing from './pages/Landing.jsx'
import Auth from './pages/Auth.jsx'
import { BRAND } from './brand.js'
const Home = lazy(() => import('./pages/Home.jsx'))
const NewForecast = lazy(() => import('./pages/NewForecast.jsx'))
const Plan = lazy(() => import('./pages/Plan.jsx'))
const History = lazy(() => import('./pages/History.jsx'))
const ForecastView = lazy(() => import('./pages/ForecastView.jsx'))
const Profile = lazy(() => import('./pages/Profile.jsx'))
const Settings = lazy(() => import('./pages/Settings.jsx'))
const Privacy = lazy(() => import('./pages/Privacy.jsx'))
const ModelStory = lazy(() => import('./pages/ModelStory.jsx'))
const Admin = lazy(() => import('./pages/Admin.jsx'))
const Appliances = lazy(() => import('./pages/Appliances.jsx'))
const BillCheck = lazy(() => import('./pages/BillCheck.jsx'))
const Split = lazy(() => import('./pages/Split.jsx'))
const Compare = lazy(() => import('./pages/Compare.jsx'))

// Plain words for every menu item. "tab": shown in the phone's bottom bar (the rest go under More).
const NAV = [
  { to: '/app', end: true, icon: 'home', label: 'Home', tab: 'Home' },
  { to: '/app/forecast', icon: 'bolt', label: 'Forecast next days', tab: 'Forecast' },
  { to: '/app/bill', icon: 'bill', label: 'Check my bill', tab: 'My bill' },
  { to: '/app/plan', icon: 'plan', label: 'Plan a building' },
  { to: '/app/appliances', icon: 'plug', label: 'Appliances' },
  { to: '/app/split', icon: 'users', label: 'Split a bill' },
  { to: '/app/history', icon: 'clock', label: 'History', tab: 'History' },
]

// Clicking a menu item again opens a fresh page (new form), even if you are already on it.
function Fresh({ page: Page }) {
  const loc = useLocation()
  return <Page key={loc.key} />
}

function Splash() {
  return <div className="splash" role="status"><Logo size={44} /><span className="mute">Loading…</span></div>
}

function RequireAuth({ children }) {
  const { user } = useAuth()
  const loc = useLocation()
  if (user === undefined) return <Splash />
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />
  return children
}

// Shown on every page of a demo: what it is, and the way to keep your work.
function DemoBanner({ onLeave }) {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const toRegister = async () => {       // signing out deletes the demo, then the sign-up page opens
    setBusy(true)
    try { await api('/api/auth/logout', { method: 'POST' }) } finally { window.location.assign('/register') }
  }
  return (
    <div className="demo-banner" role="status">
      <Icon name="info" size={18} />
      <span><b>{t('You’re trying the demo.')}</b> {t('Everything works, but nothing is kept: it’s deleted when you sign out or after 24 hours.')}</span>
      <span className="cta"><button type="button" className="btn primary sm" onClick={toRegister} disabled={busy}>{t('Create a free account')}</button>
        <button type="button" className="btn ghost sm" onClick={onLeave}>{t('Leave the demo')}</button></span>
    </div>
  )
}

// Phones: four main places and a "More" sheet for the rest.
function TabBar({ user, onSignOut }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  useEffect(() => setOpen(false), [loc.pathname])
  useEffect(() => {
    if (!open) return
    const esc = e => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open])
  const more = [...NAV.filter(n => !n.tab), { to: '/app/profile', icon: 'user', label: 'Profile' }]
  const inMore = more.some(n => loc.pathname.startsWith(n.to)) || ['/app/settings', '/app/admin', '/app/profile'].some(p => loc.pathname.startsWith(p))
  return <>
    {open && <div className="sheet-bg" onClick={() => setOpen(false)} />}
    {open && <div className="sheet" role="dialog" aria-modal="true" aria-label="More">
      <div className="sheet-grip" aria-hidden="true" />
      {more.map(n => <NavLink key={n.to} to={n.to} className="sheet-link" onClick={() => setOpen(false)}><Icon name={n.icon} /><span>{t(n.label)}</span></NavLink>)}
      <NavLink to="/app/settings" className="sheet-link" onClick={() => setOpen(false)}><Icon name="gear" /><span>{t('Settings')}</span></NavLink>
      {user.role === 'admin' && <NavLink to="/app/admin" className="sheet-link" onClick={() => setOpen(false)}><Icon name="shield" /><span>Admin</span></NavLink>}
      <div className="sheet-row"><ThemeButton label /><LangButton className="sheet-link as-btn" /><button className="sheet-link as-btn" onClick={onSignOut}><Icon name="out" /><span>{t('Sign out')}</span></button></div>
    </div>}
    <nav className="tabbar" aria-label="Main">
      {NAV.filter(n => n.tab).map(n => <NavLink key={n.to} to={n.to} end={n.end}><Icon name={n.icon} size={22} /><span>{t(n.tab)}</span></NavLink>)}
      <button type="button" className={'tab-more' + (inMore || open ? ' active' : '')} aria-expanded={open} onClick={() => setOpen(o => !o)}><Icon name={open ? 'close' : 'more'} size={22} /><span>{t('More')}</span></button>
    </nav>
  </>
}

function AppShell() {
  const t = useT()
  const { user, logout } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const navRef = useRef(null)
  useEffect(() => {       // move the highlight bar to the active menu item
    const n = navRef.current, a = n && n.querySelector('a.active')
    if (!n) return
    n.style.setProperty('--ind-y', a ? `${a.offsetTop}px` : '0px')
    n.style.setProperty('--ind-h', a ? `${a.offsetHeight}px` : '0px')
  }, [loc.pathname, user.role])
  const name = user.display_name || user.email.split('@')[0]
  return (
    <div className="shell">
      <aside className="side" aria-label="Main">
        <NavLink to="/app" className="side-logo"><Logo /><span>{BRAND}</span></NavLink>
        <nav ref={navRef} className="side-nav">
          <span className="side-ind" aria-hidden="true" />
          {NAV.map(n => <NavLink key={n.to} to={n.to} end={n.end} className="side-link"><Icon name={n.icon} /><span>{t(n.label)}</span></NavLink>)}
          <NavLink to="/app/settings" className="side-link"><Icon name="gear" /><span>{t('Settings')}</span></NavLink>
          {user.role === 'admin' && <NavLink to="/app/admin" className="side-link"><Icon name="shield" /><span>Admin</span></NavLink>}
        </nav>
        {/* Always visible, whatever the screen height: you, your settings, and the way out. */}
        <div className="side-foot">
          <div className="side-prefs"><ThemeButton label /><LangButton className="side-pref" /></div>
          <div className="side-me">
            <NavLink to="/app/profile" className="side-user" title={t('Profile')}><Avatar user={user} size={36} /><span><b>{name}</b><small className="mute">{user.is_demo ? t('Deleted after 24 hours') : user.email}</small></span></NavLink>
            <button type="button" className="side-out" onClick={logout} aria-label={t('Sign out')} title={t('Sign out')}><Icon name="out" /></button>
          </div>
        </div>
      </aside>
      <header className="topbar">
        <NavLink to="/app" className="side-logo"><Logo /><span>{BRAND}</span></NavLink>
        <LangButton className="iconbtn langbtn-sm" />
        <ThemeButton />
        {user.role === 'admin' && <NavLink to="/app/admin" className="iconbtn" aria-label="Admin"><Icon name="shield" /></NavLink>}
        <NavLink to="/app/settings" className="iconbtn" aria-label="Settings"><Icon name="gear" /></NavLink>
        <NavLink to="/app/profile" aria-label="Profile"><Avatar user={user} size={34} /></NavLink>
      </header>
      <main className="main" id="main">
        {user.is_demo && <DemoBanner onLeave={logout} />}
        <Suspense fallback={<Splash />}><div className="route-fade" key={loc.pathname}><Outlet /></div></Suspense>
      </main>
      <TabBar user={user} onSignOut={logout} />
    </div>
  )
}

export default function App() {
  const { user } = useAuth()
  return (
    <Routes>
      <Route path="/" element={user ? <Navigate to="/app" replace /> : <Landing />} />
      <Route path="/login" element={<Auth mode="login" />} />
      <Route path="/register" element={<Auth mode="register" />} />
      <Route path="/privacy" element={<Suspense fallback={<Splash />}><Privacy /></Suspense>} />
      <Route path="/how-it-was-built" element={<Suspense fallback={<Splash />}><ModelStory /></Suspense>} />
      <Route path="/app" element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route index element={<Home />} />
        <Route path="forecast" element={<Fresh page={NewForecast} />} />
        <Route path="plan" element={<Fresh page={Plan} />} />
        <Route path="appliances" element={<Fresh page={Appliances} />} />
        <Route path="bill" element={<Fresh page={BillCheck} />} />
        <Route path="split" element={<Fresh page={Split} />} />
        <Route path="history" element={<History />} />
        <Route path="history/:id" element={<ForecastView />} />
        <Route path="compare" element={<Compare />} />
        <Route path="profile" element={<Profile />} />
        <Route path="settings" element={<Settings />} />
        <Route path="admin" element={<Admin />} />
      </Route>
      <Route path="*" element={<div className="splash"><Watt mood="sad" size={96} /><h2>Page not found</h2><p className="mute">This page doesn’t exist, or it moved.</p><a className="btn ghost" href="/">Go to the home page</a></div>} />
    </Routes>
  )
}
