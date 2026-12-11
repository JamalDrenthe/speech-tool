import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
export const auth = apiKey ? getAuth(initializeApp({
  apiKey,
  appId: '1:220922937061:web:788345b8f903ef769c1e0c',
  projectId: 'speech-os',
  authDomain: 'speech-os.firebaseapp.com',
})) : null;
