import { createRoot } from 'react-dom/client';
import { App } from './App';
import { IS_PREVIEW_BUILD } from './config';
import { AppProvider } from './data/AppContext';
import { LockProvider } from './security/LockProvider';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <AppProvider>
    <LockProvider>
      <App />
    </LockProvider>
  </AppProvider>,
);

// Lets the app open without internet and be added to the home screen.
if (!IS_PREVIEW_BUILD && import.meta.env.PROD && 'serviceWorker' in navigator) {
  void import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true }));
}
