// An anonymous random id for this browser, used only to enforce "one lightstick per person".
// Kept in both localStorage and a first-party cookie so clearing one doesn't reset it. It is
// hashed with a secret on the server and never shown anywhere.
import { rid } from './util';

const KEY = 'ml_device';
export function deviceId(): string {
  let id = '';
  try { id = localStorage.getItem(KEY) || ''; } catch { /* storage blocked */ }
  if (!/^[a-z0-9]{16,64}$/.test(id)) { const m = document.cookie.match(/(?:^|;\s*)ml_d=([a-z0-9]{16,64})/); id = m ? m[1] : ''; }
  if (!/^[a-z0-9]{16,64}$/.test(id)) id = rid(24);
  try { localStorage.setItem(KEY, id); } catch { /* ignore */ }
  try { document.cookie = `ml_d=${id}; Max-Age=${60 * 60 * 24 * 730}; Path=/; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`; } catch { /* ignore */ }
  return id;
}
