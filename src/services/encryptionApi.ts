/**
 * encryptionApi.ts
 * API layer for all Signal Protocol / encryption-related backend endpoints.
 *
 * Backend endpoints (from Encryption_frontend_guide.docx):
 *   POST   /api/keys/register          – Register device keys
 *   GET    /api/keys/:userId           – Get pre-key bundle for X3DH
 *   GET    /api/keys/:userId/identity  – Get identity key
 *   PUT    /api/keys/signed-prekey     – Rotate signed pre-key
 *   POST   /api/keys/one-time          – Upload new one-time pre-keys
 */

import { api } from '../utils/api';

// ─── Request / Response Types ─────────────────────────────────────────────────

export interface RegisterKeysPayload {
  deviceId: number;
  registrationId: number;
  identityKey: string; // base64 public key
  signedPreKey: {
    keyId: number;
    publicKey: string;   // base64
    signature: string;   // base64
  };
  oneTimePreKeys?: {
    keyId: number;
    publicKey: string;   // base64
  }[];
}

export interface SignedPreKeyUpdate {
  keyId: number;
  publicKey: string;  // base64
  signature: string;  // base64
}

export interface OneTimePreKey {
  keyId: number;
  publicKey: string;  // base64
}

/**
 * Shape of the pre-key bundle returned by GET /api/keys/:userId
 * Used by SessionBuilder for X3DH key agreement.
 */
export interface PreKeyBundleResponse {
  deviceId: number;
  registrationId: number;
  identityKey: string;   // base64
  signedPreKey: {
    keyId: number;
    publicKey: string;   // base64
    signature: string;   // base64
  };
  preKey?: {
    keyId: number;
    publicKey: string;   // base64
  };
}

export interface IdentityKeyResponse {
  deviceId: number;
  identityKey: string;  // base64
}

// ─── API Calls ────────────────────────────────────────────────────────────────

export const encryptionApi = {

  /**
   * Register this device's Signal Protocol keys with the backend.
   * Called once after generating keys on first login.
   */
  async registerKeys(payload: RegisterKeysPayload): Promise<void> {
    try {
      await api.post('/api/keys/register', payload);
      console.log('✅ [encryptionApi] Keys registered with backend');
    } catch (err: any) {
      // If keys are already registered (e.g. app reinstall), backend may return 409.
      // Treat this as non-fatal — the existing keys on the server are still valid.
      if (err?.response?.status === 409) {
        console.warn('⚠️ [encryptionApi] Keys already registered (409) — skipping');
        return;
      }
      console.error('❌ [encryptionApi] registerKeys failed:', err?.response?.data || err.message);
      throw err;
    }
  },

  /**
   * Fetch a recipient's pre-key bundle to establish a Signal session (X3DH).
   * GET /api/keys/:userId
   */
  async getPreKeyBundle(userId: string): Promise<PreKeyBundleResponse> {
    const res = await api.get<{ devices: PreKeyBundleResponse[] } | PreKeyBundleResponse>(
      `/api/keys/${userId}`
    );

    // Backend may wrap in { devices: [...] } or return a single bundle directly
    const data = res.data as any;
    if (data?.devices && Array.isArray(data.devices) && data.devices.length > 0) {
      return data.devices[0];
    }
    return data as PreKeyBundleResponse;
  },

  /**
   * Fetch the identity key for a user (used for identity verification).
   * GET /api/keys/:userId/identity
   */
  async getIdentityKey(userId: string): Promise<IdentityKeyResponse[]> {
    const res = await api.get<IdentityKeyResponse[]>(`/api/keys/${userId}/identity`);
    return res.data;
  },

  /**
   * Rotate the signed pre-key on the backend.
   * PUT /api/keys/signed-prekey
   * Should be called periodically (e.g. every 7 days).
   */
  async updateSignedPreKey(signedPreKey: SignedPreKeyUpdate): Promise<void> {
    await api.put('/api/keys/signed-prekey', { signedPreKey });
    console.log('✅ [encryptionApi] Signed pre-key updated');
  },

  /**
   * Upload a new batch of one-time pre-keys to the backend.
   * POST /api/keys/one-time
   * Called when the backend signals that pre-keys are running low.
   */
  async uploadOneTimePreKeys(preKeys: OneTimePreKey[]): Promise<void> {
    await api.post('/api/keys/one-time', { preKeys });
    console.log(`✅ [encryptionApi] Uploaded ${preKeys.length} one-time pre-keys`);
  },
};