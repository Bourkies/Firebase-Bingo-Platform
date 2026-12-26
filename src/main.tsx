import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { installDevConsoleCapture } from './utils/devConsoleCapture';
import './index.css';

if (import.meta.env.DEV) {
  installDevConsoleCapture();
}

const rootElement = document.getElementById('root');

if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}
