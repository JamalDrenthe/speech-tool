import React, { lazy, Suspense, useEffect, useState } from 'react';
import { createUserWithEmailAndPassword, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { auth } from './services/firebase';
import './landing.css';

const Studio = lazy(() => import('./App'));
type Mode = 'Inloggen' | 'Account maken' | 'Wachtwoord herstellen';

export default function Landing() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(Boolean(auth));
  const [mode, setMode] = useState<Mode>('Inloggen');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => auth ? onAuthStateChanged(auth, next => {
    setUser(next);
    setLoading(false);
  }) : undefined, []);

  function switchMode(next: Mode) {
    setMode(next);
    setMessage('');
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!auth || busy) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email')).trim();
    const password = String(data.get('password') ?? '');
    setBusy(true);
    setMessage('');
    try {
      if (mode === 'Wachtwoord herstellen') {
        await sendPasswordResetEmail(auth, email);
        setMessage('Als dit e-mailadres geregistreerd is, ontvang je een herstellink.');
      } else if (mode === 'Account maken') {
        await createUserWithEmailAndPassword(auth, email, password);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch {
      setMessage('De aanvraag is mislukt. Controleer je gegevens en probeer het opnieuw.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <main className="speech-loading">Sessie laden…</main>;
  if (user && auth) return <>
    <div className="speech-account">{user.email} <button onClick={() => signOut(auth!)}>Uitloggen</button></div>
    <Suspense fallback={<p>Studio laden…</p>}><Studio /></Suspense>
  </>;

  return <main className="speech-home" lang="nl">
    <header><img src="/jdlogo-mark-light.png" alt="" />Speech Tool</header>
    <div className="speech-layout">
      <section className="speech-intro">
        <h1>Geef je tekst<br/><em>een stem.</em></h1>
        <p>Maak van een script een voice-over, laat twee stemmen in gesprek gaan of zet een opname om in tekst.</p>
        <div className="speech-wave" aria-hidden="true">{Array.from({ length: 60 }, (_, i) =>
          <i key={i} style={{height: (12 + 80 * Math.abs(Math.sin(i * .49) * Math.cos(i * .12))) + '%'}} />)}</div>
      </section>
      <section className="speech-form"><h2>{mode}</h2>
        <form onSubmit={submit}>
          <label>E-mailadres<input type="email" name="email" autoComplete="email" required/></label>
          {mode !== 'Wachtwoord herstellen' && <label>Wachtwoord<input name="password" type="password" required minLength={mode === 'Account maken' ? 6 : undefined} autoComplete={mode === 'Account maken' ? 'new-password' : 'current-password'}/></label>}
          <button className="speech-submit" disabled={!auth || busy}>{busy ? 'Even geduld…' : mode === 'Wachtwoord herstellen' ? 'Stuur herstellink' : mode}</button>
        </form>
        <p role="status">{message || (!auth && 'Inloggen is nog niet beschikbaar.')}</p>
        <nav>{(['Inloggen','Account maken','Wachtwoord herstellen'] as Mode[]).filter(m => m !== mode).map(m => <button key={m} disabled={busy} onClick={() => switchMode(m)}>{m}</button>)}</nav>
      </section>
    </div>
  </main>;
}
