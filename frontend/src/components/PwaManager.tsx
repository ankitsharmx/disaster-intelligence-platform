"use client";

import React, { useEffect, useState } from "react";
import { Bell, Download, CheckCircle2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { api } from "@/lib/api";
import { getPageText } from "@/lib/i18n";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function PwaManager() {
  const { selectedDistrict, language, locale } = useApp();
  const pt = getPageText(locale);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>("default");
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isPushSupported, setIsPushSupported] = useState(false);

  useEffect(() => {
    let onControllerChange: (() => void) | null = null;
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      onControllerChange = () => {
        if (hadController && !sessionStorage.getItem("cap_sw_reloaded")) {
          sessionStorage.setItem("cap_sw_reloaded", "1");
          window.location.reload();
        }
      };
      navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

      navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .then(async (reg) => {
          void reg.update();
          if ("PushManager" in window && reg.pushManager) {
            setIsPushSupported(true);
            const existingSub = await reg.pushManager.getSubscription();
            if (existingSub) setIsSubscribed(true);
          }
        })
        .catch((err) => console.warn("Service Worker registration failed:", err));

      if ("Notification" in window) {
        setNotificationPermission(Notification.permission);
      }
    }

    const handleBeforeInstall = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      if (onControllerChange && "serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      }
    };
  }, []);

  const handleSubscribe = async () => {
    setStatusMessage(null);

    if (!("Notification" in window) || !("serviceWorker" in navigator) || !isPushSupported) {
      setStatusMessage(
        language === "en"
          ? "Web Push notifications are not supported by this browser."
          : "इस ब्राउज़र में Web Push सूचनाएं समर्थित नहीं हैं।"
      );
      return;
    }

    if (!VAPID_PUBLIC_KEY) {
      setStatusMessage(
        language === "en"
          ? "Push server keys (NEXT_PUBLIC_VAPID_PUBLIC_KEY) are not configured on this deployment. Check Active Alerts tab directly."
          : "इस सर्वर पर Web Push कुंजी (VAPID) सेट नहीं है। कृपया सक्रिय चेतावनियाँ पेज देखें।"
      );
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);

      if (permission === "denied") {
        setStatusMessage(
          language === "en"
            ? "Notification permission was denied in browser settings."
            : "ब्राउज़र सेटिंग्स में सूचना अनुमति अस्वीकार कर दी गई है।"
        );
        return;
      }

      if (permission === "granted") {
        const reg = await navigator.serviceWorker.ready;
        const appServerKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
        const subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey.buffer as ArrayBuffer,
        });
        const subJson = subscription.toJSON();

        if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
          throw new Error("Browser returned incomplete Web Push subscription keys.");
        }

        await api.subscribePush({
          endpoint: subJson.endpoint,
          district_id: selectedDistrict?.id,
          p256dh: subJson.keys.p256dh,
          auth: subJson.keys.auth,
        });

        setIsSubscribed(true);
        setStatusMessage(
          language === "en"
            ? `Subscribed! You will receive emergency alerts for ${selectedDistrict?.name || "your district"}.`
            : `सफलतापूर्वक सदस्यता ली गई! आपको ${selectedDistrict?.name || "जिले"} के लिए अलर्ट प्राप्त होंगे।`
        );
      }
    } catch (err: any) {
      setStatusMessage("Failed to register push subscription: " + (err?.message || "Unknown error"));
    }
  };

  const handleInstallApp = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setDeferredPrompt(null);
    }
  };

  return (
    <div className="civic-card p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
      <div className="flex items-center gap-3">
        <div className="bg-[#E6F0FF] p-2.5 rounded-xl text-[#0A3D91] shrink-0">
          <Bell className="w-5 h-5" />
        </div>
        <div>
          <span className="font-bold text-[#0F1F3D] text-sm block">
            {pt.alertsPageTitle}
          </span>
          <span className="text-[#51607A] block text-xs">
            {pt.alertsPageSub}
          </span>
          {statusMessage && (
            <span
              className={`block text-xs mt-1 font-semibold ${
                statusMessage.includes("denied") || statusMessage.includes("not configured") || statusMessage.includes("Failed")
                  ? "text-[#C81E2E]"
                  : "text-[#17703D]"
              }`}
            >
              {statusMessage}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 w-full sm:w-auto">
        {notificationPermission !== "granted" || !isSubscribed ? (
          <button
            type="button"
            onClick={handleSubscribe}
            disabled={!VAPID_PUBLIC_KEY && isPushSupported}
            title={!VAPID_PUBLIC_KEY ? "Requires NEXT_PUBLIC_VAPID_PUBLIC_KEY configuration" : undefined}
            className="flex-1 sm:flex-none bg-[#0A3D91] hover:bg-[#083075] disabled:bg-slate-400 disabled:cursor-not-allowed text-white font-bold px-4 py-2.5 min-h-[44px] rounded-xl transition flex items-center justify-center gap-1.5"
          >
            <Bell className="w-4 h-4" />
            <span>
              {VAPID_PUBLIC_KEY
                ? language === "en"
                  ? "Enable Alerts"
                  : "सूचनाएं चालू करें"
                : language === "en"
                ? "Push Unconfigured"
                : "पुश सेट नहीं है"}
            </span>
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#17703D] bg-[#E8F5EE] border border-[#CBEBD8] px-3.5 py-2 rounded-xl min-h-[40px]">
            <CheckCircle2 className="w-4 h-4" />
            {language === "en" ? "Alerts Active" : "सूचनाएं सक्रिय"}
          </span>
        )}

        {deferredPrompt && (
          <button
            type="button"
            onClick={handleInstallApp}
            className="flex-1 sm:flex-none bg-[#006666] hover:bg-[#004D4D] text-white font-bold px-4 py-2.5 min-h-[44px] rounded-xl transition flex items-center justify-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>{language === "en" ? "Install App" : "ऐप इंस्टॉल करें"}</span>
          </button>
        )}
      </div>
    </div>
  );
}
