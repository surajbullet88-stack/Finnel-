import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  browserLocalPersistence,
  indexedDBLocalPersistence
} from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env["VITE_FIREBASE_API_KEY"] || "",
  authDomain: import.meta.env["VITE_FIREBASE_AUTH_DOMAIN"] || "",
  projectId: import.meta.env["VITE_FIREBASE_PROJECT_ID"] || "",
  storageBucket: import.meta.env["VITE_FIREBASE_STORAGE_BUCKET"] || "",
  messagingSenderId: import.meta.env["VITE_FIREBASE_MESSAGING_SENDER_ID"] || "",
  appId: import.meta.env["VITE_FIREBASE_APP_ID"] || "",
  measurementId: import.meta.env["VITE_FIREBASE_MEASUREMENT_ID"] || "",
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const firebasePersistenceReady: Promise<void> =
  typeof window !== "undefined"
    ? setPersistence(auth, browserLocalPersistence)
        .catch(() => setPersistence(auth, indexedDBLocalPersistence))
        .catch(() => undefined)
    : Promise.resolve();

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });
