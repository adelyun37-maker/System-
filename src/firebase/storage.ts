import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
} from 'firebase/storage';
import { firebaseStorage } from './client';
import { sanitizeFirestoreId } from './hrmsSync';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateProfilePhotoFile(file: File): {
  ok: boolean;
  errorAr?: string;
  errorEn?: string;
} {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return {
      ok: false,
      errorAr: 'صيغة الصورة غير مدعومة. يرجى اختيار صورة بصيغة JPG أو PNG أو WebP.',
      errorEn: 'Unsupported image format. Please choose JPG, PNG, or WebP.',
    };
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      errorAr: 'حجم الصورة يتجاوز الحد المسموح (5 ميجابايت).',
      errorEn: 'Image file size exceeds the 5 MB limit.',
    };
  }
  return { ok: true };
}

async function optimizeProfilePhotoBlob(
  file: File,
  maxDim = 512,
  quality = 0.86
): Promise<{ blob: Blob; contentType: string; ext: 'jpg' | 'png' | 'webp' }> {
  const fallbackExt: 'jpg' | 'png' | 'webp' =
    file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return { blob: file, contentType: file.type || 'image/jpeg', ext: fallbackExt };
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
        const width = Math.max(1, Math.round((img.width || maxDim) * scale));
        const height = Math.max(1, Math.round((img.height || maxDim) * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve({ blob: file, contentType: file.type || 'image/jpeg', ext: fallbackExt });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (outBlob) => {
            URL.revokeObjectURL(objectUrl);
            if (outBlob && outBlob.size > 0) {
              resolve({ blob: outBlob, contentType: 'image/jpeg', ext: 'jpg' });
            } else {
              resolve({ blob: file, contentType: file.type || 'image/jpeg', ext: fallbackExt });
            }
          },
          'image/jpeg',
          quality
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve({ blob: file, contentType: file.type || 'image/jpeg', ext: fallbackExt });
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ blob: file, contentType: file.type || 'image/jpeg', ext: fallbackExt });
    };
    img.src = objectUrl;
  });
}

export async function convertProfilePhotoToDataUrl(file: File): Promise<string> {
  const check = validateProfilePhotoFile(file);
  if (!check.ok) {
    throw new Error(check.errorEn || 'Invalid image file');
  }
  const { blob } = await optimizeProfilePhotoBlob(file, 360, 0.82);
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode profile image'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read image file'));
    reader.readAsDataURL(blob);
  });
}

export function mapFirebaseStorageError(error: unknown): { ar: string; en: string } {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes('storage/unauthorized') || msg.includes('storage/unauthenticated')) {
    return {
      ar: 'صلاحيات التخزين السحابي تمنع الرفع حالياً. تأكد من تفعيل صلاحيات المشرف وإعدادات الوصول.',
      en: 'Cloud storage permissions denied upload. Verify admin credentials and access policies.',
    };
  }
  if (msg.includes('storage/bucket-not-found') || msg.includes('storage/project-not-found')) {
    return {
      ar: 'خدمة التخزين السحابي غير مهيأة بعد في النظام.',
      en: 'Cloud storage container is not initialized yet.',
    };
  }
  if (msg.includes('storage/quota-exceeded')) {
    return {
      ar: 'تم تجاوز حصة التخزين المتاحة في التخزين السحابي.',
      en: 'Cloud storage quota exceeded.',
    };
  }
  if (msg.includes('storage/retry-limit-exceeded') || msg.includes('network')) {
    return {
      ar: 'تعذر إتمام الرفع بسبب انقطاع الشبكة. يرجى المحاولة مجدداً.',
      en: 'Upload interrupted due to network error. Please try again.',
    };
  }
  return {
    ar: `خطأ في التخزين السحابي: ${msg}`,
    en: `Cloud storage error: ${msg}`,
  };
}

export async function uploadEmployeeProfilePhoto(params: {
  employeeId: string;
  file: File;
  previousStoragePath?: string;
  onProgress?: (percent: number) => void;
}): Promise<{ photoUrl: string; storagePath: string }> {
  const check = validateProfilePhotoFile(params.file);
  if (!check.ok) {
    throw new Error(check.errorEn || 'Invalid image file');
  }

  const cleanEmpId = sanitizeFirestoreId(params.employeeId);
  const { blob, contentType, ext } = await optimizeProfilePhotoBlob(params.file);
  const storagePath = `employees/${cleanEmpId}/profile_${Date.now()}.${ext}`;
  const storageRef = ref(firebaseStorage, storagePath);

  const task = uploadBytesResumable(storageRef, blob, {
    contentType,
    cacheControl: 'public, max-age=3600',
    customMetadata: {
      employeeId: cleanEmpId,
    },
  });

  await new Promise<void>((resolve, reject) => {
    task.on(
      'state_changed',
      (snap) => {
        if (snap.totalBytes > 0 && params.onProgress) {
          const pct = Math.round((snap.bytesTransferred / snap.totalBytes) * 100);
          params.onProgress(pct);
        }
      },
      (err) => reject(err),
      () => resolve()
    );
  });

  const photoUrl = await getDownloadURL(task.snapshot.ref);

  if (params.previousStoragePath && params.previousStoragePath !== storagePath) {
    void deleteEmployeeProfilePhoto(params.previousStoragePath);
  }

  return { photoUrl, storagePath };
}

export async function deleteEmployeeProfilePhoto(storagePath?: string): Promise<void> {
  if (!storagePath || !storagePath.trim()) return;
  try {
    await deleteObject(ref(firebaseStorage, storagePath.trim()));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes('storage/object-not-found')) {
      console.warn('Non-fatal Storage cleanup warning:', msg);
    }
  }
}

export async function uploadAttendanceSelfie(params: {
  uid: string;
  attendanceId: string;
  dataUrl: string;
}): Promise<{ imageUrl: string; storagePath: string } | null> {
  try {
    const response = await fetch(params.dataUrl);
    const blob = await response.blob();
    if (!blob || blob.size <= 0 || blob.size > MAX_UPLOAD_BYTES) return null;

    const cleanUid = sanitizeFirestoreId(params.uid);
    const cleanAttId = sanitizeFirestoreId(params.attendanceId);
    const storagePath = `attendance_selfies/${cleanUid}/selfie_${cleanAttId}.jpg`;
    const storageRef = ref(firebaseStorage, storagePath);

    const task = uploadBytesResumable(storageRef, blob, {
      contentType: 'image/jpeg',
      cacheControl: 'private, max-age=86400',
      customMetadata: {
        attendanceId: cleanAttId,
        uid: cleanUid,
      },
    });

    await new Promise<void>((resolve, reject) => {
      task.on('state_changed', undefined, reject, () => resolve());
    });

    const imageUrl = await getDownloadURL(task.snapshot.ref);
    return { imageUrl, storagePath };
  } catch {
    return null;
  }
}
