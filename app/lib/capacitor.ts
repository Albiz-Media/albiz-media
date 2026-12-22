"use client";

import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Keyboard } from '@capacitor/keyboard';
import { App } from '@capacitor/app';
import { Clipboard } from '@capacitor/clipboard';
import { Toast } from '@capacitor/toast';
import { toast } from 'sonner';

export const isNative = typeof window !== 'undefined' && Capacitor.isNativePlatform();
export const platform = typeof window !== 'undefined' ? Capacitor.getPlatform() : 'web';

export const haptic = {
  light: () => { if (isNative) Haptics.impact({ style: ImpactStyle.Light }); },
  medium: () => { if (isNative) Haptics.impact({ style: ImpactStyle.Medium }); },
  heavy: () => { if (isNative) Haptics.impact({ style: ImpactStyle.Heavy }); },
};

export const statusBar = {
  setLight: () => { if (isNative) StatusBar.setStyle({ style: Style.Light }); },
  setDark: () => { if (isNative) StatusBar.setStyle({ style: Style.Dark }); },
  hide: () => { if (isNative) StatusBar.hide(); },
  show: () => { if (isNative) StatusBar.show(); },
};

export const copyToClipboard = async (text: string): Promise<boolean> => {
  try {
    if (isNative) {
      await Clipboard.write({ string: text });
      return true;
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    } else {
      const textArea = document.createElement("textarea");
      textArea.value = text;
      
      // Prevent scrolling to bottom of page in MS Edge
      textArea.style.position = "fixed";
      textArea.style.left = "-999999px";
      textArea.style.top = "-999999px";
      document.body.appendChild(textArea);
      
      textArea.focus();
      textArea.select();
      
      let successful = false;
      try {
        successful = document.execCommand('copy');
      } catch (err) {
        console.error('Fallback copy failed', err);
      }
      
      document.body.removeChild(textArea);
      return successful;
    }
  } catch (error) {
    console.error('Copy to clipboard failed', error);
    return false;
  }
};

// Cross-platform toast. Native uses the Capacitor Toast plugin (plain text);
// web shows a Sonner card (see app/components/AppToaster.tsx). The card has an
// icon, a title, an optional description and a close button.
type ToastOptions = {
  /** A second, quieter line under the message. */
  description?: string;
  /** Default: "error" when the message says something failed, else "success". */
  tone?: "success" | "error";
};

const FAILURE = /\b(could not|couldn't|cannot|can't|failed|unable|not supported|error)\b/i;

export const showToast = async (message: string, options: ToastOptions = {}): Promise<void> => {
  const { description } = options;
  if (isNative) {
    try {
      await Toast.show({ text: description ? `${message} ${description}` : message });
      return;
    } catch {
      // Fall through to the web card if the native toast is unavailable.
    }
  }

  if (typeof document === 'undefined') return;

  const tone = options.tone ?? (FAILURE.test(message) ? "error" : "success");
  toast[tone](message, { description, duration: description ? 6000 : 4000 });
};

export async function initNativeApp() {
  if (!isNative) return;

  // Handle hardware back button on Android
  App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) {
      window.history.back();
    } else {
      App.exitApp();
    }
  });

  // Keyboard events for input handling
  Keyboard.addListener('keyboardWillShow', (info) => {
    document.documentElement.style.setProperty('--keyboard-height', `${info.keyboardHeight}px`);
  });

  Keyboard.addListener('keyboardWillHide', () => {
    document.documentElement.style.setProperty('--keyboard-height', '0px');
  });

  // Handle deep links (e.g. email verification links, shared links)
  App.addListener('appUrlOpen', data => {
    try {
      const url = new URL(data.url);
      const slug = url.pathname + url.search + url.hash;
      window.location.href = slug;
    } catch (e) {
      console.error('Error parsing deep link URL:', e);
    }
  });
}
