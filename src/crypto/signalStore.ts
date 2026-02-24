// src/crypto/signalStore.ts

import {
  getSecureItem,
  setSecureItem,
  removeSecureItem,
} from "./secureStorage";

/**
 * Signal Store
 * ------------
 * Persistent storage adapter required by libsignal.
 * All values are stored securely using Keychain / Keystore.
 */

const PREFIX = "signal:";

/**
 * Helpers
 */
const buildKey = (key: string) => `${PREFIX}${key}`;

const getJSON = async <T>(key: string): Promise<T | undefined> => {
  const value = await getSecureItem(buildKey(key));
  if (!value) return undefined;
  return JSON.parse(value) as T;
};

const setJSON = async (key: string, value: any): Promise<void> => {
  await setSecureItem(buildKey(key), JSON.stringify(value));
};

const removeKey = async (key: string): Promise<void> => {
  await removeSecureItem(buildKey(key));
};

/**
 * Signal Protocol Store
 * Must match libsignal interface
 */
export class SignalStore {
  /* ================== IDENTITY ================== */

  async getIdentityKeyPair(): Promise<any | undefined> {
    return getJSON("identityKey");
  }

  async putIdentityKeyPair(keyPair: any): Promise<void> {
    await setJSON("identityKey", keyPair);
  }

  async getLocalRegistrationId(): Promise<number | undefined> {
    return getJSON("registrationId");
  }

  async putLocalRegistrationId(registrationId: number): Promise<void> {
    await setJSON("registrationId", registrationId);
  }

  /* ================== PRE-KEYS ================== */

  async storePreKey(preKeyId: number, keyPair: any): Promise<void> {
    await setJSON(`preKey:${preKeyId}`, keyPair);
  }

  async loadPreKey(preKeyId: number): Promise<any | undefined> {
    return getJSON(`preKey:${preKeyId}`);
  }

  async removePreKey(preKeyId: number): Promise<void> {
    await removeKey(`preKey:${preKeyId}`);
  }

  /* ================== SIGNED PRE-KEYS ================== */

  async storeSignedPreKey(
    signedPreKeyId: number,
    keyPair: any
  ): Promise<void> {
    await setJSON(`signedPreKey:${signedPreKeyId}`, keyPair);
  }

  async loadSignedPreKey(
    signedPreKeyId: number
  ): Promise<any | undefined> {
    return getJSON(`signedPreKey:${signedPreKeyId}`);
  }

  async removeSignedPreKey(
    signedPreKeyId: number
  ): Promise<void> {
    await removeKey(`signedPreKey:${signedPreKeyId}`);
  }

  /* ================== SESSIONS ================== */

  async storeSession(
    address: string,
    record: any
  ): Promise<void> {
    await setJSON(`session:${address}`, record);
  }

  async loadSession(
    address: string
  ): Promise<any | undefined> {
    return getJSON(`session:${address}`);
  }

  async removeSession(address: string): Promise<void> {
    await removeKey(`session:${address}`);
  }

  async removeAllSessions(): Promise<void> {
    // Optional: implement later if needed
  }

  /* ================== TRUST ================== */

  async isTrustedIdentity(
    identifier: string,
    identityKey: any
  ): Promise<boolean> {
    const trusted = await getJSON<any>(
      `trustedIdentity:${identifier}`
    );

    if (!trusted) return true; // TOFU (trust on first use)

    return trusted === identityKey;
  }

  async saveIdentity(
    identifier: string,
    identityKey: any
  ): Promise<void> {
    await setJSON(
      `trustedIdentity:${identifier}`,
      identityKey
    );
  }

  /* ================== UTILS ================== */

  async clear(): Promise<void> {
    // Optional full wipe (logout)
  }
}