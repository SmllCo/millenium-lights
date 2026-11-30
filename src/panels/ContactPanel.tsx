// Contact form. Messages go to a server function; the recipient address never reaches the browser.
import { FormEvent, useEffect, useRef, useState } from 'react';
import { CONFIG } from '../config';
import { useApp } from '../AppContext';
import { SheetHead } from '../components/Sheet';
import { loadScript } from '../lib/util';

let tsLoaded: Promise<boolean> | null = null;
const loadTurnstile = () => {
  if (!CONFIG.TURNSTILE_SITE_KEY) return Promise.resolve(false);
  if (!tsLoaded) tsLoaded = loadScript('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit').then(() => true).catch(() => false);
  return tsLoaded;
};

export function ContactPanel() {
  const { close } = useApp();
  const [v, setV] = useState({ name: '', email: '', message: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const opened = useRef(Date.now()), hp = useRef<HTMLInputElement>(null), ts = useRef<HTMLDivElement>(null), token = useRef('');
  const refs = { name: useRef<HTMLInputElement>(null), email: useRef<HTMLInputElement>(null), message: useRef<HTMLTextAreaElement>(null) };

  useEffect(() => {
    loadTurnstile().then((ok) => {
      const T = (window as any).turnstile;
      if (ok && T && ts.current) try { T.render(ts.current, { sitekey: CONFIG.TURNSTILE_SITE_KEY, theme: 'dark', callback: (t: string) => { token.current = t; }, 'expired-callback': () => { token.current = ''; } }); } catch { /* ignore */ }
    });
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const name = v.name.trim(), email = v.email.trim(), message = v.message.trim();
    const er: Record<string, string> = {
      name: name ? '' : 'Please enter your name.',
      email: !email ? 'Please enter your email address.' : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? '' : 'Please enter a valid email address.',
      message: message ? '' : 'Please write a message.',
    };
    setErr(er);
    if (er.name || er.email || er.message) { (er.name ? refs.name : er.email ? refs.email : refs.message).current?.focus(); return; }
    setBusy(true);
    const fail = () => { setBusy(false); setErr({ all: 'We couldn’t send your message. Please try again.' }); try { (window as any).turnstile?.reset(ts.current); token.current = ''; } catch { /* ignore */ } };
    if (!CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY) return fail();
    try {
      const r = await fetch(CONFIG.SUPABASE_URL.replace(/\/$/, '') + '/functions/v1/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: CONFIG.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + CONFIG.SUPABASE_ANON_KEY },
        body: JSON.stringify({ name, email, message, website: hp.current?.value || '', elapsed: Date.now() - opened.current, turnstile: token.current }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok || out.ok !== true) return fail();
    } catch { return fail(); }
    setSent(true);
  };

  if (sent) return (
    <>
      <SheetHead title="Get in touch" onClose={close} />
      <div className="sh-b">
        <p className="prose" style={{ margin: 0, color: '#c9d5ea' }} role="status">Thanks for reaching out! Your message has been sent.</p>
        <button className="primary" style={{ marginTop: 20 }} onClick={close}>Back to the world</button>
      </div>
    </>
  );
  const f = (k: 'name' | 'email' | 'message') => (e: any) => setV((x) => ({ ...x, [k]: e.target.value }));
  return (
    <>
      <SheetHead title="Get in touch" onClose={close} />
      <div className="sh-b">
        <p className="prose" style={{ margin: '0 0 4px', color: '#c9d5ea' }}>Have a question, suggestion or something to share? We’d love to hear from you.</p>
        <form noValidate onSubmit={submit}>
          <label className="lbl" htmlFor="cName">Name</label>
          <input ref={refs.name} className="in" id="cName" maxLength={80} autoComplete="name" required value={v.name} onChange={f('name')} aria-describedby="ceName" />
          <div className="err" id="ceName">{err.name}</div>
          <label className="lbl" htmlFor="cEmail">Email address</label>
          <input ref={refs.email} className="in" id="cEmail" type="email" maxLength={254} autoComplete="email" inputMode="email" required value={v.email} onChange={f('email')} aria-describedby="ceEmail" />
          <div className="err" id="ceEmail">{err.email}</div>
          <label className="lbl" htmlFor="cMsg">Message</label>
          <textarea ref={refs.message} className="in" id="cMsg" maxLength={4000} required value={v.message} onChange={f('message')} aria-describedby="ceMsg" />
          <div className="err" id="ceMsg">{err.message}</div>
          <input ref={hp} className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" />
          <div ref={ts} style={{ marginTop: 14 }} />
          <button className="primary go" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send message'}</button>
          <div className="err" role="alert" style={{ textAlign: 'center' }}>{err.all}</div>
        </form>
      </div>
    </>
  );
}
