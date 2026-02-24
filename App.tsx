import 'react-native-get-random-values'; // 🔐 REQUIRED FOR CRYPTO

import React, { useEffect } from 'react';
import { Provider } from 'react-redux';
import { store } from './src/features/store';
import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import messaging from '@react-native-firebase/messaging';
import notifee, { EventType } from '@notifee/react-native';

import AppNavigator from './src/navigation/Appnavigator';
import { SocketProvider } from './src/context/SocketContext';
import { pushService } from './src/services/pushNotificationService';

// MUST BE OUTSIDE COMPONENT
messaging().setBackgroundMessageHandler(async remoteMessage => {
  console.log('📦 Background FCM message:', remoteMessage);
});

const App = () => {
  useEffect(() => {
    pushService.initialize().catch(err => {
      console.log('❌ Push init failed:', err);
    });

    const unsubscribeMessage = messaging().onMessage(async remoteMessage => {
      console.log('📨 Foreground FCM message:', remoteMessage);

      if (!remoteMessage.notification) {
        console.log('ℹ️ Data-only message, skipping UI notification');
        return;
      }

      await notifee.displayNotification({
        title: remoteMessage.notification.title ?? 'New Message',
        body: remoteMessage.notification.body ?? '',
        android: {
          channelId: 'chat-messages',
          pressAction: { id: 'default' },
          smallIcon: 'ic_launcher',
        },
      });
    });

    const unsubscribePress = notifee.onForegroundEvent(({ type, detail }) => {
      if (type === EventType.PRESS) {
        console.log('👆 Notification pressed:', detail.notification?.data);
      }
    });

    return () => {
      unsubscribeMessage();
      unsubscribePress();
    };
  }, []);

  return (
    <Provider store={store}>
      <SafeAreaProvider>
        <SocketProvider>
          <NavigationContainer>
            <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />
            <AppNavigator />
          </NavigationContainer>
        </SocketProvider>
      </SafeAreaProvider>
    </Provider>
  );
};

export default App;