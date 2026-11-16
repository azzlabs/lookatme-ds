import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '../ui/theme.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CallPage } from './CallPage.js';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CallPage />
  </StrictMode>,
);
