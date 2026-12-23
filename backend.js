import { firebaseConfig, notifyUrl } from './config.js?v=3';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-app.js';
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signInWithPopup, GoogleAuthProvider, signOut as fbSignOut
} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-auth.js';
import {
  getFirestore, doc, collection, getDoc, getDocs, setDoc, deleteDoc, writeBatch, query, where, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore-lite.js';

export const ready = !!firebaseConfig;
const app = ready ? initializeApp(firebaseConfig) : null;
const auth = ready ? getAuth(app) : null;
const db = ready ? getFirestore(app) : null;

// Firebase accounts need an address, so a username becomes one on a reserved domain that receives no mail.
const DOMAIN = '@daily-practice.example';
const address = username => username.trim().toLowerCase() + DOMAIN;
const person = u => u && {
  uid: u.uid,
  google: u.providerData.some(p => p.providerId === 'google.com'),
  username: (u.email || '').replace(DOMAIN, '')
};

export const onUser = cb => onAuthStateChanged(auth, u => cb(person(u)));
export const signUp = (name, pass) => createUserWithEmailAndPassword(auth, address(name), pass).then(r => person(r.user));
export const signIn = (name, pass) => signInWithEmailAndPassword(auth, address(name), pass).then(r => person(r.user));
export const signInGoogle = () => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, provider);
};
export const signOut = () => fbSignOut(auth);

/* ---- patient ---- */
// A record uses one tool: 'exposure' (also when none is named, as in the first records) or 'thoughts'.
// Each tool keeps its entries in a collection of its own.
const toolOf = data => data?.tool === 'thoughts' ? 'thoughts' : 'exposure';
const entriesOf = (pid, tool) => collection(db, 'patients', pid, tool === 'thoughts' ? 'thoughts' : 'entries');

async function myInvite(uid) {
  const user = await getDoc(doc(db, 'users', uid));
  if (!user.exists()) return null;
  try { return (await getDoc(doc(db, 'invites', user.data().code))).data() ?? null; }
  catch (e) { if (e.code === 'permission-denied') return null; throw e; }
}
// The record this account is linked to, or null when it has none (or the therapist cancelled the link).
export const myRecord = async uid => (await myInvite(uid))?.pid ?? null;
export const myTool = async uid => toolOf(await myInvite(uid));
export async function claim(code, user) {
  const invite = await getDoc(doc(db, 'invites', code));
  if (!invite.exists()) throw Object.assign(new Error('invite'), { code: 'permission-denied' });
  if (invite.data().claimedBy === user.uid) return invite.data().pid;
  const batch = writeBatch(db);
  batch.update(doc(db, 'invites', code), { claimedBy: user.uid });
  batch.set(doc(db, 'users', user.uid), { code, username: user.username });
  await batch.commit();
  return invite.data().pid;
}
export async function saveEntry(pid, id, entry, tool) {
  const ref = doc(entriesOf(pid, tool), id);
  try { await setDoc(ref, { ...entry, createdAt: serverTimestamp() }); }
  catch (e) {
    // Entries cannot be overwritten, so a retry after a lost reply is refused; the entry is then already there.
    if (e.code === 'permission-denied' && (await getDoc(ref)).exists()) return;
    throw e;
  }
}
// Tells the therapist's mail script that an entry was saved. The script reads the entry itself, with this
// account's own access, so it mails only what is really stored. A failure here never disturbs the save.
export async function notify(pid, id, tool) {
  if (!notifyUrl) return;
  try {
    const token = await auth.currentUser.getIdToken();
    await fetch(notifyUrl, { method: 'POST', mode: 'no-cors', keepalive: true, body: JSON.stringify({ token, pid, id, tool }) });
  } catch (e) { /* the entry is saved either way */ }
}
export async function listEntries(pid, tool) {
  const snap = await getDocs(entriesOf(pid, tool));
  return snap.docs.map(d => ({ ...d.data(), id: d.id, at: d.data().createdAt?.toMillis?.() ?? 0 }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at);
}

/* ---- therapist ---- */
const newCode = () => {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';   // 32 characters, so each byte maps evenly
  return [...crypto.getRandomValues(new Uint8Array(20))].map(b => abc[b % 32]).join('');
};
export async function listPatients() {
  const [patients, invites, users] = await Promise.all(['patients', 'invites', 'users'].map(c => getDocs(collection(db, c))));
  const names = Object.fromEntries(users.docs.map(d => [d.id, d.data().username]));
  const byPatient = Object.fromEntries(invites.docs.map(d => [d.data().pid, { code: d.id, claimedBy: d.data().claimedBy }]));
  return Promise.all(patients.docs.map(async d => {
    const invite = byPatient[d.id] || null, tool = toolOf(d.data());
    return { pid: d.id, label: d.data().label, tool, invite, username: invite?.claimedBy ? names[invite.claimedBy] : null, entries: await listEntries(d.id, tool) };
  }));
}
export async function addPatient(label, tool) {
  const ref = doc(collection(db, 'patients')), code = newCode(), batch = writeBatch(db);
  batch.set(ref, { label, tool });
  batch.set(doc(db, 'invites', code), { pid: ref.id, claimedBy: null, tool });
  await batch.commit();
}
async function dropInvites(pid, batch) {
  const old = await getDocs(query(collection(db, 'invites'), where('pid', '==', pid)));
  old.docs.forEach(d => {
    batch.delete(d.ref);
    if (d.data().claimedBy) batch.delete(doc(db, 'users', d.data().claimedBy));
  });
}
export async function renewInvite(pid, tool) {
  const batch = writeBatch(db);
  await dropInvites(pid, batch);
  batch.set(doc(db, 'invites', newCode()), { pid, claimedBy: null, tool });
  await batch.commit();
}
export const deleteEntry = (pid, id, tool) => deleteDoc(doc(entriesOf(pid, tool), id));
export async function deletePatient(pid, tool) {
  const batch = writeBatch(db);
  await dropInvites(pid, batch);      // access ends first
  await batch.commit();
  const entries = await getDocs(entriesOf(pid, tool));
  for (const d of entries.docs) await deleteDoc(d.ref);
  await deleteDoc(doc(db, 'patients', pid));
}
