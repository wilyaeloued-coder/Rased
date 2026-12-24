import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider } from './contexts/AuthContext';
import App from './App.tsx';
import './index.css';


type AdaptiveSurface = 'mobile' | 'tablet' | 'desktop' | 'tv' | 'kiosk';

function applyAdaptiveSurface() {
  const root = document.documentElement;
  const params = new URLSearchParams(window.location.search);
  const override = params.get('surface');
  const width = window.innerWidth;
  const surface: AdaptiveSurface =
    override === 'tv' || override === 'kiosk'
      ? override
      : width <= 640
        ? 'mobile'
        : width <= 1024
          ? 'tablet'
          : width <= 1440
            ? 'desktop'
            : 'tv';

  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const noHover = window.matchMedia('(hover: none)').matches;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  root.dataset.surface = surface;
  root.dataset.input = surface === 'tv' ? 'remote' : coarsePointer || noHover ? 'touch' : 'pointer';
  root.dataset.orientation = window.matchMedia('(orientation: portrait)').matches ? 'portrait' : 'landscape';
  root.dataset.reducedMotion = reducedMotion ? 'reduce' : 'no-preference';
}

if (typeof window !== 'undefined') {
  applyAdaptiveSurface();
  window.addEventListener('resize', applyAdaptiveSurface, { passive: true });
  window.addEventListener('orientationchange', applyAdaptiveSurface, { passive: true });
  window.matchMedia('(pointer: coarse)').addEventListener?.('change', applyAdaptiveSurface);
  window.matchMedia('(hover: none)').addEventListener?.('change', applyAdaptiveSurface);
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', applyAdaptiveSurface);
}

// Register Service Worker immediately so browser installability triggers without waiting for external tiles/fonts
if (typeof window !== 'undefined' && 'serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
    // Fallback registration handled by registerSW.js
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <App />
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>
);
