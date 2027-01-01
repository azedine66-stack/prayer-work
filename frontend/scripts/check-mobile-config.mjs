import { loadEnv } from 'vite';

const env = loadEnv('mobile', process.cwd(), 'VITE_');
let url;
try { url = new URL(env.VITE_API_URL); } catch { /* Report the configuration below. */ }
if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
  console.error('Configurez VITE_API_URL avec une URL HTTPS publique dans frontend/.env.mobile.');
  process.exit(1);
}
