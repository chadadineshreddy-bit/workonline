"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import Image from "next/image";
import {
  Smartphone,
  Download,
  X,
  Share,
  PlusSquare,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Tablet,
  Monitor,
} from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt(): Promise<void>;
}

interface MobileAppContextType {
  canInstall: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isNativeAndroid: boolean;
  openInstallModal: () => void;
  triggerInstall: () => Promise<void>;
}

const MobileAppContext = createContext<MobileAppContextType>({
  canInstall: false,
  isInstalled: false,
  isIOS: false,
  isNativeAndroid: false,
  openInstallModal: () => {},
  triggerInstall: async () => {},
});

export function useMobileApp() {
  return useContext(MobileAppContext);
}

const DISMISS_KEY = "workonline_install_banner_dismissed_at";

export function MobileAppProvider({ children }: { children: React.ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isNativeAndroid, setIsNativeAndroid] = useState(false);
  const [showBanner, setShowBanner] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [installSuccess, setInstallSuccess] = useState(false);
  const [savedNotice, setSavedNotice] = useState<{
    filename: string;
    savedPath: string;
    uri?: string;
    blob?: Blob;
  } | null>(null);

  useEffect(() => {
    const handleFileSaved = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          filename: string;
          savedPath: string;
          uri?: string;
          blob?: Blob;
        }>
      ).detail;
      if (!detail) return;
      setSavedNotice(detail);
    };
    window.addEventListener("workonline:file-saved", handleFileSaved);
    return () => window.removeEventListener("workonline:file-saved", handleFileSaved);
  }, []);

  useEffect(() => {
    if (!savedNotice) return;
    const timer = setTimeout(() => setSavedNotice(null), 6500);
    return () => clearTimeout(timer);
  }, [savedNotice]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // 1. Detect installed standalone PWA
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    setIsInstalled(standalone);

    // 2. Detect iOS Safari
    const ua = window.navigator.userAgent;
    const iosDevice = /iPad|iPhone|iPod/.test(ua) && !(window as Window & { MSStream?: unknown }).MSStream;
    setIsIOS(iosDevice);

    // 3. Register Service Worker for offline/PWA support
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .catch(() => {
          // Ignore SW errors in restricted frames/dev environments
        });
    }

    // 4. Initialize Capacitor native Android hooks when running inside Play Store APK/AAB
    let removeBackListener: (() => void) | undefined;
    (async () => {
      try {
        const { Capacitor } = await import("@capacitor/core");
        if (Capacitor.isNativePlatform()) {
          setIsNativeAndroid(Capacitor.getPlatform() === "android");
          setIsInstalled(true);

          try {
            const { StatusBar, Style } = await import("@capacitor/status-bar");
            await StatusBar.setStyle({ style: Style.Dark });
            await StatusBar.setBackgroundColor({ color: "#070405" });
          } catch {}

          try {
            const { App } = await import("@capacitor/app");
            const listener = await App.addListener("backButton", ({ canGoBack }) => {
              if (canGoBack && window.history.length > 1) {
                window.history.back();
              } else {
                App.exitApp();
              }
            });
            removeBackListener = () => {
              listener.remove().catch(() => {});
            };
          } catch {}
        }
      } catch {}
    })();

    // 5. Capture Chromium/Android install prompt
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);

      try {
        const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || "0");
        const sevenDays = 7 * 24 * 60 * 60 * 1000;
        if (!standalone && Date.now() - dismissedAt > sevenDays) {
          setShowBanner(true);
        }
      } catch {
        if (!standalone) setShowBanner(true);
      }
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowBanner(false);
      setInstallSuccess(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      if (removeBackListener) removeBackListener();
    };
  }, []);

  const dismissBanner = () => {
    setShowBanner(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
  };

  const triggerInstall = useCallback(async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstallSuccess(true);
        setShowBanner(false);
      }
      setDeferredPrompt(null);
    } else {
      setShowModal(true);
    }
  }, [deferredPrompt]);

  const openInstallModal = useCallback(() => {
    setShowModal(true);
  }, []);

  return (
    <MobileAppContext.Provider
      value={{
        canInstall: Boolean(deferredPrompt),
        isInstalled,
        isIOS,
        isNativeAndroid,
        openInstallModal,
        triggerInstall,
      }}
    >
      {children}

      {/* Native Android Phone Storage Save Toast */}
      {savedNotice && (
        <div className="fixed top-3 left-3 right-3 sm:left-auto sm:right-6 sm:w-[400px] z-[80] rounded-2xl bg-[#140E11]/95 backdrop-blur-2xl border border-emerald-500/40 p-3.5 shadow-2xl shadow-black/80 text-white animate-in fade-in slide-in-from-top-3 duration-200">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-extrabold text-white truncate">
                Saved: {savedNotice.filename}
              </p>
              <p className="text-[11px] text-emerald-300 truncate mt-0.5">
                Phone Storage → {savedNotice.savedPath}
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  const { Filesystem, Directory } = await import("@capacitor/filesystem");
                  const { Share } = await import("@capacitor/share");
                  if (savedNotice.blob) {
                    const reader = new FileReader();
                    const b64 = await new Promise<string>((resolve, reject) => {
                      reader.onloadend = () => {
                        const res = typeof reader.result === "string" ? reader.result : "";
                        const idx = res.indexOf(",");
                        resolve(idx >= 0 ? res.slice(idx + 1) : res);
                      };
                      reader.onerror = () => reject(reader.error);
                      reader.readAsDataURL(savedNotice.blob!);
                    });
                    const cached = await Filesystem.writeFile({
                      path: savedNotice.filename,
                      data: b64,
                      directory: Directory.Cache,
                      recursive: true,
                    });
                    await Share.share({
                      title: savedNotice.filename,
                      url: cached.uri,
                      dialogTitle: `Share ${savedNotice.filename}`,
                    });
                  } else if (savedNotice.uri) {
                    await Share.share({
                      title: savedNotice.filename,
                      url: savedNotice.uri,
                      dialogTitle: `Share ${savedNotice.filename}`,
                    });
                  }
                } catch {
                  // Ignore canceled share sheet
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-white shrink-0"
            >
              Share
            </button>
            <button
              type="button"
              onClick={() => setSavedNotice(null)}
              className="p-1 text-[#9E8E93] hover:text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Floating Install App Banner (only when browser offers install and not dismissed) */}
      {showBanner && !isInstalled && !isNativeAndroid && (
        <div className="fixed bottom-20 lg:bottom-6 left-3 right-3 sm:left-auto sm:right-6 sm:w-[380px] z-50 rounded-2xl bg-[#100C0E]/95 backdrop-blur-2xl border border-white/15 p-3.5 shadow-2xl shadow-black/70 text-white animate-in fade-in slide-in-from-bottom-4 duration-300">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#171114] border border-white/15 flex items-center justify-center shrink-0 p-1.5">
              <Image
                src="/brand/logo-192.png"
                alt="WorkOnline App"
                width={36}
                height={36}
                className="w-full h-full object-contain rounded-lg"
              />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-extrabold text-white truncate">Install WorkOnline Mobile App</p>
              <p className="text-[11px] text-[#E2D4D6] truncate">
                Fast full-screen Word &amp; PDF workspace offline
              </p>
            </div>
            <button
              type="button"
              onClick={triggerInstall}
              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] hover:from-[#EF4444] hover:to-[#DC2626] text-white text-xs font-bold shrink-0 shadow-md shadow-red-950/50"
            >
              Install
            </button>
            <button
              type="button"
              onClick={dismissBanner}
              aria-label="Dismiss install banner"
              className="p-1 text-[#9E8E93] hover:text-white rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Interactive Universal Mobile & Play Store Install Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-150"
          onClick={() => setShowModal(false)}
        >
          <div
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#100C0E] border border-white/15 p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl text-white space-y-5 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#171114] border border-red-500/30 p-2 flex items-center justify-center shrink-0">
                  <Image
                    src="/brand/logo-192.png"
                    alt="WorkOnline Mobile"
                    width={40}
                    height={40}
                    className="w-full h-full object-contain rounded-lg"
                  />
                </div>
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/30 text-[10px] font-bold text-[#FB7185] uppercase tracking-wider mb-1">
                    <Sparkles className="w-3 h-3" />
                    All Devices Supported
                  </div>
                  <h3 className="text-lg font-extrabold tracking-tight text-white">
                    WorkOnline Mobile &amp; Desktop App
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close modal"
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                <Smartphone className="w-4 h-4 text-[#FB7185] mx-auto mb-1" />
                <p className="text-[11px] font-bold">Android &amp; iOS</p>
              </div>
              <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                <Tablet className="w-4 h-4 text-[#FB7185] mx-auto mb-1" />
                <p className="text-[11px] font-bold">iPad &amp; Tablets</p>
              </div>
              <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
                <Monitor className="w-4 h-4 text-[#FB7185] mx-auto mb-1" />
                <p className="text-[11px] font-bold">Desktop App</p>
              </div>
            </div>

            {installSuccess || isInstalled ? (
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-3 text-emerald-300 text-xs font-semibold">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>
                  {isNativeAndroid
                    ? "Running inside the native WorkOnline Android App."
                    : "WorkOnline is already installed as an app on this device!"}
                </span>
              </div>
            ) : deferredPrompt ? (
              <button
                type="button"
                onClick={triggerInstall}
                className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] hover:from-[#EF4444] hover:to-[#DC2626] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-950/50"
              >
                <Download className="w-4 h-4" />
                <span>Install App on This Device Now</span>
              </button>
            ) : null}

            <div className="space-y-3 text-xs text-[#E2D4D6]">
              <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
                <p className="font-bold text-white flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-emerald-400" />
                  <span>Android (Chrome / Edge / Play Store Ready)</span>
                </p>
                <p className="leading-relaxed">
                  {isIOS
                    ? "On Android Chrome, tap the menu (⋮) and choose 'Install App'. Native Play Store Android builds (.aab / .apk) are configured in the project's /android Capacitor workspace."
                    : "Tap the Install button above or open Chrome's menu (⋮) → 'Install App' / 'Add to Home screen' to launch WorkOnline full-screen with offline document access."}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
                <p className="font-bold text-white flex items-center gap-2">
                  <Share className="w-4 h-4 text-sky-400" />
                  <span>iPhone &amp; iPad (iOS Safari)</span>
                </p>
                <p className="leading-relaxed flex flex-wrap items-center gap-1">
                  <span>Tap Safari&apos;s</span>
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 text-white font-semibold">
                    <Share className="w-3 h-3" /> Share
                  </span>
                  <span>button, then select</span>
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 text-white font-semibold">
                    <PlusSquare className="w-3 h-3" /> Add to Home Screen
                  </span>
                  <span>.</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-[#9E8E93] pt-1">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>100% client-side PDF privacy &amp; offline Document Studio caching enabled.</span>
            </div>
          </div>
        </div>
      )}
    </MobileAppContext.Provider>
  );
}
