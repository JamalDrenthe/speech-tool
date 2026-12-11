import React from 'react';
import { profilePurposes, type WorkspaceProfile } from '../services/workspaceProfile';

export function profileFrom(form: FormData): WorkspaceProfile {
  return {
    name: String(form.get('fullName') ?? '').trim(),
    company: String(form.get('company') ?? '').trim(),
    purpose: String(form.get('purpose') ?? 'Ik oriënteer me') as WorkspaceProfile['purpose'],
    language: String(form.get('language') ?? 'auto') as WorkspaceProfile['language'],
  };
}

export default function ProfileFields({ profile }: { profile?: Partial<WorkspaceProfile> }) {
  return <>
    <label>Volledige naam <input name="fullName" autoComplete="name" required maxLength={100} defaultValue={profile?.name} /></label>
    <label>Bedrijf <span className="sp-optional">(optioneel)</span>
      <input name="company" autoComplete="organization" maxLength={120} defaultValue={profile?.company} />
    </label>
    <label>Wat wil je maken?<select name="purpose" defaultValue={profile?.purpose ?? 'Ik oriënteer me'}>
      {profilePurposes.map(value => <option key={value} value={value}>{value}</option>)}
    </select></label>
    <label>Standaard transcriptietaal<select name="language" defaultValue={profile?.language ?? 'auto'}>
      <option value="auto">Automatisch herkennen</option><option value="nl">Nederlands</option><option value="en">Engels</option>
    </select></label>
  </>;
}
