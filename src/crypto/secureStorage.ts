// src/crypto/secureStorage.ts

import * as Keychain from "react-native-keychain";

/**
 * SecureStorage
 * --------------------
 * OS-level secure storage for cryptographic secrets.
 * Used for:
 * - Identity private keys
 * - PreKeys
 * - Sessions
 * - Device identity
 */

const SERVICE_PREFIX = "chatapp_secure_";

/**
 * Save a value securely
 */
export async function setSecureItem(
  key: string,
  value: string
): Promise<void> {
  await Keychain.setGenericPassword(
    SERVICE_PREFIX + key,
    value,
    {
      service: SERVICE_PREFIX + key,
      accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    }
  );
}

/**
 * Read a secure value
 */
export async function getSecureItem(
  key: string
): Promise<string | null> {
  const result = await Keychain.getGenericPassword({
    service: SERVICE_PREFIX + key,
  });

  if (!result) return null;
  return result.password;
}

/**
 * Remove a secure value
 */
export async function removeSecureItem(
  key: string
): Promise<void> {
  await Keychain.resetGenericPassword({
    service: SERVICE_PREFIX + key,
  });
}

/**
 * Clear all crypto material (used on logout / device revoke)
 */
export async function clearAllSecureCrypto(): Promise<void> {
  // Known prefixes we will use
  const keys = [
    "identityKey",
    "registrationId",
    "deviceId",
    "signalStore",
    "sessions",
  ];

  await Promise.all(keys.map(removeSecureItem));
}