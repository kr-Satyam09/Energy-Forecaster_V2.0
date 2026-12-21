import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, ensureCsrf } from './api.js'

const Ctx = createContext(null)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined)   // undefined = still checking, null = signed out
  const [meta, setMeta] = useState(null)

  const refresh = useCallback(async () => {
    try { setUser(await api('/api/auth/me')) } catch { setUser(null) }
  }, [])

  useEffect(() => {
    ensureCsrf()
    refresh()
    api('/api/meta').then(setMeta).catch(() => setMeta(null))
  }, [refresh])

  const login = async (email, password) => setUser(await api('/api/auth/login', { method: 'POST', body: { email, password } }))
  const register = async (email, password, display_name) =>
    setUser(await api('/api/auth/register', { method: 'POST', body: { email, password, display_name: display_name || null } }))
  // "Try the demo": a temporary account with no email or password, deleted after 24 hours or at sign-out.
  const startDemo = async () => setUser(await api('/api/auth/demo', { method: 'POST' }))
  // A full reload after signing out: no redirect race, and nothing from the session stays in memory.
  const logout = async () => { try { await api('/api/auth/logout', { method: 'POST' }) } finally { try { sessionStorage.removeItem('ef-welcomed') } catch { /* private mode */ } window.location.assign('/') } }

  return <Ctx.Provider value={{ user, setUser, meta, refresh, login, register, logout, startDemo }}>{children}</Ctx.Provider>
}
