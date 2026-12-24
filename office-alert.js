// ═══════════════════════════════════════════════════════════
//  관리부 앱 알림 (2026.12.12) — office-alert.js
//  홈페이지 신청서(상담 · 수리논술 상담 · 공개특강 · 설명회 신청 · 설명회 후속 상담 · 후기)를 보낼 때
//  신청 내용을 officeAlerts 에 남김 → 서버 함수 notifyOfficeOnAlert 가 텔레그램 컨설트봇 · 관리부(원장 포함) 앱으로 보냄
// ═══════════════════════════════════════════════════════════
import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getFirestore, collection, addDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyD_eYNKzfa-aT41E3Dqt_HyJc6UeSR5ErA',
  authDomain: 'songmath.firebaseapp.com',
  projectId: 'songmath',
  storageBucket: 'songmath.firebasestorage.app',
  messagingSenderId: '936295436575',
  appId: '1:936295436575:web:d1e201508719850cfbe02a'
};
const NAME = 'officeAlert';
const app = getApps().find((a) => a.name === NAME) || initializeApp(firebaseConfig, NAME);
const db = getFirestore(app, (() => { try { return localStorage.getItem('fmDemo') === '1' ? 'demo' : '(default)'; } catch (e) { return '(default)'; } })());

// kind: consult · nonsul · openclass · seminar · seminarFollowup · seminarReview
export async function sendOfficeAlert(kind, text) {
  await addDoc(collection(db, 'officeAlerts'), { kind, text: String(text || '').slice(0, 3000), createdAt: serverTimestamp() });
}
