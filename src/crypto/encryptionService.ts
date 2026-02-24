// src/crypto/encryptionService.ts

import * as libsignal from "@privacyresearch/libsignal-protocol-typescript";
import { SignalStore } from "./signalStore";
import { SessionManager } from "./sessionManager";
import { Buffer } from "buffer";

/**
 * EncryptionService
 * -----------------
 * Handles Signal Protocol encryption & decryption.
 * UI MUST NOT touch Signal directly.
 */
export class EncryptionService {
  private store: SignalStore;
  private sessionManager: SessionManager;

  constructor(store: SignalStore) {
    this.store = store;
    this.sessionManager = new SessionManager(store);
  }

  /**
   * Encrypt plaintext for a remote user/device
   */
  async encryptMessage(params: {
    plaintext: string;
    remoteUserId: string;
    remoteDeviceId: number;
  }): Promise<{
    ciphertext: string;
    messageType: "PreKeySignalMessage" | "SignalMessage";
  }> {
    const { plaintext, remoteUserId, remoteDeviceId } = params;

    // 1️⃣ Ensure Signal session exists
    await this.sessionManager.ensureSession(
      remoteUserId,
      remoteDeviceId
    );

    // 2️⃣ Build Signal address
    const address = new libsignal.SignalProtocolAddress(
      remoteUserId,
      remoteDeviceId
    );

    const cipher = new libsignal.SessionCipher(
      this.store as any,
      address
    );

    // 3️⃣ Convert plaintext → ArrayBuffer
    const plaintextBuffer = Buffer.from(plaintext, "utf8");
    const plaintextAB = bufferToArrayBuffer(plaintextBuffer);

    // 4️⃣ Encrypt
    const encrypted = await cipher.encrypt(plaintextAB);

    // 🔐 IMPORTANT: body MUST exist
    if (!encrypted.body) {
      throw new Error("Signal encryption failed: empty ciphertext");
    }

    // 5️⃣ Determine message type
    const messageType =
      encrypted.type === 3
        ? "PreKeySignalMessage"
        : "SignalMessage";

    // 6️⃣ Return backend-compatible payload
    return {
      ciphertext: Buffer.from(encrypted.body).toString("base64"),
      messageType,
    };
  }

  /**
   * Decrypt ciphertext from a remote user/device
   */
  async decryptMessage(params: {
    ciphertext: string;
    messageType: "PreKeySignalMessage" | "SignalMessage";
    remoteUserId: string;
    remoteDeviceId: number;
  }): Promise<string> {
    const {
      ciphertext,
      messageType,
      remoteUserId,
      remoteDeviceId,
    } = params;

    // 1️⃣ Build Signal address
    const address = new libsignal.SignalProtocolAddress(
      remoteUserId,
      remoteDeviceId
    );

    const cipher = new libsignal.SessionCipher(
      this.store as any,
      address
    );

    // 2️⃣ Decode base64 → ArrayBuffer
    const encryptedBuffer = Buffer.from(ciphertext, "base64");
    const encryptedAB = bufferToArrayBuffer(encryptedBuffer);

    // 3️⃣ Decrypt
    let decryptedAB: ArrayBuffer;

    if (messageType === "PreKeySignalMessage") {
      decryptedAB =
        await cipher.decryptPreKeyWhisperMessage(
          encryptedAB,
          "binary"
        );
    } else {
      decryptedAB =
        await cipher.decryptWhisperMessage(
          encryptedAB,
          "binary"
        );
    }

    // 4️⃣ Convert ArrayBuffer → UTF-8 string
    return Buffer.from(decryptedAB).toString("utf8");
  }
}

/**
 * 🔐 Safe conversion: Buffer → ArrayBuffer
 * This avoids SharedArrayBuffer + TS errors.
 */
function bufferToArrayBuffer(buf: Buffer): ArrayBuffer {
  return Uint8Array.from(buf).buffer;
}