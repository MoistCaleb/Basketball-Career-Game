import { createRoot } from 'react-dom/client';
import App from './ui/App';
import './ui/styles.css';
import { initAudio } from './ui/sound';
initAudio();
createRoot(document.getElementById('root')!).render(<App />);

// Installable + offline when served as its own site (not inside an embed).
if ('serviceWorker' in navigator && window.top === window && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
