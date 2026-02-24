// Encryption type definitions

export interface EncryptedPayload {
  ciphertext: string; // base64 encoded encrypted message
  messageType: 'SignalMessage' | 'PreKeySignalMessage';
  senderDeviceId: number;
}

export interface PreKeyBundle {
  identityKey: string; // base64 public key
  signedPreKey: {
    keyId: number;
    publicKey: string; // base64
    signature: string; // base64
  };
  preKey: { // One-time pre-key - now required!
    keyId: number;
    publicKey: string; // base64
  };
  registrationId: number;
  deviceId: number;
}

export interface StoredPreKey {
  keyId: number;
  publicKey: string; // base64
  privateKey: string; // base64
}

export interface StoredSignedPreKey {
  keyId: number;
  publicKey: string; // base64
  privateKey: string; // base64
  signature: string; // base64
}

export interface StoredIdentityKeyPair {
  pubKey: string; // base64
  privKey: string; // base64
}

export interface RegisterKeysPayload {
  deviceId: number;
  registrationId: number;
  identityKey: string;
  signedPreKey: {
    keyId: number;
    publicKey: string;
    signature: string;
  };
  oneTimePreKeys?: {
    keyId: number;
    publicKey: string;
  }[];
}

// API Response types
export interface KeyStatusResponse {
  remainingPreKeys: number;
  needsReplenishment: boolean;
  recommendedToGenerate: number;
}

export interface UploadPreKeysResponse {
  remainingPreKeys: number;
}