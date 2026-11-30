import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

const root = document.getElementById('root')!;
const app = <StrictMode><App initialPath={location.pathname} /></StrictMode>;
// Production pages are prerendered (real HTML for search engines); hydrate them. In development, render fresh.
if (root.firstElementChild) hydrateRoot(root, app);
else createRoot(root).render(app);
