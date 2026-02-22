import { Platform, PermissionsAndroid } from 'react-native';
import messaging from '@react-native-firebase/messaging';
import notifee from '@notifee/react-native';
import { authApi } from '../utils/api';

class PushNotificationService {
  private isInitialized: boolean = false;
  private currentToken: string | null = null;
  private lastUserId: string | null = null;

  async initialize(userId?: string): Promise<boolean> {
    if (this.isInitialized && this.lastUserId === userId) {
      console.log('⚡ Push already initialized for this user');
      return true;
    }

    console.log('🔄 Reinitializing push for user:', userId);

    this.isInitialized = false;
    this.lastUserId = userId || null;
    this.currentToken = null;

    try {
      console.log('🚀 Initializing push notifications...');

      // 🔔 ANDROID 13+ NOTIFICATION PERMISSION
      if (Platform.OS === 'android' && Platform.Version >= 33) {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
        );

        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          console.log('❌ Android notification permission denied');
          return false;
        }

        console.log('✅ Android notification permission granted');
      }

      // 📱 REGISTER DEVICE FOR REMOTE MESSAGES
      if (!messaging().isDeviceRegisteredForRemoteMessages) {
        await messaging().registerDeviceForRemoteMessages();
        console.log('✅ Device registered for remote messages');
      }

      // 🔐 FIREBASE PERMISSION (MAINLY FOR iOS)
      const hasPermission = await this.requestPermission();
      if (!hasPermission) {
        console.log('⚠️ User declined notification permissions');
        return false;
      }

      // 🔑 GET FCM TOKEN
      const token = await this.getFCMToken();
      if (!token) {
        console.log('❌ Failed to get FCM token');
        return false;
      }

      // 🔄 TOKEN REFRESH HANDLER
      this.setupMessageHandlers();

      // 📢 ANDROID NOTIFICATION CHANNELS
      await this.createNotificationChannels();

      this.isInitialized = true;
      console.log('✅ Push notifications initialized successfully');
      return true;
    } catch (error) {
      console.error('❌ Error initializing push notifications:', error);
      return false;
    }
  }

  async requestPermission(): Promise<boolean> {
    try {
      const authStatus = await messaging().requestPermission();

      return (
        authStatus === messaging.AuthorizationStatus.AUTHORIZED ||
        authStatus === messaging.AuthorizationStatus.PROVISIONAL
      );
    } catch (error) {
      console.error('❌ Error requesting permission:', error);
      return false;
    }
  }

  async getFCMToken(): Promise<string | null> {
    try {
      this.currentToken = await messaging().getToken();

      if (!this.currentToken) {
        console.log('❌ No FCM token received');
        return null;
      }

      console.log(
        '✅ FCM Token received:',
        this.currentToken.substring(0, 20) + '...'
      );

      await this.registerTokenWithBackend(this.currentToken);

      return this.currentToken;
    } catch (error) {
      console.error('❌ Error getting FCM token:', error);
      return null;
    }
  }

  async registerTokenWithBackend(token: string): Promise<void> {
    try {
      await authApi.post('/api/push/register-fcm', {
        token,
        platform: Platform.OS,
        deviceInfo: {
          os: Platform.OS,
          version: Platform.Version,
        },
      });

      console.log('✅ Token registered with backend successfully');
    } catch (error: any) {
      console.log('⚠️ Could not register token:', error?.message);
    }
  }

  setupMessageHandlers(): void {
    console.log('🔧 Setting up message handlers...');

    messaging().onTokenRefresh(async (token: string) => {
      console.log('🔄 FCM token refreshed');
      this.currentToken = token;
      await this.registerTokenWithBackend(token);
    });
  }

  async createNotificationChannels(): Promise<void> {
    if (Platform.OS !== 'android') return;

    try {
      await notifee.createChannel({
        id: 'chat-messages',
        name: 'Chat Messages',
        importance: 4,
        sound: 'default',
        vibration: true,
      });

      await notifee.createChannel({
        id: 'chat-mentions',
        name: 'Mentions',
        importance: 4,
        sound: 'default',
        vibration: true,
      });

      await notifee.createChannel({
        id: 'chat-alerts',
        name: 'Alerts',
        importance: 3,
        sound: 'default',
      });

      console.log('✅ Notification channels created');
    } catch (error) {
      console.error('❌ Error creating notification channels:', error);
    }
  }

  async showLocalNotification(
    title: string,
    body: string,
    data: any = {}
  ): Promise<void> {
    try {
      await notifee.displayNotification({
        title,
        body,
        data,
        android: {
          channelId: 'chat-messages',
          pressAction: { id: 'default' },
          smallIcon: 'ic_launcher',
          importance: 4,
        },
        ios: {
          categoryId: 'chat-messages',
          sound: 'default',
        },
      });
    } catch (error) {
      console.error('❌ Error showing local notification:', error);
    }
  }

  async unregisterToken(): Promise<void> {
    try {
      if (!this.currentToken) return;

      await authApi.post('/api/push/unregister-fcm', {
        token: this.currentToken,
      });

      await messaging().deleteToken();
      this.currentToken = null;

      console.log('✅ Token unregistered');
    } catch (error: any) {
      console.log('⚠️ Could not unregister token:', error?.message);
    }
  }

  async cleanup(): Promise<void> {
    await this.unregisterToken();
    this.isInitialized = false;
    this.lastUserId = null;
    this.currentToken = null;
  }

  getInitializationStatus(): boolean {
    return this.isInitialized;
  }

  getCurrentToken(): string | null {
    return this.currentToken;
  }
}

export const pushService = new PushNotificationService();