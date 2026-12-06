import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import ResetPasswordPage from './pages/ResetPasswordPage';
import './styles.css';

const container = document.getElementById('root');
if (!container) throw new Error('Root container is missing from index.html');

// Supabase password-recovery emails redirect to /reset-password; every other
// path keeps rendering the dashboard, so existing routes are unchanged.
const isResetRoute = /^\/reset-password\/?$/.test(window.location.pathname);

createRoot(container).render(
  <StrictMode>{isResetRoute ? <ResetPasswordPage /> : <App />}</StrictMode>,
);
