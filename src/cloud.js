// Login and storage. Bundled into ../cloud.js with "npm run build", so the page loads nothing from other sites.
import { initializeApp } from 'firebase/app';
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator, collection, doc, onSnapshot, setDoc, deleteDoc, terminate, clearIndexedDbPersistence } from 'firebase/firestore';

const { firebase, runners, emulator } = window.CONFIG;
const app = initializeApp(firebase);
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
const db = initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
if (emulator) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(db, '127.0.0.1', 8080); }

window.cloud = {
  // Calls back with 'a' or 'b' for the two runners, '' for any other account, null when signed out.
  onUser: f => onAuthStateChanged(auth, u => f(u ? runners[u.uid] || '' : null)),
  signIn: (email, password) => signInWithEmailAndPassword(auth, email, password),
  reset: email => sendPasswordResetEmail(auth, email),
  // Also removes the copy of the data kept on this device
  async signOut() { await signOut(auth); try { await terminate(db); await clearIndexedDbPersistence(db); } catch {} },
  watch(path, f, fail) {
    let first = true, cached;
    return onSnapshot(collection(db, path), { includeMetadataChanges: true }, q => {
      const c = q.metadata.fromCache; if (!first && (c || c === cached) && !q.docChanges().length) return;
      first = false; cached = c; f(Object.fromEntries(q.docs.map(d => [d.id, d.data()])), !c);
    }, fail);
  },
  // Resolves to 'sent', or to 'queued' without a connection: Firestore keeps the change on the device and sends it later.
  save(path, v) {
    const p = v ? setDoc(doc(db, path), v) : deleteDoc(doc(db, path)); p.catch(() => {});
    return Promise.race([p.then(() => 'sent'), new Promise(r => setTimeout(r, 6000, 'queued'))]);
  }
};
