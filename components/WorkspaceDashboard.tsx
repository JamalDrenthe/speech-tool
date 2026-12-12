import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, AudioLines, Captions, CircleHelp, Clock3, Download, FolderOpen, Mic, ShieldCheck, UserRound, Users } from 'lucide-react';
import ProfileFields, { profileFrom } from './ProfileFields';
import { currentUsage, type StudioUsage } from '../services/geminiService';
import { startPlan } from '../services/speechPlan';
import { type WorkspaceProfile } from '../services/workspaceProfile';
import { deleteProject, readProject, writeProject, type Project, type ProjectDraft, type ProjectMode } from '../services/projectHistory';

export type WorkspaceView = 'dashboard' | 'editor' | 'profile' | 'help';
export const projectLabel: Record<ProjectMode,string> = { single:'Voice-over', dialogue:'Dialoog', transcribe:'Transcriptie', batch:'Batch' };
const statusLabel = { draft:'Concept', done:'Voltooid', failed:'Mislukt' };
const dateFormat = new Intl.DateTimeFormat('nl-NL',{ dateStyle:'medium',timeStyle:'short' });
const tasks = [
  {mode:'single',title:'Nieuwe voice-over',description:'Schrijf of plak je script en kies een stem.',icon:Mic},
  {mode:'dialogue',title:'Nieuwe dialoog',description:'Verdeel je script over twee stemmen.',icon:Users},
  {mode:'transcribe',title:'Nieuwe transcriptie',description:'Upload een opname of neem direct iets op.',icon:Captions},
] as const;
interface Props {
  view: Exclude<WorkspaceView,'editor'>;
  uid: string;
  email: string | null;
  displayName?: string | null;
  admin: boolean;
  tester: boolean;
  profile: WorkspaceProfile | null;
  profileLoading: boolean;
  saveProfile: (value: WorkspaceProfile) => Promise<void>;
  onResetPassword?: () => Promise<void>;
  rows: Array<Omit<Project,'sound'|'text'>>;
  loading: boolean;
  notice: string;
  onRefresh: () => void;
  openEditor: (mode: ProjectMode, draft?: ProjectDraft, fresh?: boolean) => void;
  onManageRequests?: () => void;
  setView: (view: WorkspaceView) => void;
}
export default function WorkspaceDashboard(p: Props) {
  const [filter,setFilter] = useState<'all' | ProjectMode>('all');
  const [selected,setSelected] = useState<Project>();
  const [quota,setQuota] = useState<StudioUsage>();
  const [quotaError,setQuotaError] = useState(false);
  const [pendingDelete,setPendingDelete] = useState<string>();
  const [operation,setOperation] = useState('');
  const [feedback,setFeedback] = useState('');
  const [audioURL,setAudioURL] = useState('');
  const detail = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titleRef.current?.focus(); }, [p.view]);
  useEffect(() => {
    if (p.admin || p.view !== 'dashboard') return;
    let active = true;
    setQuota(undefined); setQuotaError(false);
    currentUsage().then(q => { if (active) setQuota(q); }, () => { if (active) setQuotaError(true); });
    return () => { active = false; };
  }, [p.admin, p.uid, p.view]);
  useEffect(() => {
    if (!selected?.sound) { setAudioURL(''); return; }
    const url = URL.createObjectURL(selected.sound);
    setAudioURL(url);
    return () => URL.revokeObjectURL(url);
  },[selected?.sound]);
  useEffect(() => { if (selected) detail.current?.focus(); },[selected?.id]);
  const start = (mode: ProjectMode, draft?: ProjectDraft, fresh = false) => {
    setSelected(undefined); setFeedback(''); p.openEditor(mode,draft,fresh);
  };
  async function changeProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setOperation('profile'); setFeedback('');
    try { await p.saveProfile(profileFrom(new FormData(e.currentTarget))); setFeedback('Profiel opgeslagen in Firebase.'); }
    catch { setFeedback('Je profiel is niet opgeslagen. Probeer het opnieuw.'); }
    finally { setOperation(''); }
  }
  async function open(id:string) {
    setOperation(id);setFeedback('');setPendingDelete(undefined);
    try {
      const item=await readProject(p.uid,id);
      if (!item) {setFeedback('Project niet gevonden op dit apparaat.');return;}
      if (item.status==='draft' && item.draft) start(item.mode,item.draft);
      else setSelected(item);
    } catch {setFeedback('Project kon niet worden geopend.');}
    finally {setOperation('');}
  }
  async function remove(id:string) {
    setOperation(id);
    try {
      await deleteProject(p.uid,id);
      if(selected?.id===id) setSelected(undefined);
      setPendingDelete(undefined);setFeedback('Project verwijderd van dit apparaat.');p.onRefresh();
    } catch {setFeedback('Verwijderen is niet gelukt.');}
    finally{setOperation('');}
  }
  function download(item:Project) {
    const file = item.sound ?? (item.text !== undefined ? new Blob([item.text],{type:'text/plain;charset=utf-8'}) : null);
    if(!file) return;
    const url = URL.createObjectURL(file);
    const a=document.createElement('a');
    a.href=url;
    a.download='speechos-'+item.mode+'-'+item.id.slice(0,8)+(item.sound ? '.wav' : '.txt');
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);
  }
  const visible = filter === 'all' ? p.rows : p.rows.filter(r=>r.mode===filter);
  const name = (p.profile?.name ?? p.displayName)?.trim().split(/\s+/)[0];
  const role = p.admin ? 'Beheerder' : p.tester ? 'Testaccount' : 'Gebruiker';
  const recentDone = p.rows.filter(x=>x.status==='done').length;

  if (p.view==='profile') return <main className="workspace-shell">
    <button className="workspace-link" onClick={()=>p.setView('dashboard')}>← Werkruimte</button>
    <h1 tabIndex={-1} ref={titleRef}>Je profiel</h1>
    <p className="workspace-subtle">{p.email} · {role}. Je profiel wordt gekoppeld aan je SpeechOS-account.</p>
    <section className="workspace-card sp-form">
      {p.profileLoading ? <p role="status">Profiel laden…</p> : <form onSubmit={changeProfile}>
        <ProfileFields profile={p.profile ?? undefined} />
        <button className="sp-button sp-primary" disabled={Boolean(operation)}>Profiel opslaan</button>
      </form>}
      {p.onResetPassword && <button className="workspace-link" type="button" disabled={Boolean(operation)} onClick={async()=>{
        setOperation('reset'); try{await p.onResetPassword?.();setFeedback('Een herstellink is verstuurd naar je e-mailadres.');}
        catch{setFeedback('Herstellink niet verstuurd. Probeer het opnieuw.');}finally{setOperation('');}
      }}>Wachtwoord wijzigen via e-mail</button>}
      <p role="status">{feedback || p.notice}</p>
    </section>
  </main>;

  if (p.view==='help') return <main className="workspace-shell">
    <button className="workspace-link" onClick={()=>p.setView('dashboard')}>← Werkruimte</button>
    <h1 tabIndex={-1} ref={titleRef}>Hulp bij SpeechOS</h1>
    <div className="workspace-help">
      <details className="workspace-card" open><summary>Hoe maak ik gesproken audio?</summary><p>Kies Nieuwe voice-over of Nieuwe dialoog, voeg je script toe en kies één of twee stemmen. Genereer, luister terug en download het resultaat als WAV.</p></details>
      <details className="workspace-card"><summary>Hoe maak ik een transcript?</summary><p>Upload een bestand of neem audio op. Kies de taal en uitvoer in de editor. Je kunt het resultaat later in je geschiedenis openen, aanpassen en downloaden.</p></details>
      <details className="workspace-card"><summary>Waar zijn mijn projecten opgeslagen?</summary><p>Geschiedenis, opgeslagen stemmen en downloads blijven in deze browser voor dit account. Je naam, bedrijf, gebruiksdoel en transcriptietaal staan in Firebase. Wis je browsergegevens alleen nadat je belangrijke projecten hebt geëxporteerd.</p></details>
    </div>
  </main>;

  return <main className="workspace-shell">
    <div className="workspace-welcome">
      <div>
        <span className="workspace-eyebrow"><AudioLines size={17}/> Jouw SpeechOS-werkruimte</span>
        <h1 tabIndex={-1} ref={titleRef}>{name ? 'Welkom, '+name : 'Welkom in je studio'}</h1>
        <p className="workspace-subtle">Begin iets nieuws of pak een project weer op.</p>
      </div>
      <span className="workspace-role">{role}</span>
    </div>
    <div className="workspace-start-grid">
      {tasks.map(({mode,title,description,icon:Icon})=><button type="button" className="workspace-tile workspace-card" key={mode} onClick={()=>start(mode,undefined,true)}>
        <span className="workspace-glyph"><Icon size={22}/></span><strong>{title}</strong><span>{description}</span>
        <ArrowRight className="workspace-tile-arrow" size={18} aria-hidden="true"/>
      </button>)}
    </div>
    <div className="workspace-content-grid">
      <section className="workspace-card workspace-history" aria-labelledby="history-heading">
        <div className="workspace-head"><div><h2 id="history-heading"><Clock3 size={19}/> Geschiedenis</h2><p className="workspace-subtle">Laatste 50 projecten in deze browser.</p></div>
          <label><span className="workspace-sr">Projecttype</span><select value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}>
            <option value="all">Alle typen</option>{Object.entries(projectLabel).map(([v,label])=><option key={v} value={v}>{label}</option>)}
          </select></label></div>
        {(feedback || p.notice) && <p role="status" className="workspace-feedback">{feedback || p.notice}</p>}
        {p.loading ? <p role="status">Projecten laden…</p> : visible.length === 0 ?
          <div className="workspace-empty"><FolderOpen size={25} aria-hidden="true"/><strong>{filter==='all'?'Hier verschijnen je projecten':'Geen projecten met dit type'}</strong><p>Na een verwerking of het opslaan van een concept kun je hier verder.</p></div> :
          <ul className="workspace-projects">{visible.map(r=><li key={r.id}>
            <div><strong>{r.title}</strong><small>{projectLabel[r.mode]} · {dateFormat.format(r.at)}{r.seconds ? ' · '+Math.round(r.seconds)+' s' : ''}</small></div>
            <span className={'workspace-status workspace-status-'+r.status}>{statusLabel[r.status]}</span>
            {pendingDelete===r.id?<div className="workspace-row-actions"><span>Verwijderen?</span>
                <button className="workspace-link" onClick={()=>void remove(r.id)} disabled={Boolean(operation)}>Ja, verwijder</button>
                <button className="workspace-link" onClick={()=>setPendingDelete(undefined)}>Annuleren</button>
              </div>:<div className="workspace-row-actions">
                <button className="workspace-link" onClick={()=>void open(r.id)} disabled={Boolean(operation)}>{r.status==='draft'?'Bewerken':'Openen'}</button>
                <button className="workspace-link" aria-label={'Verwijder '+r.title} onClick={()=>setPendingDelete(r.id)}>Verwijder</button>
              </div>}
          </li>)}</ul>}
        {selected && <div ref={detail} tabIndex={-1} className="workspace-result">
          <div className="workspace-head"><h3>{selected.title}</h3><button className="workspace-link" onClick={()=>setSelected(undefined)}>Sluiten</button></div>
          {audioURL && <audio controls src={audioURL} />}
          {selected.text!==undefined && <label>Transcript bewerken<textarea rows={8} value={selected.text} onChange={e=>setSelected({...selected,text:e.target.value})}/></label>}
          {!selected.sound && selected.text===undefined && <p className="workspace-subtle">{selected.status==='failed'?'De verwerking is mislukt.':'Dit resultaat kon niet lokaal worden opgeslagen.'}</p>}
          <div className="workspace-row-actions">
            {selected.draft && <button className="sp-button sp-secondary" onClick={()=>start(selected.mode,selected.draft)}>In editor openen</button>}
            {!selected.draft && selected.status==='failed' && <button className="sp-button sp-secondary" onClick={()=>start(selected.mode)}>Opnieuw proberen</button>}
            {(selected.sound || selected.text!==undefined) && <button className="sp-button sp-secondary" onClick={()=>download(selected)}><Download size={17}/> Downloaden</button>}
            {selected.text!==undefined && <button className="sp-button sp-secondary" disabled={Boolean(operation)} onClick={async()=>{
              setOperation('edit');
              try{await writeProject(selected);setFeedback('Transcript bijgewerkt.');}catch{setFeedback('Niet opgeslagen. Download je tekst om die te bewaren.');}finally{setOperation('');}
            }}>Tekst opslaan</button>}
          </div>
        </div>}
      </section>
      <aside className="workspace-aside">
        <section className="workspace-card">
          <h2><AudioLines size={19}/> {p.admin ? 'Beheerderstoegang' : 'Abonnement'}</h2>
          {p.admin ? <p>Geen SpeechOS-generatielimiet. De gedeelde Gemini-limieten blijven gelden.</p> : <>
            <p>SpeechOS Start · per kalendermaand</p>
            {quota ? <dl>
              <dt>Audiogeneraties over</dt><dd>{quota.generationsLeft} / {startPlan.generations}</dd>
              <dt>Transcriptietijd over</dt><dd>{Math.floor(quota.transcriptSecondsLeft / 60)} min {quota.transcriptSecondsLeft % 60} s</dd>
            </dl> : <p role="status">{quotaError ? 'Je tegoed kon niet worden opgehaald.' : 'Tegoed ophalen…'}</p>}
          </>}
          <p className="workspace-subtle">{recentDone} {recentDone===1?'voltooid project':'voltooide projecten'} in je recente geschiedenis.</p>
          {!p.admin && <a className="workspace-link" href="/prijzen/">Bekijk het Start-pakket</a>}
        </section>
        <section className="workspace-card workspace-links"><h2><UserRound size={19}/> Snel naar</h2>
          <button className="workspace-link" onClick={()=>start('single')}>Stemmen en stemprofielen</button>
          <button className="workspace-link" onClick={()=>p.setView('profile')}>Profiel bewerken</button>
          <button className="workspace-link" onClick={()=>p.setView('help')}><CircleHelp size={17}/> Hulp</button>
          {p.onManageRequests && <button className="workspace-link" onClick={p.onManageRequests}><ShieldCheck size={17}/> Aanvragen beheren</button>}
        </section>
      </aside>
    </div>
  </main>;
}
