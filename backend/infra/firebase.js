import { initializeApp,cert,getApps,applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
let db=null,app=null,initialized=false;
export function getDb(){if(db)return db;if(initialized)return null;initialized=true;try{if(process.env.FIREBASE_SERVICE_ACCOUNT_JSON){const credentials=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);if(credentials.private_key)credentials.private_key=credentials.private_key.replace(/\\n/g,'\n');app=getApps()[0]||initializeApp({credential:cert(credentials)});}else if(process.env.GOOGLE_APPLICATION_CREDENTIALS){app=getApps()[0]||initializeApp({credential:applicationDefault()});}else return null;db=getFirestore(app);return db;}catch(error){console.error('Firebase Admin initialization failed:',error.message);return null;}}
export function getAdminAuth(){getDb();if(!app&&getApps().length)app=getApps()[0];return app?getAuth(app):null;}
export function getFirebaseStatus(){return {configured:Boolean(getDb()),authConfigured:Boolean(app)};}
