import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyD4ozSU1n4xW3S0zkqFmoQpmWDMaP6rxB8',
  authDomain: 'baonwise-6f541.firebaseapp.com',
  projectId: 'baonwise-6f541',
  storageBucket: 'baonwise-6f541.firebasestorage.app',
  messagingSenderId: '531750627122',
  appId: '1:531750627122:web:ccf42b2e9111ec58f8992b',
  measurementId: 'G-WEXQ0F3Q60'
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(app);
