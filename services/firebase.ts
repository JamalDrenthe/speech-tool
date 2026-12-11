import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
export const auth = apiKey ? getAuth(initializeApp({
  apiKey,
  projectId: 'speechos-dev',
  authDomain: 'speechos-dev.firebaseapp.com',
})) : null;
