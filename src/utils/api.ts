import axios from "axios";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ENV } from "./env";

export const api = axios.create({
  baseURL: ENV.API_URL,  // http://139.59.87.161:3000 old one changed to http://192.168.222.92:5000
  timeout: 30000,
});

// Delete message for me
export const deleteMessageForMe = (messageId: string) => {
  return api.delete(`/api/messages/delete-for-me/${messageId}`);
};

// Delete message for everyone
export const deleteMessageForEveryone = (messageId: string) => {
  return api.delete(`/api/messages/delete-for-everyone/${messageId}`);
};

//clear chat
export const clearChatApi = (otherUserId: string) => {
  return api.delete(`/api/messages/clear-chat/${otherUserId}`);
};

// Add auth token
api.interceptors.request.use(async (config) => {
  const token = await AsyncStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Error logs
api.interceptors.response.use(
  (response) => response,
  (error) => {
    console.error("🔴 API ERROR");
    console.error("URL:", error?.config?.url);
    console.error("BASE URL:", error?.config?.baseURL);
    console.error("STATUS:", error?.response?.status);
    console.error("MESSAGE:", error?.response?.data || error.message);
    return Promise.reject(error);
  }
);


export const authApi = api;