import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { applyAppearance, readWorkspaceSettings, systemPrefersDark } from './editor/settings'

applyAppearance(readWorkspaceSettings(), systemPrefersDark())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
