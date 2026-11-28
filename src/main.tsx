import React from 'react';
import { recordSiteVisit } from './utils/siteVisits';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { ThemeProvider } from './components/ThemeProvider';
import { AuthProvider } from './components/AuthProvider';
import { FirebaseSyncProvider } from './components/FirebaseSyncProvider';
import { ErrorBoundary } from './components/ErrorBoundary';
import { isUserWorking, shouldReloadForUpdate } from './utils/swUpdate';
import '@fontsource-variable/archivo';
import './styles/globals.css';
import './styles/neumorphism.css';

// The service worker serves the cached version first and installs a new deploy in the background.
// When that new version takes over within a minute of opening the page (the first visit after a
// deploy), reload once so phones don't keep running the old app, but only if nobody has touched the
// page yet: a reload under someone typing a score (or filling the registration form) loses it. Later,
// or once the page is in use, wait for the next load.
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
  const openedAt = Date.now();
  let reloading = false;
  let interacted = false;
  const markInteracted = () => { interacted = true; };
  (['pointerdown', 'keydown', 'input', 'change'] as const).forEach((type) => {
    window.addEventListener(type, markInteracted, { capture: true, passive: true });
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !shouldReloadForUpdate({ openedAt, now: Date.now(), interacted, working: isUserWorking() })) return;
    reloading = true;
    window.location.reload();
  });
}

if (import.meta.env.PROD) {
  void recordSiteVisit();
  document.addEventListener('visibilitychange', recordSiteVisit);
  window.addEventListener('pageshow', recordSiteVisit);
  window.setInterval(recordSiteVisit, 60000);
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <FirebaseSyncProvider>
            <HashRouter>
              <App />
            </HashRouter>
          </FirebaseSyncProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
