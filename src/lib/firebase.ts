import { initializeApp, getApps, getApp } from "firebase/app";
import { getStorage, ref, uploadBytes, getDownloadURL } from "firebase/storage";
import type { AttachmentDocKey, EmployeeAttachmentItem } from "@/types/hr";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "AIzaSyDPJLhedOZsecTgAGczAmZS7hdTwrgoXCg",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "hrpays.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "hrpays",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "hrpays.firebasestorage.app",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "723520247746",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:723520247746:web:7953203357cd51049fa85b",
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
const storage = getStorage(app);

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("ไม่สามารถอ่านไฟล์ได้"));
    reader.readAsDataURL(file);
  });
}

/**
 * อัปโหลดเอกสารพนักงานหรือรูปโปรไฟล์ขึ้น Firebase Storage
 * หาก Storage Rules ยังไม่เปิดสิทธิ์ จะ Fallback เป็น dataUrl อัตโนมัติเพื่อให้ใช้งานได้ทันที
 */
export async function uploadEmployeeAttachment(
  empCodeOrTempId: string,
  docKey: AttachmentDocKey,
  file: File
): Promise<EmployeeAttachmentItem> {
  const safeFolder = (empCodeOrTempId || "draft").replace(/[^a-zA-Z0-9_-]/g, "_");
  const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const storagePath = `employees/${safeFolder}/${docKey}/${safeName}`;

  try {
    const storageRef = ref(storage, storagePath);
    const snapshot = await uploadBytes(storageRef, file, {
      contentType: file.type || "application/octet-stream",
    });
    const url = await getDownloadURL(snapshot.ref);
    return {
      name: file.name,
      url,
      uploadedAt: new Date().toISOString(),
    };
  } catch (err) {
    console.warn("Firebase Storage upload fallback to DataURL:", err);
    const dataUrl = await fileToDataUrl(file);
    return {
      name: file.name,
      dataUrl,
      uploadedAt: new Date().toISOString(),
    };
  }
}

export { app, storage, firebaseConfig };