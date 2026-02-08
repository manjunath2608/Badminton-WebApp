import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { ThemeProvider } from './components/ThemeProvider';
import { FirebaseSyncProvider } from './components/FirebaseSyncProvider';
import { ErrorBoundary } from './components/ErrorBoundary';
import './styles/globals.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <ThemeProvider>
        <FirebaseSyncProvider>
          <HashRouter>
            <App />
          </HashRouter>
        </FirebaseSyncProvider>
      </ThemeProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
