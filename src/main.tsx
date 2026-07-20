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
