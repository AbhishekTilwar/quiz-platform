import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { initializeFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyC2sypgu95PkV9m8iPxmFPgbxAtntJILtg",
  authDomain: "quiz-akash.firebaseapp.com",
  projectId: "quiz-akash",
  storageBucket: "quiz-akash.firebasestorage.app",
  messagingSenderId: "642635414233",
  appId: "1:642635414233:web:28b06ddf7eba7c41831cc8",
  measurementId: "G-D9BYTDXG18",
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = initializeFirestore(app, {
  experimentalForceLongPolling: true,
});
