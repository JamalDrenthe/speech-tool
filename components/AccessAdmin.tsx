import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { collection, deleteField, limit, onSnapshot, query, runTransaction, serverTimestamp, Timestamp, where, doc } from 'firebase/firestore';
import { auth, db } from '../services/firebase';
import { accessCollection, invoiceAccessState, invoiceEndOfDay, invoiceLastDay, type AccessStatus } from '../services/speechAccess';
import { readProfile, type WorkspaceProfile } from '../services/workspaceProfile';

const labels: Record<AccessStatus, string> = { pending: 'In afwachting', approved: 'Facturen en toegang', rejected: 'Geweigerd' };
type Entry = { id: string; email: string; status: AccessStatus; createdAt?: Timestamp;
  invoicePaidAt?: Timestamp; invoiceAccessUntil?: Timestamp; invoiceConfirmedBy?: string };

export default function AccessAdmin({ openStudio }: { openStudio: () => void }) {
  const [tab, setTab] = useState<AccessStatus>('pending');
  const [rows, setRows] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirming, setConfirming] = useState('');
  const [details,setDetails] = useState<{uid:string; profile?:WorkspaceProfile|null; message?:string}>();
  useEffect(() => {
    if (!db) return;
    return onSnapshot(query(collection(db, accessCollection), where('status', '==', tab), limit(50)), snap => {
      const next = snap.docs.map(d => {
        const data = d.data();
        return { id: d.id, email: String(data.email), status: tab, createdAt: data.createdAt,
          invoicePaidAt: data.invoicePaidAt, invoiceAccessUntil: data.invoiceAccessUntil, invoiceConfirmedBy: data.invoiceConfirmedBy };
      });
      next.sort((a, b) => (a.createdAt?.toDate().valueOf() ?? 0) - (b.createdAt?.toDate().valueOf() ?? 0));
      setRows(next); setLoading(false);
    }, () => { setError('Aanvragen konden niet worden geladen. Vernieuw de pagina.'); setLoading(false); });
  }, [tab]);

  async function inspect(uid:string) {
    if (details?.uid===uid) { setDetails(undefined); return; }
    setDetails({uid,message:'Profielgegevens laden…'});
    try {
      const profile=await readProfile(uid);
      setDetails(current=>current?.uid===uid?{uid,profile,message:profile?undefined:'Geen profielgegevens ingevuld.'}:current);
    } catch {setDetails(current=>current?.uid===uid?{uid,message:'Profielgegevens konden niet worden geladen.'}:current);}
  }
  async function decide(row: Entry, status: 'approved' | 'rejected') {
    const owner = auth?.currentUser;
    if (!db || !owner || saving) return;
    setSaving(row.id); setError(''); setNotice('');
    try {
      const ref = doc(db, accessCollection, row.id);
      await runTransaction(db, async tx => {
        if ((await tx.get(ref)).data()?.status !== row.status) throw new Error('Review changed.');
        tx.update(ref, { status, reviewedBy: owner.uid, reviewedAt: serverTimestamp(),
          invoicePaidAt: deleteField(), invoiceAccessUntil: deleteField(), invoiceConfirmedBy: deleteField() });
      });
      setNotice(status === 'approved' ? 'Aanvraag goedgekeurd. Regel de factuur apart; toegang staat nog uit.' : 'Toegang geweigerd of ingetrokken.');
    } catch { setError('Wijziging niet opgeslagen. Controleer de huidige status en probeer opnieuw.'); }
    finally { setSaving(''); }
  }

  async function confirmPayment(event: React.FormEvent<HTMLFormElement>, row: Entry) {
    event.preventDefault();
    const owner = auth?.currentUser;
    if (!db || !owner || saving || row.status !== 'approved') return;
    const until = invoiceEndOfDay(String(new FormData(event.currentTarget).get('until') ?? ''));
    const now = Date.now();
    const previousEnd = row.invoiceAccessUntil?.toMillis?.();
    if (!Number.isFinite(until) || until <= Math.max(now, previousEnd ?? 0) || until > now + 366 * 86_400_000) {
      setError('Kies een latere einddatum binnen 366 dagen.'); return;
    }
    setSaving(row.id); setError(''); setNotice('');
    try {
      const ref = doc(db, accessCollection, row.id);
      await runTransaction(db, async tx => {
        const data = (await tx.get(ref)).data();
        if (data?.status !== 'approved' || data.invoiceAccessUntil?.toMillis?.() !== previousEnd) throw new Error('Review changed.');
        tx.update(ref, { invoicePaidAt: serverTimestamp(), invoiceAccessUntil: Timestamp.fromMillis(until),
          invoiceConfirmedBy: owner.uid });
      });
      setConfirming('');
      setNotice('Betaling genoteerd. Studio open tot en met ' + invoiceLastDay(until) + '.');
    } catch { setError('Betaling niet genoteerd. Toegang is niet gewijzigd. Controleer de huidige status en probeer opnieuw.'); }
    finally { setSaving(''); }
  }

  function billingLabel(row: Entry) {
    const until = row.invoiceAccessUntil?.toMillis?.();
    const state = invoiceAccessState(row.status, row.invoicePaidAt?.toMillis?.(), until, row.invoiceConfirmedBy);
    return state === 'active' && until !== undefined ? 'Actief tot en met ' + invoiceLastDay(until)
      : state === 'invoice-expired' ? 'Betaalde periode verlopen' : 'Wacht op factuurbetaling';
  }

  return <>
    <div className="sp-admin-head">
      <div><span className="sp-eyebrow"><ShieldCheck size={17} /> Beheer</span><h1>Aanvragen beheren</h1><p>Beoordeel aanvragen en bevestig alleen betalingen die je buiten SpeechOS hebt ontvangen. SpeechOS verstuurt of incasseert geen facturen.</p></div>
      <button className="sp-button sp-secondary" onClick={openStudio}>Open studio</button>
    </div>
    <section className="sp-card">
      <nav className="sp-actions" aria-label="Aanvraagstatus">
        {(Object.keys(labels) as AccessStatus[]).map(status => <button className={'sp-button ' + (status === tab ? 'sp-primary' : 'sp-secondary')} key={status}
          aria-pressed={status === tab} onClick={() => { if (status !== tab) { setRows([]); setLoading(true); setError(''); setDetails(undefined); setConfirming(''); setTab(status); } }}>{labels[status]}</button>)}
      </nav>
      <p role="status">{loading ? 'Aanvragen laden…' : error || notice || (rows.length === 0 ? 'Geen aanvragen met deze status.' : '')}</p>
      {rows.length > 0 && <ul className="sp-requests">{rows.map(row => <li key={row.id}><div>
        <strong>{row.email}</strong>{row.createdAt && <small>{row.createdAt.toDate().toLocaleDateString('nl-NL')}</small>}
        {tab === 'approved' && <small>{billingLabel(row)}</small>}
        {details?.uid===row.id && <div className="sp-request-profile">
          {details.profile ? <dl>
            <dt>Naam</dt><dd>{details.profile.name}</dd>
            {details.profile.company && <><dt>Bedrijf</dt><dd>{details.profile.company}</dd></>}
            <dt>Gebruiksdoel</dt><dd>{details.profile.purpose}</dd>
          </dl> : <small role="status">{details.message}</small>}
        </div>}
      </div><div className="sp-actions">
        <button className="sp-button sp-secondary" aria-expanded={details?.uid===row.id} onClick={()=>void inspect(row.id)}>Profiel</button>
        {tab !== 'approved' && <button className="sp-button sp-primary" disabled={Boolean(saving)} onClick={() => void decide(row, 'approved')}>Goedkeuren</button>}
        {tab === 'approved' && confirming !== row.id &&
          <button type="button" className="sp-button sp-primary" disabled={Boolean(saving)} onClick={() => {setConfirming(row.id);setError('');}}>Factuurbetaling noteren</button>}
        {tab === 'approved' && confirming === row.id &&
          <form onSubmit={event => void confirmPayment(event, row)}>
            <label>Toegang tot en met <input name="until" type="date" required /></label>
            <label><input type="checkbox" required /> Ik heb de factuurbetaling ontvangen.</label>
            <button type="submit" className="sp-button sp-primary" disabled={Boolean(saving)}>Bevestig en activeer</button>{' '}
            <button type="button" className="sp-button sp-secondary" onClick={() => setConfirming('')} disabled={Boolean(saving)}>Annuleren</button>
          </form>}
        {tab !== 'rejected' && <button className="sp-button sp-secondary" disabled={Boolean(saving)} onClick={() => void decide(row, 'rejected')}>{tab === 'approved' ? 'Intrekken' : 'Weigeren'}</button>}
      </div></li>)}</ul>}
      {rows.length === 50 && <p>Er worden 50 aanvragen tegelijk getoond. Na behandeling verschijnen de volgende.</p>}
    </section>
  </>;
}
