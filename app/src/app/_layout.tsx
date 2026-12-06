import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import AppTabs from '@/components/app-tabs';
import { bootstrap } from '@/ha/session';
import { useHaStore } from '@/ha/store';
import { ConnectingScreen } from '@/screens/connecting-screen';
import { LoginScreen } from '@/screens/login-screen';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const status = useHaStore((s) => s.status);

  useEffect(() => {
    void bootstrap();
  }, []);

  useEffect(() => {
    if (status !== 'loading') {
      SplashScreen.hide();
    }
  }, [status]);

  let content = null;
  if (status === 'signedOut') {
    content = <LoginScreen />;
  } else if (status === 'connecting' || status === 'unreachable') {
    content = <ConnectingScreen />;
  } else if (status === 'connected' || status === 'reconnecting') {
    content = <AppTabs />;
  }

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      {content}
    </ThemeProvider>
  );
}
