import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { installBrowserMock } from './browserMock.ts'
import App from './App.tsx'

installBrowserMock()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
