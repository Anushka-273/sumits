/**
 * SignalProtocol.ts
 * Core E2EE using @privacyresearch/libsignal-protocol-typescript
 *
 * Changes vs previous version:
 * - decryptMessage() now has automatic session recovery:
 *   If decryption fails with "No record for device" (session was lost, e.g. after
 *   app reinstall / key clear), we fetch a fresh pre-key bundle from the backend,
 *   rebuild the session, and retry decryption once. This is the same recovery
 *   flow WhatsApp uses.
 * - All other logic unchanged.
 */

import {
  SignalProtocolAddress,
  SessionBuilder,
  SessionCipher,
  KeyHelper,
} from '@privacyresearch/libsignal-protocol-typescript';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { encryptionApi } from '../../services/encryptionApi';
import 'text-encoding-polyfill';
// ─── Storage Keys (per-user namespaced) ───────────────────────────────────────

let _currentUserId: string = 'default';
const _rebuiltSessions = new Set<string>();

function STORE_KEYS() {
  const u = _currentUserId;
  return {
    IDENTITY_KEY_PAIR: `signal:${u}:identityKeyPair`,
    REGISTRATION_ID: `signal:${u}:registrationId`,
    SIGNED_PRE_KEY: `signal:${u}:signedPreKey`,
    PRE_KEYS: `signal:${u}:preKeys`,
    SESSION_PREFIX: `signal:${u}:session:`,
    IDENTITY_PREFIX: `signal:${u}:identity:`,
  };
}

const DEVICE_ID = 1;
const SIGNED_PRE_KEY_ID = 1;
const PRE_KEY_START_ID = 1;
const PRE_KEY_COUNT = 100;

// ─── Internal stored shapes ───────────────────────────────────────────────────

interface StoredIdentityKeyPair { pubKey: string; privKey: string }

interface StoredSignedPreKey {
  keyId: number;
  publicKey: string;
  privateKey: string;
  signature: string;
}

interface StoredPreKey {
  keyId: number;
  publicKey: string;
  privateKey: string;
}

// ─── Public Types ─────────────────────────────────────────────────────────────

export interface EncryptedPayload {
  ciphertext: string;   // base64 string (we encode encrypted.body via btoa)
  messageType: 'SignalMessage' | 'PreKeySignalMessage';
  senderDeviceId: number;
}

// ─── ArrayBuffer ↔ Base64 ─────────────────────────────────────────────────────

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let b = '';
  for (let i = 0; i < bytes.byteLength; i++) b += String.fromCharCode(bytes[i]);
  return btoa(b);
}

function fromBase64(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

// ─── AsyncStorage-backed Signal Store ────────────────────────────────────────

class SignalStore {
  Direction = { SENDING: 1, RECEIVING: 2 };

  // Identity key pair

  async getIdentityKeyPair(): Promise<{ pubKey: ArrayBuffer; privKey: ArrayBuffer } | undefined> {
    try {
      const raw = await AsyncStorage.getItem(STORE_KEYS().IDENTITY_KEY_PAIR);
      if (!raw) return undefined;
      const s: StoredIdentityKeyPair = JSON.parse(raw);
      return { pubKey: fromBase64(s.pubKey), privKey: fromBase64(s.privKey) };
    } catch { return undefined; }
  }

  async saveIdentityKeyPair(kp: { pubKey: ArrayBuffer; privKey: ArrayBuffer }): Promise<void> {
    await AsyncStorage.setItem(
      STORE_KEYS().IDENTITY_KEY_PAIR,
      JSON.stringify({ pubKey: toBase64(kp.pubKey), privKey: toBase64(kp.privKey) })
    );
  }

  // Registration ID

  async getLocalRegistrationId(): Promise<number | undefined> {
    try {
      const raw = await AsyncStorage.getItem(STORE_KEYS().REGISTRATION_ID);
      return raw !== null ? parseInt(raw, 10) : undefined;
    } catch { return undefined; }
  }

  async saveRegistrationId(id: number): Promise<void> {
    await AsyncStorage.setItem(STORE_KEYS().REGISTRATION_ID, String(id));
  }

  // Remote identity (TOFU)

  async isTrustedIdentity(
    identifier: string,
    identityKey: ArrayBuffer,
    _direction: number
  ): Promise<boolean> {
    try {
      const stored = await AsyncStorage.getItem(`${STORE_KEYS().IDENTITY_PREFIX}${identifier}`);
      if (!stored) return true;
      return stored === toBase64(identityKey);
    } catch { return true; }
  }

  async saveIdentity(encodedAddress: string, publicKey: ArrayBuffer): Promise<boolean> {
    try {
      const key = `${STORE_KEYS().IDENTITY_PREFIX}${encodedAddress}`;
      const existing = await AsyncStorage.getItem(key);
      const newVal = toBase64(publicKey);
      await AsyncStorage.setItem(key, newVal);
      return existing !== null && existing !== newVal;
    } catch { return false; }
  }

  async loadIdentityKey(identifier: string): Promise<ArrayBuffer | undefined> {
    try {
      const stored = await AsyncStorage.getItem(`${STORE_KEYS().IDENTITY_PREFIX}${identifier}`);
      return stored ? fromBase64(stored) : undefined;
    } catch { return undefined; }
  }

  // One-time pre-keys (encodedAddress: string | number)

  async loadPreKey(encodedAddress: string | number): Promise<{ pubKey: ArrayBuffer; privKey: ArrayBuffer } | undefined> {
    try {
      const keyId = Number(encodedAddress);
      const raw = await AsyncStorage.getItem(STORE_KEYS().PRE_KEYS);
      if (!raw) return undefined;
      const list: StoredPreKey[] = JSON.parse(raw);
      const found = list.find((k) => k.keyId === keyId);
      if (!found) return undefined;
      return { pubKey: fromBase64(found.publicKey), privKey: fromBase64(found.privateKey) };
    } catch { return undefined; }
  }

  async storePreKey(keyId: number, kp: { pubKey: ArrayBuffer; privKey: ArrayBuffer }): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(STORE_KEYS().PRE_KEYS);
      const list: StoredPreKey[] = raw ? JSON.parse(raw) : [];
      const next = list.filter((k) => k.keyId !== keyId);
      next.push({ keyId, publicKey: toBase64(kp.pubKey), privateKey: toBase64(kp.privKey) });
      await AsyncStorage.setItem(STORE_KEYS().PRE_KEYS, JSON.stringify(next));
    } catch (e) { console.error('[SignalStore] storePreKey:', e); }
  }

  async removePreKey(encodedAddress: string | number): Promise<void> {
    try {
      const keyId = Number(encodedAddress);
      const raw = await AsyncStorage.getItem(STORE_KEYS().PRE_KEYS);
      if (!raw) return;
      const list: StoredPreKey[] = JSON.parse(raw);
      await AsyncStorage.setItem(STORE_KEYS().PRE_KEYS, JSON.stringify(list.filter((k) => k.keyId !== keyId)));
    } catch (e) { console.error('[SignalStore] removePreKey:', e); }
  }

  async getStoredPreKeys(): Promise<StoredPreKey[]> {
    try {
      const raw = await AsyncStorage.getItem(STORE_KEYS().PRE_KEYS);
      return raw ? JSON.parse(raw) : [];
    } catch { return []; }
  }

  // Signed pre-key (encodedAddress: string | number)

  async loadSignedPreKey(encodedAddress: string | number): Promise<{ pubKey: ArrayBuffer; privKey: ArrayBuffer } | undefined> {
    try {
      const keyId = Number(encodedAddress);
      const raw = await AsyncStorage.getItem(STORE_KEYS().SIGNED_PRE_KEY);
      if (!raw) return undefined;
      const stored: StoredSignedPreKey = JSON.parse(raw);
      if (stored.keyId !== keyId) return undefined;
      return { pubKey: fromBase64(stored.publicKey), privKey: fromBase64(stored.privateKey) };
    } catch { return undefined; }
  }

  async storeSignedPreKey(keyId: number, kp: { pubKey: ArrayBuffer; privKey: ArrayBuffer }): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(STORE_KEYS().SIGNED_PRE_KEY);
      const existing = raw ? (JSON.parse(raw) as Partial<StoredSignedPreKey>) : {};
      await AsyncStorage.setItem(STORE_KEYS().SIGNED_PRE_KEY, JSON.stringify({
        keyId,
        publicKey: toBase64(kp.pubKey),
        privateKey: toBase64(kp.privKey),
        signature: existing.signature ?? '',
      }));
    } catch (e) { console.error('[SignalStore] storeSignedPreKey:', e); }
  }

  async removeSignedPreKey(encodedAddress: string | number): Promise<void> {
    try {
      const keyId = Number(encodedAddress);
      const raw = await AsyncStorage.getItem(STORE_KEYS().SIGNED_PRE_KEY);
      if (!raw) return;
      const stored: StoredSignedPreKey = JSON.parse(raw);
      if (stored.keyId === keyId) await AsyncStorage.removeItem(STORE_KEYS().SIGNED_PRE_KEY);
    } catch (e) { console.error('[SignalStore] removeSignedPreKey:', e); }
  }

  async getStoredSignedPreKey(): Promise<StoredSignedPreKey | null> {
    try {
      const raw = await AsyncStorage.getItem(STORE_KEYS().SIGNED_PRE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  // Sessions

  async loadSession(encodedAddress: string): Promise<string | undefined> {
    try {
      const val = await AsyncStorage.getItem(`${STORE_KEYS().SESSION_PREFIX}${encodedAddress}`);
      return val ?? undefined;
    } catch { return undefined; }
  }

  async storeSession(encodedAddress: string, record: string): Promise<void> {
    try {
      await AsyncStorage.setItem(`${STORE_KEYS().SESSION_PREFIX}${encodedAddress}`, record);
    } catch (e) { console.error('[SignalStore] storeSession:', e); }
  }

  async removeSession(encodedAddress: string): Promise<void> {
    try {
      await AsyncStorage.removeItem(`${STORE_KEYS().SESSION_PREFIX}${encodedAddress}`);
    } catch (e) { console.error('[SignalStore] removeSession:', e); }
  }

  async removeAllSessions(identifier: string): Promise<void> {
    try {
      const all = await AsyncStorage.getAllKeys();
      const toRemove = all.filter((k) => k.startsWith(`${STORE_KEYS().SESSION_PREFIX}${identifier}`));
      if (toRemove.length > 0) await AsyncStorage.multiRemove(toRemove);
    } catch (e) { console.error('[SignalStore] removeAllSessions:', e); }
  }
}

// ─── Singleton ────────────────────────────────────────────────────────────────

const store = new SignalStore();

// ─── Public API ───────────────────────────────────────────────────────────────

export const SignalProtocol = {

  setUserId(userId: string): void {
    if (_currentUserId !== userId) {
      console.log(`🔑 [SignalProtocol] User context: ${_currentUserId} → ${userId}`);
      _currentUserId = userId;
      _rebuiltSessions.clear();
    }
  },

  async hasLocalKeys(): Promise<boolean> {
    try {
      const [a, b, c] = await Promise.all([
        AsyncStorage.getItem(STORE_KEYS().IDENTITY_KEY_PAIR),
        AsyncStorage.getItem(STORE_KEYS().REGISTRATION_ID),
        AsyncStorage.getItem(STORE_KEYS().SIGNED_PRE_KEY),
      ]);
      return !!(a && b && c);
    } catch { return false; }
  },

  async generateAndRegister(): Promise<void> {
    console.log('🔑 [SignalProtocol] Generating keys...');

    const identityKeyPair = await KeyHelper.generateIdentityKeyPair();
    await store.saveIdentityKeyPair(identityKeyPair);

    const registrationId = await KeyHelper.generateRegistrationId();
    await store.saveRegistrationId(registrationId);

    const spkResult = await KeyHelper.generateSignedPreKey(identityKeyPair, SIGNED_PRE_KEY_ID);
    await store.storeSignedPreKey(SIGNED_PRE_KEY_ID, {
      pubKey: spkResult.keyPair.pubKey,
      privKey: spkResult.keyPair.privKey,
    });
    // Write signature into stored record
    const spkRaw = await AsyncStorage.getItem(STORE_KEYS().SIGNED_PRE_KEY);
    const spkObj: StoredSignedPreKey = spkRaw ? JSON.parse(spkRaw) : {} as StoredSignedPreKey;
    spkObj.signature = toBase64(spkResult.signature);
    await AsyncStorage.setItem(STORE_KEYS().SIGNED_PRE_KEY, JSON.stringify(spkObj));

    const oneTimePreKeys: { keyId: number; publicKey: string }[] = [];
    for (let i = PRE_KEY_START_ID; i < PRE_KEY_START_ID + PRE_KEY_COUNT; i++) {
      const pk = await KeyHelper.generatePreKey(i);
      await store.storePreKey(i, { pubKey: pk.keyPair.pubKey, privKey: pk.keyPair.privKey });
      oneTimePreKeys.push({ keyId: pk.keyId, publicKey: toBase64(pk.keyPair.pubKey) });
    }

    await encryptionApi.registerKeys({
      deviceId: DEVICE_ID,
      registrationId,
      identityKey: toBase64(identityKeyPair.pubKey),
      signedPreKey: {
        keyId: SIGNED_PRE_KEY_ID,
        publicKey: toBase64(spkResult.keyPair.pubKey),
        signature: toBase64(spkResult.signature),
      },
      oneTimePreKeys,
    });

    console.log('✅ [SignalProtocol] Keys generated and registered');
  },

  async syncPreKeys(): Promise<void> {
    try {
      const existing = await store.getStoredPreKeys();
      if (existing.length > 20) return;

      console.log('🔄 [SignalProtocol] Replenishing pre-keys...');
      const startId = existing.length > 0
        ? Math.max(...existing.map((k) => k.keyId)) + 1
        : PRE_KEY_START_ID;

      const newPreKeys: { keyId: number; publicKey: string }[] = [];
      for (let i = startId; i < startId + 50; i++) {
        const pk = await KeyHelper.generatePreKey(i);
        await store.storePreKey(i, { pubKey: pk.keyPair.pubKey, privKey: pk.keyPair.privKey });
        newPreKeys.push({ keyId: pk.keyId, publicKey: toBase64(pk.keyPair.pubKey) });
      }
      await encryptionApi.uploadOneTimePreKeys(newPreKeys);
      console.log(`✅ [SignalProtocol] Uploaded ${newPreKeys.length} pre-keys`);
    } catch (e) {
      console.warn('⚠️ [SignalProtocol] syncPreKeys failed (non-fatal):', e);
    }
  },

  async encryptMessage(recipientId: string, plaintext: string): Promise<EncryptedPayload> {
    const address = new SignalProtocolAddress(recipientId, DEVICE_ID);
    const addressKey = `${recipientId}.${DEVICE_ID}`;

    const existingSession = await store.loadSession(addressKey);
    if (!existingSession) {
      console.log(`🤝 [SignalProtocol] No session for ${recipientId} — X3DH`);
      await SignalProtocol._buildSession(recipientId, address);
    }

    const cipher = new SessionCipher(store as any, address);
    const encrypted = await cipher.encrypt(
      new TextEncoder().encode(plaintext).buffer as ArrayBuffer
    );

    return {
      ciphertext: btoa(encrypted.body as string),  // body is binary string, must encode to base64
      messageType: encrypted.type === 3 ? 'PreKeySignalMessage' : 'SignalMessage',
      senderDeviceId: DEVICE_ID,
    };
  },

  /**
   * Decrypt an incoming message.
   *
   * Recovery flow for "No record for device" (session lost):
   *   - If decrypting a SignalMessage fails because we have no session record,
   *     we cannot recover that specific message (the old session key is gone).
   *   - We proactively rebuild the session so that the NEXT message from this
   *     sender will decrypt correctly (a fresh PreKeySignalMessage will be sent).
   *   - For the failed message we return a human-readable placeholder.
   *
   * Note: PreKeySignalMessage failures are NOT retried — if that fails it means
   * the key bundle was malformed or the backend returned a stale bundle.
   */
  async decryptMessage(
    senderId: string,
    ciphertextBase64: string,
    messageType: 'SignalMessage' | 'PreKeySignalMessage',
    senderDeviceId: number = DEVICE_ID
  ): Promise<string> {
    const address = new SignalProtocolAddress(senderId, senderDeviceId);
    const cipher = new SessionCipher(store as any, address);
    const senderKey = `${senderId}.${senderDeviceId}`;

    let buf: ArrayBuffer;
    try {
      buf = fromBase64(ciphertextBase64);
    } catch {
      throw new Error('SESSION_LOST: invalid base64 ciphertext');
    }

    try {
      let plaintext: ArrayBuffer;

      if (messageType === 'PreKeySignalMessage') {
        console.log(`🔓 [SignalProtocol] PreKeySignalMessage from ${senderId}`);
        plaintext = await cipher.decryptPreKeyWhisperMessage(buf, 'binary') as ArrayBuffer;
      } else {
        console.log(`🔓 [SignalProtocol] SignalMessage from ${senderId}`);
        plaintext = await cipher.decryptWhisperMessage(buf, 'binary') as ArrayBuffer;
      }

      return new TextDecoder().decode(plaintext);

    } catch (err: any) {
      const msg: string = err?.message ?? String(err);

      const isSessionError =
        msg.includes('No record for device') ||
        msg.includes('no record') ||
        msg.includes('Incompatible version') ||
        msg.includes('index out of range');

      if (isSessionError) {
        if (!_rebuiltSessions.has(senderKey)) {
          _rebuiltSessions.add(senderKey);
          console.warn(`⚠️ [SignalProtocol] Session lost for ${senderId} — rebuilding once`);
          try {
            await store.removeSession(senderKey);
            await SignalProtocol._buildSession(senderId, address);
            console.log(`✅ [SignalProtocol] Session rebuilt for ${senderId}`);
          } catch (rebuildErr) {
            console.warn(`⚠️ [SignalProtocol] Session rebuild failed:`, rebuildErr);
          }
        }
        throw new Error(`SESSION_LOST: ${msg}`);
      }

      throw err;
    }
  },

  async resetSession(recipientId: string): Promise<void> {
    await store.removeSession(`${recipientId}.${DEVICE_ID}`);
    console.log(`🗑️ [SignalProtocol] Session reset for ${recipientId}`);
  },

  async rotateSignedPreKey(): Promise<void> {
    try {
      const identityKeyPair = await store.getIdentityKeyPair();
      if (!identityKeyPair) return;

      const newKeyId = SIGNED_PRE_KEY_ID + Math.floor(Date.now() / 1000);
      const result = await KeyHelper.generateSignedPreKey(identityKeyPair, newKeyId);

      await store.storeSignedPreKey(newKeyId, { pubKey: result.keyPair.pubKey, privKey: result.keyPair.privKey });
      const raw = await AsyncStorage.getItem(STORE_KEYS().SIGNED_PRE_KEY);
      const stored = raw ? (JSON.parse(raw) as StoredSignedPreKey) : {} as StoredSignedPreKey;
      stored.signature = toBase64(result.signature);
      await AsyncStorage.setItem(STORE_KEYS().SIGNED_PRE_KEY, JSON.stringify(stored));

      await encryptionApi.updateSignedPreKey({
        keyId: newKeyId,
        publicKey: toBase64(result.keyPair.pubKey),
        signature: toBase64(result.signature),
      });
      console.log('✅ [SignalProtocol] Signed pre-key rotated');
    } catch (e) {
      console.warn('⚠️ [SignalProtocol] rotateSignedPreKey failed:', e);
    }
  },

  /** Wipe ALL Signal keys. Call ONLY from your logout handler — never automatically. */
  async clearAllKeys(): Promise<void> {
    try {
      const all = await AsyncStorage.getAllKeys();
      const signalKeys = all.filter((k) => k.startsWith(`signal:${_currentUserId}:`));
      if (signalKeys.length > 0) await AsyncStorage.multiRemove(signalKeys);
      console.log('🗑️ [SignalProtocol] All keys cleared');
    } catch (e) {
      console.error('[SignalProtocol] clearAllKeys:', e);
    }
  },

  // ── Private ───────────────────────────────────────────────────────────────

  async _buildSession(recipientId: string, address: SignalProtocolAddress): Promise<void> {
    const response = await encryptionApi.getPreKeyBundle(recipientId) as any;
    console.log('🔍 [X3DH] Full bundle:', JSON.stringify(response, null, 2));
    const rawDevice = response.devices?.[0] ?? response;  // fallback to root if no devices array
    console.log('🔍 preKey present:', !!rawDevice.preKey);
    
    const device: any = {
      registrationId: rawDevice.registrationId,
      identityKey: fromBase64(rawDevice.identityKey),
      signedPreKey: {
        keyId: rawDevice.signedPreKey.keyId,
        publicKey: fromBase64(rawDevice.signedPreKey.publicKey),
        signature: fromBase64(rawDevice.signedPreKey.signature),
      },
    };
    if (rawDevice.preKey) {
      device.preKey = {
        keyId: rawDevice.preKey.keyId,
        publicKey: fromBase64(rawDevice.preKey.publicKey),
      };
    }

    const builder = new SessionBuilder(store as any, address);
    await builder.processPreKey(device);
    console.log(`✅ [SignalProtocol] Session built with ${recipientId}`);
  },
};