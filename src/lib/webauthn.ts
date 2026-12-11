// Browser WebAuthn (Passkey) utilities + cryptographic assertion verification

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.credentials?.create) &&
    Boolean(navigator.credentials?.get)
  );
}

export function getDefaultDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Browser Passkey';
  const ua = navigator.userAgent || '';
  if (/iphone/i.test(ua)) return 'iPhone Face ID / Touch ID';
  if (/ipad/i.test(ua)) return 'iPad Biometric Passkey';
  if (/android/i.test(ua)) return 'Android Biometric Passkey';
  if (/macintosh|mac os/i.test(ua)) return 'Mac Touch ID Passkey';
  if (/windows/i.test(ua)) return 'Windows Hello Passkey';
  return 'Device Passkey';
}

export function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBuffer(base64url: string): ArrayBuffer {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function derEcdsaToP1363(derBytes: Uint8Array, partLength = 32): Uint8Array {
  // Expected ASN.1 DER sequence: 0x30 <len> 0x02 <rLen> <r...> 0x02 <sLen> <s...>
  if (derBytes[0] !== 0x30) {
    return derBytes;
  }
  let offset = 2;
  if (derBytes[1] & 0x80) {
    offset = 2 + (derBytes[1] & 0x7f);
  }
  if (derBytes[offset] !== 0x02) return derBytes;
  const rLen = derBytes[offset + 1];
  const rStart = offset + 2;
  const rBytes = derBytes.slice(rStart, rStart + rLen);

  const sOffset = rStart + rLen;
  if (derBytes[sOffset] !== 0x02) return derBytes;
  const sLen = derBytes[sOffset + 1];
  const sStart = sOffset + 2;
  const sBytes = derBytes.slice(sStart, sStart + sLen);

  const out = new Uint8Array(partLength * 2);
  const rTrimmed = rBytes.length > partLength ? rBytes.slice(rBytes.length - partLength) : rBytes;
  const sTrimmed = sBytes.length > partLength ? sBytes.slice(sBytes.length - partLength) : sBytes;
  out.set(rTrimmed, partLength - rTrimmed.length);
  out.set(sTrimmed, partLength * 2 - sTrimmed.length);
  return out;
}

export function normalizeWebAuthnError(err: unknown): Error {
  const message = err instanceof Error ? err.message : String(err || '');
  const name = err instanceof Error ? err.name : '';

  if (
    /publickey-credentials-(get|create)/i.test(message) ||
    /permissions policy/i.test(message) ||
    (name === 'NotAllowedError' && /iframe|document|origin/i.test(message))
  ) {
    return new Error(
      'Passkeys cannot run inside an embedded preview frame. Open MomiCore directly in a browser tab or installed PWA app, or sign in with your PIN.'
    );
  }
  if (name === 'NotAllowedError') {
    return new Error('Passkey prompt was cancelled or timed out.');
  }
  if (name === 'InvalidStateError') {
    return new Error('A passkey for this device is already registered.');
  }
  if (err instanceof Error) return err;
  return new Error(message || 'Passkey operation failed.');
}

export async function createDevicePasskeyCredential(params: {
  userId: string;
  username: string;
  displayName: string;
}): Promise<{
  credentialId: string;
  publicKeySpki: string;
  transports: string[];
}> {
  if (!isWebAuthnSupported()) {
    throw new Error('This browser or device does not support WebAuthn passkeys.');
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userIdBytes = new TextEncoder().encode(params.userId.slice(0, 64));

  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'MomiCore',
          id: window.location.hostname,
        },
        user: {
          id: userIdBytes,
          name: params.username || 'momicore_user',
          displayName: params.displayName || params.username || 'MomiCore Creator',
        },
        pubKeyCredParams: [
          { alg: -7, type: 'public-key' }, // ES256 (ECDSA P-256)
          { alg: -257, type: 'public-key' }, // RS256
        ],
        authenticatorSelection: {
          residentKey: 'preferred',
          requireResidentKey: false,
          userVerification: 'required',
        },
        timeout: 60_000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      throw new Error('Passkey creation did not return a credential.');
    }

    const response = credential.response as AuthenticatorAttestationResponse;
    const spkiBuffer = typeof response.getPublicKey === 'function' ? response.getPublicKey() : null;
    if (!spkiBuffer) {
      throw new Error('Your browser did not expose the passkey public key. Try Chrome, Safari, or Edge.');
    }
    const alg = typeof response.getPublicKeyAlgorithm === 'function' ? response.getPublicKeyAlgorithm() : -7;
    const transports = typeof response.getTransports === 'function' ? response.getTransports() : [];

    return {
      credentialId: credential.id,
      publicKeySpki: `alg:${alg}:${bufferToBase64Url(spkiBuffer)}`,
      transports,
    };
  } catch (err) {
    throw normalizeWebAuthnError(err);
  }
}

export async function requestPasskeyAssertion(params: {
  challengeBase64Url: string;
  allowCredentialIds?: string[];
}): Promise<{
  credentialId: string;
  authenticatorData: ArrayBuffer;
  clientDataJSON: ArrayBuffer;
  signature: ArrayBuffer;
}> {
  if (!isWebAuthnSupported()) {
    throw new Error('This browser or device does not support WebAuthn passkeys.');
  }

  const allowCredentials: PublicKeyCredentialDescriptor[] | undefined =
    params.allowCredentialIds && params.allowCredentialIds.length > 0
      ? params.allowCredentialIds.map(id => ({
          id: base64UrlToBuffer(id),
          type: 'public-key',
        }))
      : undefined;

  try {
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: base64UrlToBuffer(params.challengeBase64Url),
        rpId: window.location.hostname,
        allowCredentials,
        userVerification: 'required',
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      throw new Error('No passkey was selected.');
    }

    const response = assertion.response as AuthenticatorAssertionResponse;
    return {
      credentialId: assertion.id,
      authenticatorData: response.authenticatorData,
      clientDataJSON: response.clientDataJSON,
      signature: response.signature,
    };
  } catch (err) {
    throw normalizeWebAuthnError(err);
  }
}

export async function verifyWebAuthnAssertionSignature(params: {
  expectedChallenge: string;
  storedPublicKeySpki: string;
  authenticatorData: ArrayBuffer;
  clientDataJSON: ArrayBuffer;
  signature: ArrayBuffer;
}): Promise<boolean> {
  try {
    const clientDataText = new TextDecoder().decode(params.clientDataJSON);
    const clientData = JSON.parse(clientDataText) as { type?: string; challenge?: string; origin?: string };
    if (clientData.type !== 'webauthn.get') return false;
    if (clientData.challenge !== params.expectedChallenge) return false;
    if (clientData.origin !== window.location.origin) return false;

    const match = /^alg:(-?\d+):(.+)$/.exec(params.storedPublicKeySpki);
    const alg = match ? Number(match[1]) : -7;
    const spkiB64 = match ? match[2] : params.storedPublicKeySpki;
    const spkiBuffer = base64UrlToBuffer(spkiB64);

    const clientDataHash = await crypto.subtle.digest('SHA-256', params.clientDataJSON);
    const authBytes = new Uint8Array(params.authenticatorData);
    const hashBytes = new Uint8Array(clientDataHash);
    const signedPayload = new Uint8Array(authBytes.length + hashBytes.length);
    signedPayload.set(authBytes, 0);
    signedPayload.set(hashBytes, authBytes.length);

    const signedBuffer = signedPayload.buffer.slice(
      signedPayload.byteOffset,
      signedPayload.byteOffset + signedPayload.byteLength
    ) as ArrayBuffer;

    if (alg === -257) {
      const rsaKey = await crypto.subtle.importKey(
        'spki',
        spkiBuffer,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
      return await crypto.subtle.verify(
        'RSASSA-PKCS1-v1_5',
        rsaKey,
        params.signature,
        signedBuffer
      );
    }

    // Default ES256 (ECDSA P-256 + SHA-256)
    const ecKey = await crypto.subtle.importKey(
      'spki',
      spkiBuffer,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    const p1363Sig = derEcdsaToP1363(new Uint8Array(params.signature), 32);
    const sigBuffer = p1363Sig.buffer.slice(
      p1363Sig.byteOffset,
      p1363Sig.byteOffset + p1363Sig.byteLength
    ) as ArrayBuffer;
    return await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      ecKey,
      sigBuffer,
      signedBuffer
    );
  } catch {
    return false;
  }
}
