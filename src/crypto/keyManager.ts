// src/crypto/keyManager.ts

import * as libsignal from "@privacyresearch/libsignal-protocol-typescript";
import { SignalStore } from "./signalStore";
import {
  getOrCreateDeviceId,
  getOrCreateRegistrationId,
} from "./deviceManager";
import { api } from "../utils/api";
import { Buffer } from "buffer";

/**
 * Key Manager
 * -----------
 * Handles Signal key generation and registration.
 */

const PREKEY_COUNT = 100;
const SIGNED_PREKEY_ID = 1;

export class KeyManager {
  private store: SignalStore;

  constructor(store: SignalStore) {
    this.store = store;
  }

  /**
   * Initialize Signal identity and keys (run once per device)
   */
  async initialize(): Promise<void> {
    // 1️⃣ Identity key pair & registration ID
    let identityKeyPair = await this.store.getIdentityKeyPair();
    let registrationId = await this.store.getLocalRegistrationId();

    if (!identityKeyPair || !registrationId) {
      identityKeyPair =
        await libsignal.KeyHelper.generateIdentityKeyPair();

      registrationId = await getOrCreateRegistrationId();

      await this.store.putIdentityKeyPair(identityKeyPair);
      await this.store.putLocalRegistrationId(registrationId);
    }

    // 2️⃣ Signed Pre-Key
    const signedPreKey =
      await libsignal.KeyHelper.generateSignedPreKey(
        identityKeyPair,
        SIGNED_PREKEY_ID
      );

    await this.store.storeSignedPreKey(
      signedPreKey.keyId,
      signedPreKey.keyPair
    );

    // 3️⃣ One-Time Pre-Keys (CORRECT WAY)
    const oneTimePreKeys: {
      keyId: number;
      publicKey: ArrayBuffer;
    }[] = [];

    for (let i = 1; i <= PREKEY_COUNT; i++) {
      const preKey =
        await libsignal.KeyHelper.generatePreKey(i);

      await this.store.storePreKey(
        preKey.keyId,
        preKey.keyPair
      );

      oneTimePreKeys.push({
        keyId: preKey.keyId,
        publicKey: preKey.keyPair.pubKey,
      });
    }

    // 4️⃣ Register PUBLIC keys with backend
    await this.registerWithBackend({
      identityKey: identityKeyPair.pubKey,
      signedPreKey: {
        keyId: signedPreKey.keyId,
        publicKey: signedPreKey.keyPair.pubKey,
        signature: signedPreKey.signature,
      },
      oneTimePreKeys,
      registrationId,
    });
  }

  /**
   * Send public keys to backend
   */
  private async registerWithBackend(payload: {
    identityKey: ArrayBuffer;
    signedPreKey: {
      keyId: number;
      publicKey: ArrayBuffer;
      signature: ArrayBuffer;
    };
    oneTimePreKeys: {
      keyId: number;
      publicKey: ArrayBuffer;
    }[];
    registrationId: number;
  }): Promise<void> {
    const deviceId = await getOrCreateDeviceId();

    await api.post("/keys/register", {
      deviceId,
      registrationId: payload.registrationId,
      identityKey: bufferToBase64(payload.identityKey),
      signedPreKey: {
        keyId: payload.signedPreKey.keyId,
        publicKey: bufferToBase64(
          payload.signedPreKey.publicKey
        ),
        signature: bufferToBase64(
          payload.signedPreKey.signature
        ),
      },
      oneTimePreKeys: payload.oneTimePreKeys.map(
        (pk: { keyId: number; publicKey: ArrayBuffer }) => ({
          keyId: pk.keyId,
          publicKey: bufferToBase64(pk.publicKey),
        })
      ),
    });
  }
}

/**
 * Utils
 */
function bufferToBase64(buffer: ArrayBuffer): string {
  return Buffer.from(buffer).toString("base64");
}