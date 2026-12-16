import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowRight, AudioLines, Captions, Check, Clock, LogIn, Mic, Moon, ShieldCheck, Sun, Users } from 'lucide-react';
import { createUserWithEmailAndPassword, GoogleAuthProvider, onIdTokenChanged, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut, updateProfile, type User } from 'firebase/auth';
import { doc, getDocFromServer, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './services/firebase';
import { startPlan, maxTranscriptSeconds } from './services/speechPlan';
import { accessCollection, allowsLogin, ownerEmail, testEmail, invoiceAccessState, type StudioWorkflow } from './services/speechAccess';
import AccessAdmin from './components/AccessAdmin';
import SiteMenu from './components/SiteMenu';
import ProfileFields, { profileFrom } from './components/ProfileFields';
import { readProfile, saveProfile } from './services/workspaceProfile';
import './landing.css';

const Studio = lazy(() => import('./App'));
type Mode = 'Inloggen' | 'Registreren' | 'Wachtwoord herstellen';
type Gate = StudioWorkflow | 'checking' | 'verify' | 'profile' | 'application' | 'admin' | 'unsupported' | 'error';
const modes: Mode[] = ['Inloggen', 'Registreren', 'Wachtwoord herstellen'];
const features = [
  { icon: Mic, title: 'Voice-over', text: 'Zet een script of losse tekst om in gesproken audio. Kies een stem die past bij je video, uitleg of concept.' },
  { icon: Users, title: 'Dialoog', text: 'Geef verschillende sprekers ieder een eigen stem. Handig voor interviews, scripts en luistervoorbeelden.' },
  { icon: Captions, title: 'Transcriptie', text: 'Maak tekst van een bestaande opname zodat je het gesprek kunt nalezen, bewerken en verder verwerken.' },
];

function Brand() {
  return <a className="sp-brand" href="/" aria-label="SpeechOS start">
    <img className="brand-logo-dark" src="/speech-brand-dark.png" alt="" width="34" height="24" />
    <img className="brand-logo-light" src="/speech-brand-light.png" alt="" width="34" height="24" />
    <span>SpeechOS</span>
  </a>;
}

export default function Landing() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => localStorage.getItem('speech-tool-theme') === 'light' ? 'light' : 'dark');
  const [user, setUser] = useState<User | null>(null);
  const [loaded, setLoaded] = useState(!auth);
  const [gate, setGate] = useState<Gate>('checking');
  const registration = /^\/registreren\/?$/.test(location.pathname) || new URLSearchParams(location.search).has('registreren');
  const loginPage = /^\/inloggen\/?$/.test(location.pathname);
  const [mode, setMode] = useState<Mode>(() => registration ? 'Registreren' : 'Inloggen');
  const pricing = /^\/prijzen\/?$/.test(location.pathname);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [adminPanel, setAdminPanel] = useState(false);
  const [retry, setRetry] = useState(0);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('speech-tool-theme', theme);
  }, [theme]);
  const toggleTheme = () => setTheme(t => t === 'dark' ? 'light' : 'dark');

  useEffect(() => auth ? onIdTokenChanged(auth, next => {
    setUser(next);
    setGate('checking');
    setLoaded(true);
    setRetry(x => x + 1);
  }) : undefined, []);

  useEffect(() => {
    let dispose: undefined | (() => void);
    let expiry: number | undefined;
    const clearExpiry = () => window.clearTimeout(expiry);
    let active = true;
    const set = (next: Gate) => { if (active) setGate(next); };
    if (!user || !db) return;
    set('checking');
    const ref = doc(db, accessCollection, user.uid);
    void (async () => {
      const token = await user.getIdTokenResult();
      if (!active) return;
      if (!allowsLogin(user.email, token.signInProvider)) { set('unsupported'); return; }
      if (!user.emailVerified || !user.email) { set('verify'); return; }
      if (user.email === ownerEmail) { set('admin'); return; }
      const current = await getDocFromServer(ref);
      if (!current.exists() && active) {
        if (token.signInProvider === 'password' && !(await readProfile(user.uid))) { set('profile'); return; }
        set('application');
        return;
      }
      if (!active) return;
      dispose = onSnapshot(ref, { includeMetadataChanges: true }, value => {
        if (value.metadata.fromCache || value.metadata.hasPendingWrites) return;
        clearExpiry();
        const data = value.data();
        if (data?.email !== user.email) { set('error'); return; }
        const paidAt = data.invoicePaidAt?.toMillis?.();
        const until = data.invoiceAccessUntil?.toMillis?.();
        const refresh = () => {
          if (!active) return;
          const state = invoiceAccessState(data.status, paidAt, until, data.invoiceConfirmedBy);
          set(state);
          if (state === 'active') expiry = window.setTimeout(refresh, Math.max(1, Math.min(until - Date.now(), 2_147_483_647)));
        };
        refresh();
      }, () => { clearExpiry(); set('error'); });
    })().catch(() => set('error'));
    return () => { active = false; clearExpiry(); dispose?.(); };
  }, [user, retry]);

  function switchMode(next: Mode, focus = false) {
    setMode(next); setMessage('');
    if (focus) {
      panel.current?.scrollIntoView({ block: 'center' });
      panel.current?.querySelector('input')?.focus({ preventScroll: true });
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!auth || busy) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email')).trim();
    const password = String(form.get('password') ?? '');
    setBusy(true); setMessage('');
    try {
      if (mode === 'Wachtwoord herstellen') {
        await sendPasswordResetEmail(auth, email);
        setMessage('Als dit e-mailadres geregistreerd is, ontvang je een herstellink.');
      } else if (mode === 'Registreren') {
        const profile = profileFrom(form);
        if (!profile.name) { setMessage('Vul je volledige naam in.'); return; }
        const created = await createUserWithEmailAndPassword(auth, email, password);
        await Promise.all([saveProfile(created.user.uid, profile), updateProfile(created.user, { displayName: profile.name })]);
        await sendEmailVerification(created.user);
        setMessage('De bevestigingsmail is verstuurd.');
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch {
      setMessage(mode === 'Registreren' && auth.currentUser
        ? 'Je account is gemaakt, maar niet alles is opgeslagen. Bevestig eerst je e-mailadres; ontbrekende profielgegevens kun je daarna aanvullen.'
        : 'Dat is niet gelukt. Controleer je gegevens of probeer het later opnieuw.');
    } finally { setBusy(false); }
  }

  async function finishProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || busy) return;
    const profile = profileFrom(new FormData(event.currentTarget));
    setBusy(true); setMessage('');
    try {
      await saveProfile(user.uid, profile);
      await updateProfile(user, { displayName: profile.name });
      setRetry(x => x + 1);
    } catch { setMessage('Je profiel is niet opgeslagen. Probeer het opnieuw.'); }
    finally { setBusy(false); }
  }

  async function requestPlan() {
    if (!user?.email || !db || busy || gate !== 'application') return;
    const email = user.email;
    const ref = doc(db, accessCollection, user.uid);
    setBusy(true); setMessage('');
    try {
      await runTransaction(db, async tx => {
        if (!(await tx.get(ref)).exists()) tx.set(ref, { email, status: 'pending', createdAt: serverTimestamp() });
      });
      setRetry(x => x + 1);
    } catch { setMessage('Je aanvraag is niet verstuurd. Probeer het opnieuw.'); }
    finally { setBusy(false); }
  }

  async function googleLogin() {
    if (!auth || busy) return;
    setBusy(true); setMessage('');
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const result = await signInWithPopup(auth, provider);
      if (!allowsLogin(result.user.email, 'google.com')) {
        await signOut(auth);
        setMessage('Dit Google-account is niet toegelaten. Gebruik je e-mailadres en wachtwoord.');
      }
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setMessage(code === 'auth/popup-blocked'
          ? 'Je browser blokkeert het Google-venster. Sta pop-ups toe en probeer opnieuw.'
          : 'Google-inloggen is niet gelukt. Probeer het opnieuw of gebruik je e-mailadres en wachtwoord.');
      }
    } finally { setBusy(false); }
  }

  async function verifyEmail(resend: boolean) {
    if (!user || busy) return;
    setBusy(true); setMessage('');
    try {
      if (resend) { await sendEmailVerification(user); setMessage('Nieuwe bevestigingsmail verstuurd.'); }
      else {
        await user.reload();
        if (!user.emailVerified) setMessage('Je e-mailadres is nog niet bevestigd. Open eerst de link in je mailbox.');
        else { await user.getIdToken(true); setRetry(x => x + 1); }
      }
    } catch { setMessage('Niet gelukt. Probeer het straks opnieuw.'); }
    finally { setBusy(false); }
  }

  const logout = () => { setMessage(''); setMode('Inloggen'); setGate('checking'); setAdminPanel(false); if (auth) void signOut(auth); };
  if (!pricing && user && (gate === 'active' || (gate === 'admin' && !adminPanel))) return (
    <Suspense fallback={<div className="sp-studio-loading" role="status">Studio laden…</div>}>
      <Studio key={user.uid} theme={theme} toggleTheme={toggleTheme} accountEmail={user.email} accountName={user.displayName} accountUid={user.uid}
        isTester={user.email === testEmail} onLogout={logout}
        onResetPassword={user.email && user.providerData.some(provider=>provider.providerId==='password') ? async ()=>{
          if (auth && user.email) await sendPasswordResetEmail(auth, user.email);
        } : undefined}
        onManageRequests={gate === 'admin' ? () => setAdminPanel(true) : undefined} />
    </Suspense>
  );

  return <div id="start" className="sp-site">
    <header className="sp-top"><div className="sp-wrap sp-top-inner">
      <Brand />
      <div className="sp-header-controls">
        <SiteMenu email={user?.email} isAdmin={gate === 'admin'}>
          <button type="button" onClick={toggleTheme} data-menu-keep-open>
            {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            {theme === 'dark' ? 'Licht thema' : 'Donker thema'}
          </button>
          {pricing || loginPage || registration ? <a href="/">Naar SpeechOS</a> : !user && <a href="/#mogelijkheden">Mogelijkheden</a>}
          {!user && <><a href="/inloggen/" aria-current={loginPage ? 'page' : undefined}>Inloggen</a>
            <a href="/registreren/" aria-current={registration ? 'page' : undefined}>Registreren</a></>}
          <a href="/prijzen/" aria-current={pricing ? 'page' : undefined}>Prijzen</a>
          {user && gate === 'admin' && pricing && <a href="/">Aanvragen beheren</a>}
          {user && <button type="button" onClick={logout}>Uitloggen</button>}
        </SiteMenu>
      </div>
    </div></header>

    {pricing ? <main className="sp-wrap sp-price">
      <span className="sp-eyebrow"><AudioLines size={17} /> Abonnement</span>
      <h1>SpeechOS vanaf €{startPlan.euros} per maand</h1>
      <p>Voor makers die geregeld voice-overs, dialogen of transcripties nodig hebben.</p>
      <section className="sp-card sp-plan" aria-labelledby="plan-title">
        <h2 id="plan-title">SpeechOS Start</h2>
        <p><span className="sp-price-number">€{startPlan.euros}</span> per maand</p>
        <ul>
          <li><Check size={18}/><span><strong>{startPlan.transcriptMinutes} transcriptieminuten</strong> per kalendermaand. Maximaal {maxTranscriptSeconds / 60} minuten per opname.</span></li>
          <li><Check size={18}/><span><strong>{startPlan.generations} audiogeneraties</strong> per kalendermaand. Een voice-over of dialoog telt als één generatie; een batch telt per item.</span></li>
          <li><Check size={18}/><span>Toegang na goedkeuring van je aanvraag en bevestiging van je factuurbetaling.</span></li>
        </ul>
        <p>Vraag het Start-pakket aan. Na goedkeuring ontvang je de factuur apart. Er is geen online betaling en we schrijven niets automatisch af.</p>
        <p>Je werkruimte toont het resterende tegoed. Verwerking die mislukt telt niet mee.</p>
        <a className="sp-button sp-primary" href="/registreren/">Vraag het Start-pakket aan <ArrowRight size={17}/></a>
      </section>
    </main> : user && gate === 'admin' ? <main className="sp-wrap sp-admin">
      <AccessAdmin openStudio={() => setAdminPanel(false)} />
    </main> : <main className="sp-wrap">
      <div className={loginPage || registration || user ? "sp-auth-page" : "sp-hero sp-public-hero"}>
        {!loginPage && !registration && !user && <section className="sp-intro">
          <div className="sp-eyebrow"><AudioLines size={17} /> AI-audiostudio</div>
          <h1>Van tekst naar stem.<br /><span>Van audio naar tekst.</span></h1>
          <p>SpeechOS brengt voice-overs, dialogen en transcripties samen in één studio. Maak gesproken audio van je script of zet een opname om in tekst.</p>
          <a className="sp-button sp-primary" href="/registreren/">Vraag toegang aan <ArrowRight size={17} /></a>
          <div className="sp-wave" aria-hidden="true">{Array.from({ length: 41 }, (_, i) =>
            <i key={i} style={{ height: 14 + 76 * Math.abs(Math.sin(i * .49) * Math.cos(i * .16)) + '%' }} />)}</div>
        </section>}

        {(loginPage || registration || Boolean(user)) && <section ref={panel} className="sp-card sp-form" aria-labelledby="access-title">
          <span className="sp-eyebrow"><ShieldCheck size={17} /> Toegang op aanvraag</span>
          {!loaded || (user && gate === 'checking') ? <h2 id="access-title" role="status">Toegang controleren…</h2> :
            user ? gate === 'application' ? <>
              <h2 id="access-title">Vraag het Start-pakket aan</h2>
              <p>SpeechOS Start kost €{startPlan.euros} per maand. De beheerder beoordeelt je aanvraag. Bij goedkeuring ontvang je de factuur apart. Indienen kost nu niets.</p>
              <button type="button" className="sp-button sp-primary" disabled={busy} onClick={() => void requestPlan()}>{busy ? 'Aanvraag versturen…' : 'Verstuur mijn aanvraag'}</button>
              <a className="sp-button sp-secondary" href="/prijzen/">Bekijk het pakket</a>
            </> : gate === 'profile' ? <>
              <h2 id="access-title">Maak je aanvraag af</h2>
              <p>Je e-mailadres is bevestigd. Vul je profiel aan. Daarna kun je je aanvraag versturen.</p>
              <form onSubmit={finishProfile}><ProfileFields profile={{name:user.displayName ?? ''}} />
                <button className="sp-button sp-primary sp-submit" disabled={busy}>Sla profiel op</button></form>
            </> : <>
              <h2 id="access-title">{gate === 'verify' ? 'Bevestig je e-mailadres' : gate === 'pending' ? 'Wacht op beoordeling' : gate === 'awaiting-invoice' ? 'Aanvraag goedgekeurd' : gate === 'invoice-expired' ? 'Je betaalde periode is voorbij' : gate === 'rejected' ? 'Geen toegang tot de studio' : gate === 'unsupported' ? 'Deze inlogmethode is niet toegestaan' : 'Toegang niet gecontroleerd'}</h2>
              <p>{gate === 'verify' ? 'Open de link in je mailbox. Bevestig daarna hieronder om je aanvraag af te ronden.' :
                gate === 'pending' ? 'De beheerder beoordeelt je aanvraag. Bij goedkeuring ontvang je de factuur apart.' :
                gate === 'awaiting-invoice' ? 'We regelen de factuur apart. De studio opent zodra de beheerder je betaling heeft bevestigd.' :
                gate === 'invoice-expired' ? 'De studio opent opnieuw zodra de beheerder je betaling voor een nieuwe periode bevestigt.' :
                gate === 'rejected' ? 'Je aanvraag is niet goedgekeurd of je toegang is ingetrokken.' :
                gate === 'unsupported' ? 'Log uit en gebruik je e-mailadres en wachtwoord.' :
                'We konden je aanvraag niet ophalen. Probeer opnieuw.'}</p>
              {gate === 'verify' ? <div className="sp-actions">
                <button className="sp-button sp-primary" disabled={busy} onClick={() => void verifyEmail(false)}>Ik heb mijn e-mail bevestigd</button>
                <button className="sp-button sp-secondary" disabled={busy} onClick={() => void verifyEmail(true)}>Mail opnieuw sturen</button>
              </div> : gate !== 'unsupported' && <button className="sp-button sp-secondary" onClick={() => setRetry(x => x + 1)}>Status vernieuwen</button>}
            </> : <>
              <h2 id="access-title">{mode}</h2>
              <p>{mode === 'Registreren' ? 'Maak een account en bevestig je e-mailadres. Daarna kun je het Start-pakket op factuur aanvragen.' : mode === 'Inloggen' ? 'Log in om je aanvraag te bekijken of de studio te openen.' : 'Ontvang een link om je wachtwoord opnieuw in te stellen.'}</p>
              <form onSubmit={submit}>
                {mode === 'Registreren' && <ProfileFields />}
                <label>E-mailadres<input type="email" name="email" autoComplete="email" required /></label>
                {mode !== 'Wachtwoord herstellen' && <label>Wachtwoord<input name="password" type="password" required minLength={mode === 'Registreren' ? 8 : undefined} autoComplete={mode === 'Registreren' ? 'new-password' : 'current-password'} /></label>}
                <button className="sp-button sp-primary sp-submit" disabled={!auth || busy}>{busy ? 'Even geduld…' : mode === 'Wachtwoord herstellen' ? 'Stuur herstellink' : mode}<ArrowRight size={17} /></button>
              </form>
              {mode === 'Inloggen' && <div className="sp-google">
                <button className="sp-button sp-secondary" type="button" disabled={!auth || busy} onClick={() => void googleLogin()}>
                  <LogIn size={17} /> Inloggen met Google
                </button>
                <small>Alleen voor beheer en het vaste testaccount. Andere gebruikers loggen in met e-mail en wachtwoord.</small>
              </div>}
              <nav className="sp-form-links" aria-label="Accountacties">{modes.filter(m => m !== mode).map(m =>
                m === 'Wachtwoord herstellen' && !registration ? <button key={m} disabled={busy} onClick={() => switchMode(m)}>{m}</button>
                  : m !== 'Wachtwoord herstellen' ? <a key={m} href={m === 'Registreren' ? '/registreren/' : '/inloggen/'}>{m}</a> : null)}
              </nav>
            </>}
          <div className="sp-notice" role="status">{message || (!auth && 'Inloggen is niet beschikbaar.') || (gate === 'pending' && user ? <><Clock size={17} /> Aanvraag ontvangen</> : '')}</div>
        </section>}
      </div>

      {!loginPage && !registration && !user && <section id="mogelijkheden" className="sp-features" aria-labelledby="feature-title">
        <div className="sp-eyebrow"><Check size={17} /> Mogelijkheden</div>
        <h2 id="feature-title">Drie manieren om met spraak te werken</h2>
        <div className="sp-grid">{features.map(({ icon: Icon, title, text }) =>
          <article key={title} className="sp-card"><span className="sp-feature-icon"><Icon size={22} /></span><h3>{title}</h3><p>{text}</p></article>)}</div>
      </section>}
    </main>}
    <footer className="sp-wrap sp-footer"><Brand /><span>AI-audiostudio van Jamal Drenthe</span></footer>
  </div>;
}
