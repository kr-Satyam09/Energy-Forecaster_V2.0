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
  const logout = async () => { try { await api('/api/auth/logout', { method: 'POST' }) } finally { setUser(null) } }

  return <Ctx.Provider value={{ user, setUser, meta, refresh, login, register, logout }}>{children}</Ctx.Provider>
}
