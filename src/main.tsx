import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { ThemeProvider } from './components/ThemeProvider';
import { AuthProvider } from './components/AuthProvider';
import { FirebaseSyncProvider } from './components/FirebaseSyncProvider';
import { ErrorBoundary } from './components/ErrorBoundary';
import '@fontsource-variable/archivo';
import './styles/globals.css';

// The service worker serves the cached version first and installs a new deploy in the background.
// When that new version takes over within a minute of opening the page (the first visit after a
// deploy), reload once so phones don't keep running the old app. Later than that, wait for the
// next load so nobody loses a score they are typing.
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
  const openedAt = Date.now();
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || Date.now() - openedAt > 60_000) return;
    reloading = true;
    window.location.reload();
  });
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
