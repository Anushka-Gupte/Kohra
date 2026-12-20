import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { LanguageProvider } from './i18n/LanguageContext';
import { VoiceProvider } from './i18n/VoiceContext';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LanguageProvider>
      <VoiceProvider>
        <App />
      </VoiceProvider>
    </LanguageProvider>
  </StrictMode>
);
