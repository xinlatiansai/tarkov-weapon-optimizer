import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './mobile.css';
import { MobileApp } from './MobileApp';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <MobileApp />
    </StrictMode>,
  );
}
