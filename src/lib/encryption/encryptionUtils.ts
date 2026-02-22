/**
 * encryptionUtils.ts
 * Utility functions for the E2EE system.
 *
 * - generateConversationId: produces a stable, order-independent ID for a chat
 * - sequenceManager: tracks per-conversation message sequence numbers
 */

// ─── Conversation ID ──────────────────────────────────────────────────────────

/**
 * Generates a stable conversation ID from two user IDs.
 * Order-independent: generateConversationId(A, B) === generateConversationId(B, A)
 *
 * Used as a stable key for sequence numbers and as the `conversationId` field
 * sent to the backend.
 *
 * @example
 *   generateConversationId('user123', 'user456') => 'conv_user123_user456'
 */
export function generateConversationId(userIdA: string, userIdB: string): string {
  const sorted = [String(userIdA), String(userIdB)].sort();
  return `conv_${sorted[0]}_${sorted[1]}`;
}

// ─── Sequence Manager ─────────────────────────────────────────────────────────

/**
 * Manages per-conversation sequence numbers in memory.
 *
 * The sequence number is included in each message sent to the backend so it
 * can detect replayed or out-of-order messages.
 *
 * Sequence numbers are in-memory only (reset on app restart) because they are
 * a replay-protection hint — the Signal Protocol's own ratchet provides
 * cryptographic forward secrecy regardless.
 */
class SequenceManager {
  private sequences: Map<string, number> = new Map();

  /**
   * Returns the next sequence number for a given conversation,
   * then increments the internal counter.
   */
  getNext(conversationId: string): number {
    const current = this.sequences.get(conversationId) ?? 0;
    this.sequences.set(conversationId, current + 1);
    return current;
  }

  /**
   * Peek at the current sequence number without incrementing.
   */
  peek(conversationId: string): number {
    return this.sequences.get(conversationId) ?? 0;
  }

  /**
   * Reset the sequence for a given conversation.
   * (e.g. when a session is rebuilt)
   */
  reset(conversationId: string): void {
    this.sequences.delete(conversationId);
  }
}

export const sequenceManager = new SequenceManager();

// ─── Misc Helpers ─────────────────────────────────────────────────────────────

/**
 * Safely converts an ArrayBuffer to a base64 string.
 */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Safely converts a base64 string back to an ArrayBuffer.
 */
export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}