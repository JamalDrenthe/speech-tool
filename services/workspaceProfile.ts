import { doc, getDocFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';

export const profilePurposes = ['Voice-over', 'Dialoog', 'Transcriptie', 'Een combinatie', 'Ik oriënteer me'] as const;
export type WorkspaceProfile = {
  name: string;
  company: string;
  purpose: typeof profilePurposes[number];
  language: 'auto' | 'nl' | 'en';
};
export async function saveProfile(uid: string, input: WorkspaceProfile): Promise<void> {
  if (!db) throw new Error('Profielopslag is niet beschikbaar.');
  const profile = { ...input, name: input.name.trim(), company: input.company.trim() };
  if (!profile.name || profile.name.length > 100 || profile.company.length > 120 ||
      !profilePurposes.includes(profile.purpose) || !['auto', 'nl', 'en'].includes(profile.language)) throw new Error('Controleer je profielgegevens.');
  await setDoc(doc(db, 'speechProfiles', uid), { ...profile, updatedAt: serverTimestamp() });
}
export async function readProfile(uid: string): Promise<WorkspaceProfile | null> {
  if (!db) throw new Error('Profielopslag is niet beschikbaar.');
  const snap = await getDocFromServer(doc(db, 'speechProfiles', uid));
  return snap.exists() ? snap.data() as WorkspaceProfile : null;
}
