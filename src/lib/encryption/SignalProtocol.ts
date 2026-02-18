// src/lib/encryption/SignalProtocol.tsx

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
    KeyHelper,
    SignalProtocolAddress,
    SessionBuilder,
    SessionCipher,
} from '@privacyresearch/libsignal-protocol-typescript';

const STORAGE_KEYS = {
    IDENTITY_KEY: 'signal_identity_key',
    REGISTRATION_ID: 'signal_registration_id',
    PRE_KEYS: 'signal_pre_keys',
    SIGNED_PRE_KEY: 'signal_signed_pre_key',
    SESSIONS: 'signal_sessions',
};

export class SignalProtocol {
    private static identityKeyPair: any = null;
    private static registrationId: number | null = null;
    private static store: any = null;

    static async initialize(): Promise<boolean> {
        try {
            const hasKeys = await this.hasLocalKeys();
            if (!hasKeys) {
                console.log('🔐 Generating new Signal Protocol keys...');
                await this.generateAndRegisterKeys();
            } else {
                console.log('✅ Signal Protocol keys loaded from storage');
                await this.loadKeysFromStorage();
            }

            this.store = await this.createStore();
            return true;
        } catch (error) {
            console.error('❌ Signal Protocol initialization failed:', error);
            return false;
        }
    }

    static async hasLocalKeys(): Promise<boolean> {
        const identityKey = await AsyncStorage.getItem(STORAGE_KEYS.IDENTITY_KEY);
        return identityKey !== null;
    }

    static async generateAndRegisterKeys(): Promise<void> {
        this.identityKeyPair = await KeyHelper.generateIdentityKeyPair();
        this.registrationId = KeyHelper.generateRegistrationId();

        const signedPreKey = await KeyHelper.generateSignedPreKey(
            this.identityKeyPair,
            1
        );

        // ✅ FIXED: Use generatePreKey in a loop instead of generatePreKeys
        const preKeys = [];
        for (let i = 1; i <= 10; i++) {
            const preKey = await KeyHelper.generatePreKey(i);
            preKeys.push(preKey);
        }

        await AsyncStorage.setItem(
            STORAGE_KEYS.IDENTITY_KEY,
            JSON.stringify({
                // ✅ FIXED: Convert Uint8Array to Array
                pubKey: Array.from(new Uint8Array(this.identityKeyPair.pubKey)),
                privKey: Array.from(new Uint8Array(this.identityKeyPair.privKey)),
            })
        );
        await AsyncStorage.setItem(
            STORAGE_KEYS.REGISTRATION_ID,
            this.registrationId.toString()
        );
        await AsyncStorage.setItem(
            STORAGE_KEYS.SIGNED_PRE_KEY,
            JSON.stringify({
                keyId: signedPreKey.keyId,
                keyPair: {
                    pubKey: Array.from(new Uint8Array(signedPreKey.keyPair.pubKey)),
                    privKey: Array.from(new Uint8Array(signedPreKey.keyPair.privKey)),
                },
                signature: Array.from(new Uint8Array(signedPreKey.signature)),
            })
        );
        await AsyncStorage.setItem(
            STORAGE_KEYS.PRE_KEYS,
            JSON.stringify(
                preKeys.map((pk: any) => ({ // ✅ FIXED: Added type annotation
                    keyId: pk.keyId,
                    keyPair: {
                        pubKey: Array.from(new Uint8Array(pk.keyPair.pubKey)),
                        privKey: Array.from(new Uint8Array(pk.keyPair.privKey)),
                    },
                }))
            )
        );

        console.log('🔑 Keys generated, now registering with backend...');
        console.log('📡 Registering keys with backend...');
        const { registerKeys } = await import('../../services/encryptionApi');
        await registerKeys({
            deviceId: 1,
            registrationId: this.registrationId,
            identityKey: this.arrayBufferToBase64(this.identityKeyPair.pubKey),
            signedPreKey: {
                keyId: signedPreKey.keyId,
                publicKey: this.arrayBufferToBase64(signedPreKey.keyPair.pubKey),
                signature: this.arrayBufferToBase64(signedPreKey.signature),
            },
            oneTimePreKeys: preKeys.map((pk: any) => ({ // ✅ FIXED: Added type annotation
                keyId: pk.keyId,
                publicKey: this.arrayBufferToBase64(pk.keyPair.pubKey),
            })),
        });
        
        console.log('✅ Keys registered with backend');
    }

    static async loadKeysFromStorage(): Promise<void> {
        const identityKeyData = await AsyncStorage.getItem(STORAGE_KEYS.IDENTITY_KEY);
        const registrationId = await AsyncStorage.getItem(STORAGE_KEYS.REGISTRATION_ID);

        if (identityKeyData && registrationId) {
            const { pubKey, privKey } = JSON.parse(identityKeyData);
            this.identityKeyPair = {
                pubKey: new Uint8Array(pubKey).buffer,
                privKey: new Uint8Array(privKey).buffer,
            };
            this.registrationId = parseInt(registrationId);
        }
    }

    static async encryptMessage(
        recipientId: string,
        plaintext: string
    ): Promise<{
        ciphertext: string;
        messageType: string;
        senderDeviceId: number;
    }> {
        try {
            const { getPreKeyBundle } = await import('../../services/encryptionApi');
            const bundle = await getPreKeyBundle(recipientId);
            console.log('📦 Bundle received:', JSON.stringify(bundle)); // ADD THIS

            const address = new SignalProtocolAddress(recipientId, bundle.deviceId);

            const sessionExists = await this.store.loadSession(address.toString());
            if (!sessionExists) {
                await this.buildSession(address, bundle);
            }

            const sessionCipher = new SessionCipher(this.store, address);

            // ✅ FIXED: Convert string to buffer properly
            const plainBuffer = new TextEncoder().encode(plaintext).buffer;
            const ciphertext = await sessionCipher.encrypt(plainBuffer);

            return {
                // ✅ FIXED: Handle ciphertext.body correctly
                ciphertext: this.arrayBufferToBase64(ciphertext.body as unknown as ArrayBuffer), // ✅ FIXED: Use numeric comparison instead of enum
                messageType: ciphertext.type === 3 ? 'PreKeySignalMessage' : 'SignalMessage',
                senderDeviceId: 1,
            };
        } catch (error) {
            console.error('❌ Encryption failed:', error);
            throw error;
        }
    }

    static async decryptMessage(
        senderId: string,
        ciphertextBase64: string,
        messageType: string,
        senderDeviceId: number
    ): Promise<string> {
        try {
            const address = new SignalProtocolAddress(senderId, senderDeviceId);
            const sessionCipher = new SessionCipher(this.store, address);

            const ciphertext = this.base64ToArrayBuffer(ciphertextBase64);

            let plaintext: ArrayBuffer;
            if (messageType === 'PreKeySignalMessage') {
                plaintext = await sessionCipher.decryptPreKeyWhisperMessage(ciphertext);
            } else {
                plaintext = await sessionCipher.decryptWhisperMessage(ciphertext);
            }

            return new TextDecoder().decode(plaintext);
        } catch (error) {
            console.error('❌ Decryption failed:', error);
            throw error;
        }
    }

    private static async buildSession(
        address: SignalProtocolAddress,
        bundle: any
    ): Promise<void> {
        const sessionBuilder = new SessionBuilder(this.store, address);

        await sessionBuilder.processPreKey({
            registrationId: bundle.registrationId,
            identityKey: this.base64ToArrayBuffer(bundle.identityKey),
            signedPreKey: {
                keyId: bundle.signedPreKey.keyId,
                publicKey: this.base64ToArrayBuffer(bundle.signedPreKey.publicKey),
                signature: this.base64ToArrayBuffer(bundle.signedPreKey.signature),
            },
            // ✅ Only include preKey if it exists
            ...(bundle.preKey ? {
                preKey: {
                    keyId: bundle.preKey.keyId,
                    publicKey: this.base64ToArrayBuffer(bundle.preKey.publicKey),
                }
            } : {}),
        });

        console.log('✅ Session built with', address.getName());
    }

    private static async createStore(): Promise<any> {
        return {
            getIdentityKeyPair: async () => this.identityKeyPair,
            getLocalRegistrationId: async () => this.registrationId,
            isTrustedIdentity: async () => true,
            saveIdentity: async () => true,
            loadIdentityKey: async () => null,

            loadPreKey: async (keyId: number) => {
                const preKeys = await AsyncStorage.getItem(STORAGE_KEYS.PRE_KEYS);
                if (!preKeys) return null;
                const keys = JSON.parse(preKeys);
                const key = keys.find((k: any) => k.keyId === keyId);
                if (!key) return null;
                return {
                    pubKey: new Uint8Array(key.keyPair.pubKey).buffer,
                    privKey: new Uint8Array(key.keyPair.privKey).buffer,
                };
            },
            storePreKey: async () => { },
            removePreKey: async () => { },

            loadSignedPreKey: async (keyId: number) => {
                const signedPreKey = await AsyncStorage.getItem(STORAGE_KEYS.SIGNED_PRE_KEY);
                if (!signedPreKey) return null;
                const key = JSON.parse(signedPreKey);
                if (key.keyId !== keyId) return null;
                return {
                    pubKey: new Uint8Array(key.keyPair.pubKey).buffer,
                    privKey: new Uint8Array(key.keyPair.privKey).buffer,
                };
            },
            storeSignedPreKey: async () => { },

            loadSession: async (identifier: string) => {
                const sessions = await AsyncStorage.getItem(STORAGE_KEYS.SESSIONS);
                if (!sessions) return null;
                const sessionData = JSON.parse(sessions);
                return sessionData[identifier] || null;
            },
            storeSession: async (identifier: string, record: any) => {
                const sessions = (await AsyncStorage.getItem(STORAGE_KEYS.SESSIONS)) || '{}';
                const sessionData = JSON.parse(sessions);
                sessionData[identifier] = record;
                await AsyncStorage.setItem(STORAGE_KEYS.SESSIONS, JSON.stringify(sessionData));
            },
            removeSession: async () => { },
            removeAllSessions: async () => { },
        };
    }

    private static arrayBufferToBase64(buffer: ArrayBuffer): string {
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        return btoa(binary);
    }

    private static base64ToArrayBuffer(base64: string): ArrayBuffer {
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        return bytes.buffer;
    }
}