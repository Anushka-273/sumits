// src/crypto/sessionManager.ts

import * as libsignal from "@privacyresearch/libsignal-protocol-typescript";
import { SignalStore } from "./signalStore";
import { api } from "../utils/api";
import { Buffer } from "buffer";

/**
 * Session Manager
 * ---------------
 * Responsible for creating and managing Signal sessions.
 */

export class SessionManager {
  private store: SignalStore;

  constructor(store: SignalStore) {
    this.store = store;
  }

  /**
   * Ensure a Signal session exists with a remote user/device
   */
  async ensureSession(
    remoteUserId: string,
    remoteDeviceId: number
  ): Promise<void> {
    const address = this.buildAddress(
      remoteUserId,
      remoteDeviceId
    );

    const existing = await this.store.loadSession(address);
    if (existing) {
      return; // Session already exists
    }

    // 1️⃣ Fetch pre-key bundle from backend
    const response = await api.get(
      `/keys/prekey-bundle/${remoteUserId}`
    );

    const bundle = response.data;

    // 2️⃣ Build Signal address
    const signalAddress = new libsignal.SignalProtocolAddress(
      remoteUserId,
      remoteDeviceId
    );

    // 3️⃣ Convert bundle to Signal format
    const preKeyBundle = {
      identityKey: base64ToArrayBuffer(bundle.identityKey),
      registrationId: bundle.registrationId,
      signedPreKey: {
        keyId: bundle.signedPreKey.keyId,
        publicKey: base64ToArrayBuffer(
          bundle.signedPreKey.publicKey
        ),
        signature: base64ToArrayBuffer(
          bundle.signedPreKey.signature
        ),
      },
      preKey: bundle.oneTimePreKey
        ? {
            keyId: bundle.oneTimePreKey.keyId,
            publicKey: base64ToArrayBuffer(
              bundle.oneTimePreKey.publicKey
            ),
          }
        : undefined,
    };

    // 4️⃣ Create session
    const builder =
      new libsignal.SessionBuilder(
        this.store as any,
        signalAddress
      );

    await builder.processPreKey(preKeyBundle);
  }

  /**
   * Build unique session address
   */
  private buildAddress(
    userId: string,
    deviceId: number
  ): string {
    return `${userId}.${deviceId}`;
  }
}

/**
 * Utils
 */
function base64ToArrayBuffer(base64: string): ArrayBuffer {
  return Uint8Array.from(
    Buffer.from(base64, "base64")
  ).buffer;
}