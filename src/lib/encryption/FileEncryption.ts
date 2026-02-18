// src/lib/encryption/FileEncryption.ts

import CryptoJS from 'crypto-js';
import { SignalProtocol } from './SignalProtocol';

export class FileEncryption {
  // Encrypt file before upload
  static async encryptFile(
    file: any, // React Native file object
    recipientId: string
  ): Promise<{
    encryptedFile: any;
    encryptedFileKey: string;
    mac: string;
    sha256: string;
  }> {
    try {
      // Generate random symmetric key (32 bytes)
      const fileKey = CryptoJS.lib.WordArray.random(32);

      // Read file data (for React Native, file is already available)
      const fileData = file.uri; // This will be handled differently in RN

      // For React Native, we'll encrypt the URI or base64 data
      // In production, you'd read the actual file content
      const encrypted = CryptoJS.AES.encrypt(fileData, fileKey);
      const encryptedBase64 = encrypted.toString();

      // Encrypt the file key with Signal Protocol
      const { ciphertext: encryptedFileKey } = await SignalProtocol.encryptMessage(
        recipientId,
        fileKey.toString()
      );

      // Calculate MAC
      const mac = CryptoJS.HmacSHA256(encryptedBase64, fileKey).toString();

      // Calculate SHA256
      const sha256 = CryptoJS.SHA256(encryptedBase64).toString();

      // Return encrypted data
      return {
        encryptedFile: {
          uri: `data:application/octet-stream;base64,${encryptedBase64}`,
          name: file.name,
          type: 'application/octet-stream',
        },
        encryptedFileKey,
        mac,
        sha256,
      };
    } catch (error) {
      console.error('❌ File encryption failed:', error);
      throw error;
    }
  }

  // Decrypt downloaded file
  static async decryptFile(
    encryptedFileUri: string,
    encryptedFileKey: string,
    senderId: string,
    messageType: string = 'SignalMessage',
    senderDeviceId: number = 1
  ): Promise<string> {
    try {
      // Decrypt the file key
      const fileKeyString = await SignalProtocol.decryptMessage(
        senderId,
        encryptedFileKey,
        messageType,
        senderDeviceId
      );

      const fileKey = CryptoJS.enc.Hex.parse(fileKeyString);

      // Extract base64 data from URI if needed
      let encryptedData = encryptedFileUri;
      if (encryptedFileUri.startsWith('data:')) {
        encryptedData = encryptedFileUri.split(',')[1];
      }

      // Decrypt file
      const decrypted = CryptoJS.AES.decrypt(encryptedData, fileKey);
      const decryptedString = decrypted.toString(CryptoJS.enc.Utf8);

      return decryptedString;
    } catch (error) {
      console.error('❌ File decryption failed:', error);
      throw error;
    }
  }
}