/**
 * FileEncryption.ts
 * AES-256 file encryption/decryption using crypto-js.
 *
 * Import path fix: this file lives at src/lib/encryption/FileEncryption.ts
 * so the api utility is at ../../utils/api (not ../utils/api)
 * and SignalProtocol is at ./SignalProtocol (same folder)
 */

import CryptoJS from 'crypto-js';
import RNFS from 'react-native-fs';
import { api } from '../../utils/api';          // ✅ correct relative path
import { SignalProtocol } from './SignalProtocol'; // ✅ same folder

// ─── Types ────────────────────────────────────────────────────────────────────

export interface UploadEncryptedFileResult {
  fileId: string;
  url: string;
}

export interface DecryptedFile {
  localPath: string;
  mimeType: string;
  fileName: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function generateRandomKey(): string {
  return CryptoJS.lib.WordArray.random(32).toString(CryptoJS.enc.Base64);
}

// ─── Public API ───────────────────────────────────────────────────────────────

export const FileEncryption = {

  /**
   * Encrypt a local file with AES-256 and upload it to the backend.
   *
   * @param fileUri        Local file URI (from image picker / document picker)
   * @param fileName       Original filename
   * @param mimeType       File MIME type
   * @param fileSize       File size in bytes
   * @param recipientId    Recipient's user ID
   * @param conversationId Stable conversation ID from generateConversationId()
   */
  async encryptAndUpload(
    fileUri: string,
    fileName: string,
    mimeType: string,
    fileSize: number,
    recipientId: string,
    conversationId: string
  ): Promise<UploadEncryptedFileResult> {
    console.log(`📤 [FileEncryption] Encrypting: ${fileName}`);

    // 1. Read file as base64
    const fileBase64    = await RNFS.readFile(fileUri, 'base64');
    const fileWordArray = CryptoJS.enc.Base64.parse(fileBase64);

    // 2. Generate random AES-256 key
    const aesKeyBase64 = generateRandomKey();
    const aesKey       = CryptoJS.enc.Base64.parse(aesKeyBase64);

    // 3. AES-256-CBC encrypt (crypto-js generates IV internally when not supplied,
    //    but we supply one explicitly so we can embed it consistently)
    const iv        = CryptoJS.lib.WordArray.random(16);
    const encrypted = CryptoJS.AES.encrypt(fileWordArray, aesKey, { iv });
    // .toString() gives OpenSSL-format base64 (includes IV prefix)
    const encryptedStr = encrypted.toString();

    // 4. HMAC-SHA256 for integrity
    const mac    = CryptoJS.HmacSHA256(encryptedStr, aesKeyBase64).toString(CryptoJS.enc.Hex);

    // 5. SHA-256 of the encrypted payload
    const sha256 = CryptoJS.SHA256(encryptedStr).toString(CryptoJS.enc.Hex);

    // 6. Encrypt the AES key itself via Signal Protocol so only the recipient can read it
    const keyPayload       = await SignalProtocol.encryptMessage(recipientId, aesKeyBase64);
    const encryptedFileKey = JSON.stringify(keyPayload);

    // 7. Write encrypted data to a temp file for upload
    const tempPath = `${RNFS.TemporaryDirectoryPath}/enc_${Date.now()}_${fileName}`;
    await RNFS.writeFile(tempPath, encryptedStr, 'utf8');

    // 8. Multipart upload
    const formData = new FormData();
    formData.append('file', { uri: `file://${tempPath}`, name: fileName, type: mimeType } as any);
    formData.append('fileName',        fileName);
    formData.append('fileSize',        String(fileSize));
    formData.append('mimeType',        mimeType);
    formData.append('encryptedFileKey', encryptedFileKey);
    formData.append('mac',             mac);
    formData.append('sha256',          sha256);
    formData.append('conversationId',  conversationId);

    const res  = await api.post('/api/files/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
    });

    // Cleanup temp file (non-blocking)
    RNFS.unlink(tempPath).catch(() => {});

    const data = res.data?.data ?? res.data;
    console.log(`✅ [FileEncryption] Uploaded: ${data.fileId}`);
    return { fileId: data.fileId, url: data.url };
  },

  /**
   * Download and decrypt a file received in a message.
   *
   * @param fileId         Backend file ID
   * @param senderId       Sender's user ID
   * @param senderDeviceId Sender's device ID (default 1)
   */
  async downloadAndDecrypt(
    fileId: string,
    senderId: string,
    senderDeviceId: number = 1
  ): Promise<DecryptedFile> {
    console.log(`📥 [FileEncryption] Downloading: ${fileId}`);

    // 1. Fetch metadata
    const metaRes = await api.get(`/api/files/${fileId}`);
    const meta    = metaRes.data?.data ?? metaRes.data;
    const { url, encryptedFileKey, mac: expectedMac, sha256: expectedSha256, mimeType, fileName } = meta;

    // 2. Download encrypted file
    const encTempPath = `${RNFS.TemporaryDirectoryPath}/enc_dl_${Date.now()}`;
    await RNFS.downloadFile({ fromUrl: url, toFile: encTempPath }).promise;
    const encryptedStr = await RNFS.readFile(encTempPath, 'utf8');
    RNFS.unlink(encTempPath).catch(() => {});

    // 3. Verify SHA-256
    const actualSha256 = CryptoJS.SHA256(encryptedStr).toString(CryptoJS.enc.Hex);
    if (actualSha256 !== expectedSha256) {
      throw new Error('[FileEncryption] SHA-256 integrity check failed');
    }

    // 4. Decrypt the file key using Signal Protocol
    const keyPayload   = JSON.parse(encryptedFileKey);
    const aesKeyBase64 = await SignalProtocol.decryptMessage(
      senderId,
      keyPayload.ciphertext,
      keyPayload.messageType,
      senderDeviceId
    );

    // 5. Verify HMAC
    const actualMac = CryptoJS.HmacSHA256(encryptedStr, aesKeyBase64).toString(CryptoJS.enc.Hex);
    if (actualMac !== expectedMac) {
      throw new Error('[FileEncryption] HMAC integrity check failed');
    }

    // 6. AES-256 decrypt
    const aesKey    = CryptoJS.enc.Base64.parse(aesKeyBase64);
    const decrypted = CryptoJS.AES.decrypt(encryptedStr, aesKey);
    const decB64    = CryptoJS.enc.Base64.stringify(decrypted);

    // 7. Write decrypted bytes to Documents directory
    const ext        = (fileName as string)?.split('.').pop() ?? 'bin';
    const outputPath = `${RNFS.DocumentDirectoryPath}/dec_${Date.now()}.${ext}`;
    await RNFS.writeFile(outputPath, decB64, 'base64');

    console.log(`✅ [FileEncryption] Decrypted to: ${outputPath}`);
    return { localPath: outputPath, mimeType, fileName };
  },

  /** List all encrypted files in a conversation. */
  async listFiles(conversationId: string): Promise<any[]> {
    const res = await api.get(`/api/files/conversation/${conversationId}`);
    return res.data?.data ?? res.data ?? [];
  },

  /** Delete an uploaded file (uploader only). */
  async deleteFile(fileId: string): Promise<void> {
    await api.delete(`/api/files/${fileId}`);
    console.log(`🗑️ [FileEncryption] Deleted: ${fileId}`);
  },
};