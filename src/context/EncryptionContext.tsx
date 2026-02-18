import React, { createContext, useContext, useEffect, useState } from 'react';
import { SignalProtocol } from '../lib/encryption/SignalProtocol';

interface EncryptionContextType {
  isEncryptionReady: boolean;
  initializeEncryption: () => Promise<void>;
}

const EncryptionContext = createContext<EncryptionContextType>({
  isEncryptionReady: false,
  initializeEncryption: async () => { },
});


export const useEncryption = () => useContext(EncryptionContext);

export const EncryptionProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [isEncryptionReady, setIsEncryptionReady] = useState(false);

const initializeEncryption = async () => {
  console.log('🔐 Initializing encryption...');
  const success = await SignalProtocol.initialize();
  console.log('🔑 Encryption init result:', success);
  setIsEncryptionReady(success);
  if (success) {
    console.log('✅ Encryption ready!');
  } else {
    console.log('❌ Encryption failed to initialize!');
  }
};

  useEffect(() => {
    initializeEncryption();
  }, []);

  return (
    <EncryptionContext.Provider value={{ isEncryptionReady, initializeEncryption }}>
      {children}
    </EncryptionContext.Provider>
  );
};