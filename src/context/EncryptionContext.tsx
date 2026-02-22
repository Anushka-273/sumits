/**
 * EncryptionContext.tsx
 *
 * Fixed issues from logs:
 * 1. REMOVED aggressive key clearing on user change during polling.
 *    Clearing keys mid-session destroys all Signal sessions → "No record for device" errors.
 *    Keys are only cleared on EXPLICIT logout (call SignalProtocol.clearAllKeys() from your
 *    logout handler), NOT automatically during context re-initialization.
 *
 * 2. Polling interval increased to 10s (was 3s) and only reinitializes if encryption
 *    is not already ready — prevents thrashing.
 *
 * 3. The 409 "Device ID already exists" response from /api/keys/register is handled
 *    gracefully in encryptionApi.ts and is NOT an error — it means keys are already
 *    on the server, which is the normal case after the first login.
 *
 * 4. "No record for device" on OLD messages is expected Signal Protocol behaviour:
 *    messages encrypted under a previous session key cannot be decrypted after keys
 *    are rotated/cleared. The fix is to never clear keys unless explicitly logging out.
 */

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SignalProtocol } from '../lib/encryption/SignalProtocol';

// ─── Context Shape ────────────────────────────────────────────────────────────

interface IEncryptionContext {
  isEncryptionReady: boolean;
  encryptionError: string | null;
  retryInitialization: () => void;
}

const EncryptionContext = createContext<IEncryptionContext>({
  isEncryptionReady: false,
  encryptionError: null,
  retryInitialization: () => {},
});

// ─── Provider ─────────────────────────────────────────────────────────────────

export const EncryptionProvider = ({ children }: { children: React.ReactNode }) => {
  const [isEncryptionReady, setIsEncryptionReady] = useState(false);
  const [encryptionError, setEncryptionError] = useState<string | null>(null);

  // Track whether we have already successfully initialized for the current user
  const initializedForUserRef = useRef<string | null>(null);
  const isInitializingRef     = useRef(false);

  const initialize = useCallback(async (userId: string) => {
    // Prevent concurrent initialization calls
    if (isInitializingRef.current) return;
    // Already initialized for this exact user → nothing to do
    if (initializedForUserRef.current === userId && isEncryptionReady) return;

    isInitializingRef.current = true;
    setEncryptionError(null);

    try {
      // Set per-user namespace FIRST — before any key reads or writes.
      // This ensures two accounts on the same device never share keys.
      SignalProtocol.setUserId(userId);

      console.log(`🔑 [EncryptionContext] Initializing E2EE for user: ${userId}`);

      const hasKeys = await SignalProtocol.hasLocalKeys();

      if (!hasKeys) {
        // First time on this device for this user — generate and register keys
        console.log('🔑 [EncryptionContext] No local keys — generating...');
        await SignalProtocol.generateAndRegister();
      } else {
        console.log('✅ [EncryptionContext] Local keys already exist');
      }

      // Replenish one-time pre-keys if running low (gracefully ignores network errors)
      await SignalProtocol.syncPreKeys();

      initializedForUserRef.current = userId;
      setIsEncryptionReady(true);
      console.log('✅ [EncryptionContext] E2EE is ready');
    } catch (err: any) {
      const msg = err?.message ?? 'Unknown encryption error';
      console.error('❌ [EncryptionContext] Initialization failed:', msg);
      setEncryptionError(msg);

      // If keys already exist locally, still mark as ready so the app isn't bricked
      // by a transient network error (e.g. syncPreKeys failing due to connectivity)
      try {
        const hasKeys = await SignalProtocol.hasLocalKeys();
        if (hasKeys) {
          console.warn('⚠️ [EncryptionContext] Using cached local keys despite sync error');
          initializedForUserRef.current = userId;
          setIsEncryptionReady(true);
        }
      } catch {
        // ignore secondary error
      }
    } finally {
      isInitializingRef.current = false;
    }
  }, [isEncryptionReady]);

  // ── Initial mount: initialize as soon as a logged-in user is detected ──────
  useEffect(() => {
    const tryInit = async () => {
      try {
        const userId = await AsyncStorage.getItem('userId');
        const token  = await AsyncStorage.getItem('token');
        if (userId && token) {
          await initialize(userId);
        }
      } catch {
        // ignore — will retry via polling
      }
    };
    tryInit();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Polling: detect new login ONLY — never clears keys automatically ───────
  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const userId = await AsyncStorage.getItem('userId');
        const token  = await AsyncStorage.getItem('token');

        if (!userId || !token) {
          // User logged out
          if (initializedForUserRef.current !== null) {
            console.log('🚪 [EncryptionContext] User logged out — resetting ready state');
            initializedForUserRef.current = null;
            setIsEncryptionReady(false);
          }
          return;
        }

        // A new user logged in (e.g. account switch) — initialize for them.
        // We do NOT clear keys here. If the new user's keys are already stored,
        // they will be reused. If not, generateAndRegister() will create new ones.
        // Explicit key clearing should happen in your logout handler.
        if (userId !== initializedForUserRef.current) {
          console.log(`📱 [EncryptionContext] New user detected: ${userId}`);
          setIsEncryptionReady(false);
          await initialize(userId);
        }
      } catch {
        // ignore poll errors
      }
    }, 10_000); // 10 seconds — enough to catch login changes without thrashing

    return () => clearInterval(interval);
  }, [initialize]);

  const retryInitialization = useCallback(async () => {
    try {
      const userId = await AsyncStorage.getItem('userId');
      if (!userId) return;
      initializedForUserRef.current = null; // force re-run
      setIsEncryptionReady(false);
      await initialize(userId);
    } catch {
      // ignore
    }
  }, [initialize]);

  return (
    <EncryptionContext.Provider value={{ isEncryptionReady, encryptionError, retryInitialization }}>
      {children}
    </EncryptionContext.Provider>
  );
};

export const useEncryption = () => useContext(EncryptionContext);