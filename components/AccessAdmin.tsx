import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { collection, limit, onSnapshot, query, serverTimestamp, updateDoc, where, doc } from 'firebase/firestore';
import { auth, db } from '../services/firebase';
import { accessCollection, type AccessStatus } from '../services/speechAccess';

const labels: Record<AccessStatus, string> = { pending: 'In afwachting', approved: 'Goedgekeurd', rejected: 'Geweigerd' };
type Entry = { id: string; email: string; createdAt?: { toDate(): Date } };

export default function AccessAdmin({ openStudio }: { openStudio: () => void }) {
  const [tab, setTab] = useState<AccessStatus>('pending');
  const [rows, setRows] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!db) return;
    return onSnapshot(query(collection(db, accessCollection), where('status', '==', tab), limit(50)), snap => {
      const next = snap.docs.map(d => ({ id: d.id, email: String(d.data().email), createdAt: d.data().createdAt }));
      next.sort((a, b) => (a.createdAt?.toDate().valueOf() ?? 0) - (b.createdAt?.toDate().valueOf() ?? 0));
      setRows(next); setLoading(false);
    }, () => { setError('Aanvragen konden niet worden geladen. Vernieuw de pagina.'); setLoading(false); });
  }, [tab]);

  async function decide(id: string, status: AccessStatus) {
    if (!db || !auth?.currentUser || saving) return;
    setSaving(id); setError(''); setNotice('');
    try {
      await updateDoc(doc(db, accessCollection, id), { status, reviewedBy: auth.currentUser.uid, reviewedAt: serverTimestamp() });
      setNotice(status === 'approved' ? 'Toegang goedgekeurd.' : 'Toegang geweigerd of ingetrokken.');
    } catch { setError('Wijziging niet opgeslagen. Probeer het opnieuw.'); }
    finally { setSaving(''); }
  }

  return <>
    <div className="sp-admin-head">
      <div><span className="sp-eyebrow"><ShieldCheck size={17} /> Beheer</span><h1>Aanvragen beheren</h1><p>Beslis wie toegang krijgt tot de audiostudio.</p></div>
      <button className="sp-button sp-secondary" onClick={openStudio}>Open studio</button>
    </div>
    <section className="sp-card">
      <nav className="sp-actions" aria-label="Aanvraagstatus">
        {(Object.keys(labels) as AccessStatus[]).map(status => <button className={'sp-button ' + (status === tab ? 'sp-primary' : 'sp-secondary')} key={status}
          aria-pressed={status === tab} onClick={() => { if (status !== tab) { setRows([]); setLoading(true); setError(''); setTab(status); } }}>{labels[status]}</button>)}
      </nav>
      <p role="status">{loading ? 'Aanvragen laden…' : error || notice || (rows.length === 0 ? 'Geen aanvragen met deze status.' : '')}</p>
      {rows.length > 0 && <ul className="sp-requests">{rows.map(row => <li key={row.id}><div>
        <strong>{row.email}</strong>{row.createdAt && <small>{row.createdAt.toDate().toLocaleDateString('nl-NL')}</small>}
      </div><div className="sp-actions">
        {tab !== 'approved' && <button className="sp-button sp-primary" disabled={Boolean(saving)} onClick={() => void decide(row.id, 'approved')}>Goedkeuren</button>}
        {tab !== 'rejected' && <button className="sp-button sp-secondary" disabled={Boolean(saving)} onClick={() => void decide(row.id, 'rejected')}>{tab === 'approved' ? 'Intrekken' : 'Weigeren'}</button>}
      </div></li>)}</ul>}
      {rows.length === 50 && <p>Er worden 50 aanvragen tegelijk getoond. Na behandeling verschijnen de volgende.</p>}
    </section>
  </>;
}
