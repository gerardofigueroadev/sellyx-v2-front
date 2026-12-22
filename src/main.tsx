import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import OrderPublicPage from './public/OrderPublicPage';
import JobApplicationPage from './public/JobApplicationPage';
import { initAnalytics } from './lib/analytics';
import { isTauri } from './lib/isTauri';
import './App.css';

// Habilita los estilos responsive de celular (variante `m:` de Tailwind) solo
// en la web. En Tauri (escritorio) no se agrega: su layout no cambia.
if (!isTauri()) document.documentElement.classList.add('web');

// Las mini-webs públicas (/order/:token de pedidos y /jobs/:code de
// contratación) son árboles React AISLADOS: sin AuthProvider ni nada de Tauri.
// Se deciden por la URL antes de montar el POS para no arrastrar sus contextos.
const path = window.location.pathname;
const isPublicOrder = path.startsWith('/order/');
const isPublicJobs = path.startsWith('/jobs/');
const isPublic = isPublicOrder || isPublicJobs;

// Métricas/logs solo en el POS (web + escritorio), no en los formularios
// públicos. No-op si no hay VITE_POSTHOG_KEY configurada.
if (!isPublic) initAnalytics();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    {isPublicOrder ? <OrderPublicPage /> : isPublicJobs ? <JobApplicationPage /> : <App />}
  </React.StrictMode>
);
