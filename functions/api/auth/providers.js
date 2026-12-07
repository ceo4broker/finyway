// Which "Continue with …" buttons to show in the login window (only names, never keys).
import { json } from '../../_auth.js';
import { PROVIDERS } from '../../_oauth.js';
export function onRequestGet({ env }){ return json(Object.fromEntries(Object.entries(PROVIDERS).map(([k, p]) => [k, p.on(env)]))); }
