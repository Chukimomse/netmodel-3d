import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import * as actions from './actions'
import * as geometry from './geometry'
import { pickApi } from './Tools3D'

// acceso para pruebas automáticas
;(window as unknown as Record<string, unknown>).__nm = { ...actions, ...geometry, pick: (x: number, y: number) => pickApi.at(x, y) }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
