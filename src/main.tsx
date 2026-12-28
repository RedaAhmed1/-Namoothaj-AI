import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Sync persisted light/dark preference before first render to avoid contrast flash
try {
  const savedTheme = localStorage.getItem('namoothaj_theme');
  if (savedTheme === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
} catch {
  // Ignore storage restrictions
}

createRoot(document.getElementById('root')!).render(<App />);
