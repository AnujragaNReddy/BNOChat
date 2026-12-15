import firebase from 'firebase/app';
import 'firebase/firestore';
import 'firebase/auth';

firebase.initializeApp({
  apiKey: "AIzaSyDz1QZ7HN1tCmBcC-IYNibMGx1EMwqo7nc",
  authDomain: "bnochat.firebaseapp.com",
  projectId: "bnochat",
  storageBucket: "bnochat.appspot.com",
  messagingSenderId: "510207850870",
  appId: "1:510207850870:web:5c6bf659061a0662bca257",
  measurementId: "G-HE56TNCNWE"
});

export const auth = firebase.auth();
export const firestore = firebase.firestore();
export default firebase;
