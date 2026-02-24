// src/crypto/deviceManager.ts

import { randomBytes } from "react-native-get-random-values";
import {
  getSecureItem,
  setSecureItem,
} from "./secureStorage";

/**
 * Device identity manager
 * -----------------------
 * Responsible for:
 * - deviceId (stable per install)
 * - registrationId (Signal requirement)
 *
 * These values MUST persist across app restarts
 */

const DEVICE_ID_KEY = "deviceId";
const REGISTRATION_ID_KEY = "registrationId";

/**
 * Generate a random 32-bit integer
 */
function generateRandomInt(): number {
  const bytes = randomBytes(4);
  return (
    (bytes[0] << 24) |
    (bytes[1] << 16) |
    (bytes[2] << 8) |
    bytes[3]
  ) >>> 0;
}

/**
 * Get or create deviceId
 */
export async function getOrCreateDeviceId(): Promise<number> {
  const stored = await getSecureItem(DEVICE_ID_KEY);
  if (stored) {
    return Number(stored);
  }

  const deviceId = generateRandomInt();
  await setSecureItem(DEVICE_ID_KEY, deviceId.toString());
  return deviceId;
}

/**
 * Get or create Signal registrationId
 */
export async function getOrCreateRegistrationId(): Promise<number> {
  const stored = await getSecureItem(REGISTRATION_ID_KEY);
  if (stored) {
    return Number(stored);
  }

  // Signal requires registrationId in range 1..16380
  const registrationId = (generateRandomInt() % 16380) + 1;
  await setSecureItem(
    REGISTRATION_ID_KEY,
    registrationId.toString()
  );

  return registrationId;
}