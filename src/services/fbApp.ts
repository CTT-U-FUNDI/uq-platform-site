// ============================================================
// UQ Platform — Firebase Auth seul (OTP téléphone)
// Aucune dépendance Firestore : les données vivent côté backend
// (SQLite + R2). Ce module n'existe que pour phoneAuth.
// ============================================================
import { initializeApp, getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';

const firebaseConfig = {
  apiKey: 'AIzaSyB-CLMP1vAcSw627mJi2RCecc5PKC315Q8',
  authDomain: 'uqz-platform.firebaseapp.com',
  projectId: 'uqz-platform',
  storageBucket: 'uqz-platform.firebasestorage.app',
  messagingSenderId: '869395428711',
  appId: '1:869395428711:web:ee7a4ec32e5aaa7764ebc2',
};

export const fbApp = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

/** Auth Firebase — sert uniquement à l'OTP SMS (phoneAuth.ts). */
export const fbAuth = getAuth(fbApp);
