// src/lib/encryption/encryptionUtils.ts

import CryptoJS from 'crypto-js';

/**
 * Generate a conversation ID from two user IDs
 * Always generates the same ID regardless of order
 */
export const generateConversationId = (userId1: string, userId2: string): string => {
  return [userId1, userId2].sort().join('_');
};

/**
 * Calculate MAC (Message Authentication Code) for integrity verification
 */
export const calculateMAC = (data: string, key: string): string => {
  return CryptoJS.HmacSHA256(data, key).toString();
};

/**
 * Calculate SHA256 hash
 */
export const calculateSHA256 = (data: string): string => {
  return CryptoJS.SHA256(data).toString();
};

/**
 * Generate a random encryption key
 */
export const generateEncryptionKey = (length: number = 32): string => {
  return CryptoJS.lib.WordArray.random(length).toString();
};

/**
 * Convert Base64 string to Buffer
 */
export const base64ToBuffer = (base64: string): Buffer => {
  return Buffer.from(base64, 'base64');
};

/**
 * Convert Buffer to Base64 string
 */
export const bufferToBase64 = (buffer: Buffer): string => {
  return buffer.toString('base64');
};

/**
 * Sequence number manager for messages
 */
class SequenceManager {
  private sequences: Map<string, number> = new Map();

  getNext(conversationId: string): number {
    const current = this.sequences.get(conversationId) || 0;
    const next = current + 1;
    this.sequences.set(conversationId, next);
    return next;
  }

  reset(conversationId: string): void {
    this.sequences.delete(conversationId);
  }
}

export const sequenceManager = new SequenceManager();