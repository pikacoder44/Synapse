import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import App from './App.tsx'
import { AuthProvider } from './context/AuthContext.tsx'
import { GoogleOAuthProvider } from '@react-oauth/google'
import { googleScript } from './lib/googleScript.ts'
import { readRoute } from './lib/routes.ts'
import { preloadRoute } from './pages/registry.ts'

const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ||
  '39468790277-loh0ppihjm67q0n2mq3f6925s75hlahe.apps.googleusercontent.com';

// The boot mark stays until the first page can be drawn, so no skeleton comes between the two
void preloadRoute(readRoute().route, 1000).then(() => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID} onScriptLoadError={() => { googleScript.failed = true; }}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </GoogleOAuthProvider>
  </StrictMode>,
))
