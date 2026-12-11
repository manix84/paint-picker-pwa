import { useEffect, useState } from 'react';
import styles from './picker.module.scss';

type InstallEvent = Event & { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> };

export const InstallHelp = () => {
  const [prompt, setPrompt] = useState<InstallEvent>();
  const [offlineReady, setOfflineReady] = useState(false);
  const [installed, setInstalled] = useState(() => matchMedia('(display-mode: standalone)').matches);

  useEffect(() => {
    const offer = (event: Event) => {
      if (!('prompt' in event) || typeof event.prompt !== 'function') return;
      event.preventDefault();
      setPrompt(event as InstallEvent);
    };
    const complete = () => setInstalled(true);
    const updateReady = () => setOfflineReady(Boolean(navigator.serviceWorker.controller));
    window.addEventListener('beforeinstallprompt', offer);
    window.addEventListener('appinstalled', complete);
    if ('serviceWorker' in navigator) {
      updateReady();
      navigator.serviceWorker.addEventListener('controllerchange', updateReady);
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', offer);
      window.removeEventListener('appinstalled', complete);
      navigator.serviceWorker?.removeEventListener('controllerchange', updateReady);
    };
  }, []);

  return <aside className={styles.install} aria-label={'Install and offline use'}>
    <span aria-live={'polite'}>{offlineReady ? 'Ready to use offline' : 'Photos stay on this device'}</span>
    {!installed && (prompt ? <button onClick={() => {
      setPrompt(undefined);
      void prompt.prompt().catch(() => undefined);
    }}>Install app</button> : <details>
      <summary>Install app</summary>
      <p>On iPhone, open in Safari and choose Share → Add to Home Screen. In Chrome, look for Install app or Add to Home screen in the browser menu.</p>
    </details>)}
  </aside>;
};
