// Public identifiers of the Firebase project. These are not secrets: access is decided by firestore.rules.
// Analytics is left out on purpose, so no usage data is collected.
export const firebaseConfig = {
  apiKey: 'AIzaSyA4As1KHetj1WOlScmOmLpfRurVIvIdT7g',
  authDomain: 'daily-practice-9d8eb.firebaseapp.com',
  projectId: 'daily-practice-9d8eb',
  storageBucket: 'daily-practice-9d8eb.firebasestorage.app',
  messagingSenderId: '166833736338',
  appId: '1:166833736338:web:6e6c16e03064b7a005f44b'
};

// Address of the therapist's own mail script (Google Apps Script). Empty: no mail is sent.
// It only accepts a signed-in patient's own, just-saved entry, and mails it to the therapist.
export const notifyUrl = '';
