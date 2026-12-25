import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithCredential, signInWithPopup, onAuthStateChanged, signOut, setPersistence, browserLocalPersistence } from 'firebase/auth';
import { getFirestore, collection, doc, getDoc, getDocs, setDoc, onSnapshot } from 'firebase/firestore';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';

const firebaseConfig = {
  apiKey: "AIzaSyB7OacJlT5KIpZTuby2PHJRJBRP-6aRQVnNM",
  authDomain: "unyil-kasir.firebaseapp.com",
  projectId: "unyil-kasir",
  storageBucket: "unyil-kasir.firebasestorage.app",
  messagingSenderId: "340669933632",
  appId: "1:340669933632:web:6c83ee87db4cedbdacd7a5"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
if (!Capacitor.isNativePlatform()) setPersistence(auth, browserLocalPersistence).catch(console.error);

window.unyilFirebase = {
  auth, db, collection, doc, getDoc, getDocs, setDoc, onSnapshot, onAuthStateChanged,
  async signInGoogle() {
    if (Capacitor.isNativePlatform()) {
      const result = await FirebaseAuthentication.signInWithGoogle({ useCredentialManager: false });
      const idToken = result?.credential?.idToken;
      if (!idToken) throw new Error('Token Google tidak ditemukan. Periksa SHA-1 dan google-services.json Firebase.');
      const credential = GoogleAuthProvider.credential(idToken);
      return (await signInWithCredential(auth, credential)).user;
    }
    return (await signInWithPopup(auth, new GoogleAuthProvider())).user;
  },
  async signOut() {
    try { if (Capacitor.isNativePlatform()) await FirebaseAuthentication.signOut(); } catch (error) { console.warn(error); }
    await signOut(auth);
  }
};
window.dispatchEvent(new Event('unyilFirebaseReady'));
