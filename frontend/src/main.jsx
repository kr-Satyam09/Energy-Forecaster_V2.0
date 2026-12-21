import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource-variable/archivo/wdth.css'
import './styles.css'
import App from './App.jsx'
import { AuthProvider } from './auth.jsx'
import { applyPrefs } from './prefs.js'
import { applyLang } from './i18n.js'
import Waking from './components/Waking.jsx'

applyPrefs()
applyLang()
createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider><App /></AuthProvider>
      <Waking />
    </BrowserRouter>
  </React.StrictMode>
)
