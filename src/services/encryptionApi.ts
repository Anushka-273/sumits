import { api } from '../utils/api';

// Register device keys
export const registerKeys = async (data: {
  deviceId: number;
  registrationId: number;
  identityKey: string;
  signedPreKey: {
    keyId: number;
    publicKey: string;
    signature: string;
  };
  oneTimePreKeys: Array<{
    keyId: number;
    publicKey: string;
  }>;
}) => {
  return api.post('/api/keys/register', data);
};

// Get pre-key bundle for recipient
export const getPreKeyBundle = async (userId: string) => {
  const response = await api.get(`/api/keys/${userId}`);
  const data = response.data;
  
  // ✅ Backend returns { devices: [...] } - take first device
  if (data.devices && data.devices.length > 0) {
    return data.devices[0];
  }
  // Fallback if backend returns directly
  return data;
};

// Get identity key
export const getIdentityKey = async (userId: string) => {
  const response = await api.get(`/api/keys/${userId}/identity`);
  return response.data;
};

// Upload encrypted file
export const uploadEncryptedFile = async (
  file: Blob,
  metadata: {
    fileName: string;
    fileSize: number;
    mimeType: string;
    encryptedFileKey: string;
    mac: string;
    sha256: string;
    conversationId: string;
  }
) => {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('fileName', metadata.fileName);
  formData.append('fileSize', metadata.fileSize.toString());
  formData.append('mimeType', metadata.mimeType);
  formData.append('encryptedFileKey', metadata.encryptedFileKey);
  formData.append('mac', metadata.mac);
  formData.append('sha256', metadata.sha256);
  formData.append('conversationId', metadata.conversationId);

  return api.post('/api/files/upload', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
};

// Get encrypted file
export const getEncryptedFile = async (fileId: string) => {
  const response = await api.get(`/api/files/${fileId}`);
  return response.data;
};

// Delete encrypted file
export const deleteEncryptedFile = async (fileId: string) => {
  return api.delete(`/api/files/${fileId}`);
};