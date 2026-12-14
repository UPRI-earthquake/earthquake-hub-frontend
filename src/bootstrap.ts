import './index.css';
import { startAnalytics } from './analytics';
import { loadRuntimeConfig } from './config/env';

async function start() {
  try {
    await loadRuntimeConfig();
  } catch {
    const error = document.createElement('p');
    error.setAttribute('role', 'alert');
    error.textContent = 'EarthquakeHub could not load its deployment settings. Contact the site administrator.';
    document.getElementById('root')?.appendChild(error);
    return;
  }

  startAnalytics();
  await import('./index');
}

void start();
