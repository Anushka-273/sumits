import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
} from "react";
import io, { Socket } from "socket.io-client";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ENV } from "../utils/env";
import { pushService } from "../services/pushNotificationService";

// 🔐 ENCRYPTION IMPORTS (ADDED)
import { SignalStore } from "../crypto/signalStore";
import { EncryptionService } from "../crypto/encryptionService";

/** 🔑 GLOBAL ACTIVE CHAT TRACKER */
let activeChatId: string | null = null;

// 🔐 SIGNAL SINGLETONS (ADDED)
const signalStore = new SignalStore();
const encryptionService = new EncryptionService(signalStore);

interface ISocketContext {
  socket: Socket | null;
  userId: string | null;

  setActiveChatId: (chatId: string | null) => void;

  emitTyping: (toUserId: string, isTyping: boolean) => void;
  emitMessageRead: (messageId: string, senderId: string) => void;
  emitReadAllMessages: (chatPartnerId: string) => void;
  emitDeleteForEveryone: (messageId: string, toUserId: string) => void;
  emitReactToMessage: (
    messageId: string,
    emoji: string,
    toUserId: string
  ) => void;
}

const SocketContext = createContext<ISocketContext>({
  socket: null,
  userId: null,

  setActiveChatId: () => {},

  emitTyping: () => {},
  emitMessageRead: () => {},
  emitReadAllMessages: () => {},
  emitDeleteForEveryone: () => {},
  emitReactToMessage: () => {},
});

export const SocketProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  const previousUserIdRef = useRef<string | null>(null);
  const socketRef = useRef<Socket | null>(null);

  /** ✅ ACTIVE CHAT SETTER */
  const setActiveChatId = (chatId: string | null) => {
    activeChatId = chatId;
    console.log("🧭 Active chat set to:", chatId);
  };

  useEffect(() => {
    let mounted = true;
    let checkInterval: NodeJS.Timeout | null = null;

    const initSocket = async () => {
      try {
        const token = await AsyncStorage.getItem("token");
        const uid = await AsyncStorage.getItem("userId");

        if (!token || !uid) {
          socketRef.current?.disconnect();
          socketRef.current = null;
          setSocket(null);
          setUserId(null);
          previousUserIdRef.current = null;
          return;
        }

        if (!mounted) return;

        if (
          previousUserIdRef.current &&
          previousUserIdRef.current !== uid
        ) {
          socketRef.current?.disconnect();
          socketRef.current = null;
          setSocket(null);
        }

        setUserId(uid);
        previousUserIdRef.current = uid;

        if (socketRef.current?.connected) return;

        const newSocket = io(ENV.API_URL, {
          transports: ["websocket"],
          auth: { token },
          reconnection: true,
          reconnectionAttempts: Infinity,
          reconnectionDelay: 1000,
          reconnectionDelayMax: 5000,
        });

        newSocket.on("connect", () => {
          console.log("🟢 SOCKET CONNECTED", newSocket.id);
          newSocket.emit("join", { userId: uid });
          newSocket.emit("userOnline", { userId: uid });
        });

        newSocket.on("disconnect", (reason) => {
          console.log("🔴 SOCKET DISCONNECTED", reason);
        });

        newSocket.on("connect_error", (err: any) => {
          console.log("❌ SOCKET CONNECT ERROR", err?.message || err);
        });

        /** 🔔 MESSAGE HANDLER (ENCRYPTION ADDED) */
        newSocket.on("newMessage", async (msg: any) => {
          const isForMe =
            String(msg.receiverId) === String(uid);
          if (!isForMe) return;

          // Emit delivered immediately
          if (msg._id && msg.senderId) {
            newSocket.emit("messageDelivered", {
              messageId: msg._id,
              senderId: msg.senderId,
            });
          }

          // 🔐 DECRYPT MESSAGE IF ENCRYPTED (ADDED)
          if (msg.ciphertext && msg.messageType) {
            try {
              const plaintext =
                await encryptionService.decryptMessage({
                  ciphertext: msg.ciphertext,
                  messageType: msg.messageType,
                  remoteUserId: msg.senderId,
                  remoteDeviceId: msg.senderDeviceId,
                });

              msg.text = plaintext;
            } catch (err) {
              console.error(
                "❌ Message decryption failed:",
                err
              );
              msg.text = "🔐 Encrypted message";
            }
          }

          // If chat open → mark read & skip notification
          if (activeChatId === String(msg.senderId)) {
            if (msg._id) {
              newSocket.emit("messageRead", {
                messageId: msg._id,
                senderId: msg.senderId,
              });
            }
            console.log(
              "🔕 Chat open, skipping notification"
            );
            return;
          }

          // 🔔 Notification (USES DECRYPTED TEXT)
          let body = "You received a message";
          if (msg.text) body = msg.text;
          else if (msg.image) body = "📷 Photo";
          else if (msg.document) body = "📎 Document";

          pushService
            .showLocalNotification("New message", body, {
              chatId: msg.senderId,
              messageId: msg._id,
              type: msg.text
                ? "text"
                : msg.image
                ? "image"
                : "document",
            })
            .catch(() => {});
        });

        socketRef.current = newSocket;
        setSocket(newSocket);
      } catch (err) {
        console.log("❌ SOCKET INIT ERROR:", err);
      }
    };

    initSocket();

    checkInterval = setInterval(async () => {
      const currentUid = await AsyncStorage.getItem("userId");
      if (currentUid !== previousUserIdRef.current) {
        initSocket();
      }
    }, 2000);

    return () => {
      mounted = false;
      checkInterval && clearInterval(checkInterval);

      if (
        socketRef.current?.connected &&
        previousUserIdRef.current
      ) {
        socketRef.current.emit("userOffline", {
          userId: previousUserIdRef.current,
        });
      }

      socketRef.current?.disconnect();
      socketRef.current = null;
      setSocket(null);
      setUserId(null);
    };
  }, []);

  /** ✅ EMITTERS (UNCHANGED) */
  const emitTyping = (toUserId: string, isTyping: boolean) => {
    if (!socket?.connected) return;
    socket.emit(isTyping ? "typing" : "stopTyping", {
      to: toUserId,
    });
  };

  const emitMessageRead = (
    messageId: string,
    senderId: string
  ) => {
    if (!socket?.connected) return;
    socket.emit("messageRead", { messageId, senderId });
  };

  const emitReadAllMessages = (chatPartnerId: string) => {
    if (!socket?.connected) return;
    socket.emit("readMessages", { chatPartnerId });
  };

  const emitDeleteForEveryone = (
    messageId: string,
    toUserId: string
  ) => {
    if (!socket?.connected) return;
    socket.emit("deleteMessageForEveryone", {
      messageId,
      deleteType: "forEveryone",
      to: toUserId,
    });
  };

  const emitReactToMessage = (
    messageId: string,
    emoji: string,
    toUserId: string
  ) => {
    if (!socket?.connected) return;
    socket.emit("reactMessage", {
      messageId,
      emoji,
      to: toUserId,
    });
  };

  return (
    <SocketContext.Provider
      value={{
        socket,
        userId,
        setActiveChatId,
        emitTyping,
        emitMessageRead,
        emitReadAllMessages,
        emitDeleteForEveryone,
        emitReactToMessage,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => useContext(SocketContext);