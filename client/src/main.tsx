import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import ResetPasswordPage from './pages/ResetPasswordPage';
import ConfirmEmailPage from './pages/ConfirmEmailPage';
import './styles.css';

const container = document.getElementById('root');
if (!container) throw new Error('Root container is missing from index.html');

const path = window.location.pathname;
const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
const queryParams = new URLSearchParams(window.location.search);
const linkType = hashParams.get('type') ?? queryParams.get('type') ?? '';
const hasLinkToken = Boolean(
  hashParams.get('access_token') || hashParams.get('token_hash') || queryParams.get('token_hash'),
);

// Supabase emails redirect back into this app:
//  - /reset-password for recovery links
//  - /auth/confirm for signup confirmation links, which is also handled when
//    Supabase appends the session to the project's Site URL root instead.
const isResetRoute = /^\/reset-password\/?$/.test(path);
const isConfirmRoute = /^\/auth\/confirm\/?$/.test(path) || /^\/confirm\/?$/.test(path);
const isConfirmRedirect = !isResetRoute && !isConfirmRoute && linkType === 'signup' && hasLinkToken;

let page = <App />;
if (isResetRoute) {
  page = <ResetPasswordPage />;
} else if (isConfirmRoute || isConfirmRedirect) {
  page = <ConfirmEmailPage />;
}

createRoot(container).render(<StrictMode>{page}</StrictMode>);
