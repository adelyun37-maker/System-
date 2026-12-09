import { BiometricCredential } from '../types/hrms';

function toBase64Url(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(base64url: string): Uint8Array {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((base64url.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  return buf;
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.credentials)
  );
}

export async function checkPlatformBiometricAvailable(): Promise<boolean> {
  if (!isWebAuthnSupported()) return false;
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function detectBiometricDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Workstation Browser';
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'Android Biometric Device';
  if (/iPhone|iPad/i.test(ua)) return 'Apple Touch ID / Face ID';
  if (/Mac OS X/i.test(ua)) return 'macOS Touch ID';
  if (/Windows/i.test(ua)) return 'Windows Hello Biometric';
  return 'Browser Passkey Sensor';
}

export async function enrollDeviceBiometricCredential(params: {
  userId: string;
  username: string;
  displayName: string;
  allowSimulatedFallback?: boolean;
}): Promise<
  | {
      ok: true;
      credentialId: string;
      mode: 'webauthn_platform' | 'simulated_preview';
      deviceLabel: string;
      bindingHash: string;
    }
  | {
      ok: false;
      needsFallbackConsent: boolean;
      messageAr: string;
      messageEn: string;
    }
> {
  const deviceLabel = detectBiometricDeviceLabel();
  const canWebAuthn = await checkPlatformBiometricAvailable();

  if (canWebAuthn && !params.allowSimulatedFallback) {
    try {
      const challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      const userIdBytes = new TextEncoder().encode(params.userId);

      const created = (await navigator.credentials.create({
        publicKey: {
          rp: {
            name: 'EF3 HRMS · قوات الطوارئ',
          },
          user: {
            id: toArrayBuffer(userIdBytes),
            name: params.username,
            displayName: params.displayName,
          },
          challenge: toArrayBuffer(challenge),
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 },
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
            residentKey: 'preferred',
          },
          timeout: 45000,
          attestation: 'none',
        },
      })) as PublicKeyCredential | null;

      if (created && created.rawId) {
        const credentialId = toBase64Url(created.rawId);
        const bindingHash = await sha256Hex(`${params.userId}:${credentialId}:webauthn`);
        return {
          ok: true,
          credentialId,
          mode: 'webauthn_platform',
          deviceLabel,
          bindingHash,
        };
      }
    } catch {
      return {
        ok: false,
        needsFallbackConsent: true,
        messageAr:
          'تعذر تشغيل مستشعر البصمة الأصلي في المتصفح (قد يكون مقيداً بسياسة الإطار المضمن أو لا يوجد مستشعر نشط). يمكنك تفعيل بصمة المعاينة المحلية للاختبار.',
        messageEn:
          'Native WebAuthn biometric prompt was blocked or unavailable in this browser context. You can enable the local preview biometric passkey for testing.',
      };
    }
  }

  if (!params.allowSimulatedFallback) {
    return {
      ok: false,
      needsFallbackConsent: true,
      messageAr:
        'مستشعر البصمة الأصلي (WebAuthn Platform) غير متاح في هذه البيئة. يمكنك تفعيل بصمة المعاينة المحلية للاختبار.',
      messageEn:
        'Platform biometric hardware (WebAuthn) is unavailable in this environment. You may enable the local preview biometric passkey.',
    };
  }

  const randomBytes = new Uint8Array(24);
  crypto.getRandomValues(randomBytes);
  const credentialId = `simbio_${toBase64Url(randomBytes)}`;
  const bindingHash = await sha256Hex(`${params.userId}:${credentialId}:simulated_preview`);

  return {
    ok: true,
    credentialId,
    mode: 'simulated_preview',
    deviceLabel: `${deviceLabel} (Preview)`,
    bindingHash,
  };
}

export async function verifyDeviceBiometricCredential(params: {
  credentials: BiometricCredential[];
  preferredRecordId?: string;
}): Promise<
  | {
      ok: true;
      matchedCredential: BiometricCredential;
    }
  | {
      ok: false;
      messageAr: string;
      messageEn: string;
    }
> {
  const activeCreds = params.credentials.filter((c) => c.isActive);
  if (activeCreds.length === 0) {
    return {
      ok: false,
      messageAr: 'لا توجد بصمة مفعلة مسجلة على هذا الجهاز.',
      messageEn: 'No active biometric passkey is enrolled on this device.',
    };
  }

  const targetList = params.preferredRecordId
    ? activeCreds.filter((c) => c.id === params.preferredRecordId)
    : activeCreds;

  if (targetList.length === 0) {
    return {
      ok: false,
      messageAr: 'معرف البصمة المحدد غير نشط أو غير موجود.',
      messageEn: 'Selected biometric credential is inactive or missing.',
    };
  }

  const webAuthnCreds = targetList.filter((c) => c.mode === 'webauthn_platform');
  if (webAuthnCreds.length > 0 && isWebAuthnSupported()) {
    try {
      const challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      const expectedChallengeB64 = toBase64Url(challenge);

      const assertion = (await navigator.credentials.get({
        publicKey: {
          challenge: toArrayBuffer(challenge),
          allowCredentials: webAuthnCreds.map((c) => ({
            type: 'public-key' as const,
            id: toArrayBuffer(fromBase64Url(c.credentialId)),
            transports: ['internal' as AuthenticatorTransport],
          })),
          userVerification: 'required',
          timeout: 45000,
        },
      })) as PublicKeyCredential | null;

      if (assertion) {
        const assertedResp = assertion.response as AuthenticatorAssertionResponse;
        const clientDataText = new TextDecoder().decode(assertedResp.clientDataJSON);
        const clientData = JSON.parse(clientDataText) as { type?: string; challenge?: string };
        const assertedId = toBase64Url(assertion.rawId);
        const matched = webAuthnCreds.find((c) => c.credentialId === assertedId);

        if (
          matched &&
          clientData.type === 'webauthn.get' &&
          clientData.challenge === expectedChallengeB64
        ) {
          const expectedHash = await sha256Hex(`${matched.userId}:${matched.credentialId}:webauthn`);
          if (expectedHash === matched.bindingHash) {
            return { ok: true, matchedCredential: matched };
          }
        }
      }
    } catch {
      // If user also has a simulated preview credential explicitly selected, fall through only when selected
      if (targetList.every((c) => c.mode === 'webauthn_platform')) {
        return {
          ok: false,
          messageAr: 'تم إلغاء التحقق بالبصمة أو فشل مستشعر الجهاز.',
          messageEn: 'Biometric verification was cancelled or failed on device sensor.',
        };
      }
    }
  }

  const simCred = targetList.find((c) => c.mode === 'simulated_preview');
  if (simCred) {
    await new Promise((r) => setTimeout(r, 650));
    const expectedHash = await sha256Hex(`${simCred.userId}:${simCred.credentialId}:simulated_preview`);
    if (expectedHash === simCred.bindingHash) {
      return { ok: true, matchedCredential: simCred };
    }
  }

  return {
    ok: false,
    messageAr: 'تعذر التحقق من تطابق البصمة المسجلة.',
    messageEn: 'Could not verify enrolled biometric credential.',
  };
}
