"use client";

import { useEffect, useState } from "react";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

export function PushSetup({ vapidPublicKey }: { vapidPublicKey: string }) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [iosHint, setIosHint] = useState(false);

  useEffect(() => {
    const ua = window.navigator.userAgent;
    const isIos = /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && "ontouchend" in document);
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (window.navigator as any).standalone === true;
    if (isIos && !standalone) setIosHint(true);
    const ok = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    setSupported(ok);
    if (!ok) return;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setSubscribed(Boolean(sub)))
      .catch(() => undefined);
  }, []);

  async function enable() {
    setMessage("");
    if (!vapidPublicKey) {
      setMessage("Push non ancora configurato: manca la chiave pubblica VAPID.");
      return;
    }
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage("Permesso notifiche non concesso. Puoi riabilitarlo dalle impostazioni del browser.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }
      const payload = sub.toJSON();
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subscription: payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Iscrizione push non riuscita.");
      setSubscribed(true);
      setMessage("Notifiche push attive su questo dispositivo.");
    } catch (error: any) {
      setMessage(error?.message || "Impossibile attivare le notifiche push.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setMessage("");
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => undefined);
        await sub.unsubscribe();
      }
      setSubscribed(false);
      setMessage("Notifiche push disattivate su questo dispositivo.");
    } catch (error: any) {
      setMessage(error?.message || "Impossibile disattivare le notifiche.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {iosHint ? (
        <p className="hint">
          Su iPhone e iPad le notifiche push funzionano solo dopo aver aggiunto il sito alla schermata Home: tocca Condividi → Aggiungi alla schermata Home, poi riapri l'app da lì.
        </p>
      ) : null}
      {supported === false ? (
        <p className="hint">Questo browser non supporta le notifiche push web. Su iPhone/iPad aggiorna iOS e installa il sito dalla schermata Home.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {subscribed ? (
            <button type="button" onClick={disable} disabled={busy} className="btn-outline btn-sm">
              {busy ? "Attendere…" : "Disattiva push su questo dispositivo"}
            </button>
          ) : (
            <button type="button" onClick={enable} disabled={busy || supported === null} className="btn-dark btn-sm">
              {busy ? "Attendere…" : "Attiva notifiche push"}
            </button>
          )}
        </div>
      )}
      {message ? (
        <p role="status" aria-live="polite" className="text-xs font-semibold text-nero">
          {message}
        </p>
      ) : null}
    </div>
  );
}

