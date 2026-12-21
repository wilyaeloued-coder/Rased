import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface WindowWithPWA extends Window {
  __deferredPWAInstallPrompt?: BeforeInstallPromptEvent | null;
  __pwaInstalled?: boolean;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window === 'undefined') return null;
    return (window as WindowWithPWA).__deferredPWAInstallPrompt || null;
  });
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      Boolean((window as WindowWithPWA).__pwaInstalled) ||
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  });
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    const win = window as WindowWithPWA;
    const isStandalone =
      Boolean(win.__pwaInstalled) ||
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    if (win.__deferredPWAInstallPrompt) {
      setDeferredPrompt(win.__deferredPWAInstallPrompt);
    }

    const syncPromptReady = () => {
      setDeferredPrompt(win.__deferredPWAInstallPrompt || null);
    };

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      const evt = e as BeforeInstallPromptEvent;
      win.__deferredPWAInstallPrompt = evt;
      setDeferredPrompt(evt);
    };

    const handleAppInstalled = () => {
      win.__deferredPWAInstallPrompt = null;
      win.__pwaInstalled = true;
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowIOSGuide(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('rasd:pwa-prompt-ready', syncPromptReady);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('rasd:pwa-installed', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('rasd:pwa-prompt-ready', syncPromptReady);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('rasd:pwa-installed', handleAppInstalled);
    };
  }, []);

  const waitForPromptEvent = (timeoutMs = 1200): Promise<BeforeInstallPromptEvent | null> => {
    const win = window as WindowWithPWA;
    const existing = deferredPrompt || win.__deferredPWAInstallPrompt || null;
    if (existing) return Promise.resolve(existing);

    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        window.removeEventListener('rasd:pwa-prompt-ready', onReady);
        resolve(win.__deferredPWAInstallPrompt || null);
      }, timeoutMs);

      const onReady = () => {
        window.clearTimeout(timer);
        window.removeEventListener('rasd:pwa-prompt-ready', onReady);
        resolve(win.__deferredPWAInstallPrompt || null);
      };

      window.addEventListener('rasd:pwa-prompt-ready', onReady);
    });
  };

  const promptInstall = async (): Promise<'installed' | 'dismissed' | 'ios' | 'unavailable'> => {
    if (isInstalled) return 'installed';
    if (isIOS) {
      setShowIOSGuide(true);
      return 'ios';
    }

    const win = window as WindowWithPWA;
    const promptEvent = await waitForPromptEvent(1200);
    if (promptEvent) {
      setDeferredPrompt(promptEvent);
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        win.__deferredPWAInstallPrompt = null;
        setDeferredPrompt(null);
        return choice.outcome === 'accepted' ? 'installed' : 'dismissed';
      } catch {
        win.__deferredPWAInstallPrompt = null;
        setDeferredPrompt(null);
        return 'unavailable';
      }
    }
    return 'unavailable';
  };

  return {
    canInstall: !isInstalled && (Boolean(deferredPrompt) || isIOS),
    hasNativePrompt: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    showIOSGuide,
    setShowIOSGuide,
    promptInstall,
  };
}
