"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { X, CheckCircle2 } from "lucide-react";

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

export function MobileAppProvider({ children }: { children: React.ReactNode }) {
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isNativeAndroid, setIsNativeAndroid] = useState(false);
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

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent;
    const iosDevice =
      /iPad|iPhone|iPod/.test(ua) &&
      !(window as Window & { MSStream?: unknown }).MSStream;
    setIsIOS(iosDevice);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }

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

    return () => {
      if (removeBackListener) removeBackListener();
    };
  }, []);

  return (
    <MobileAppContext.Provider
      value={{
        canInstall: false,
        isInstalled,
        isIOS,
        isNativeAndroid,
        openInstallModal: () => {},
        triggerInstall: async () => {},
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
    </MobileAppContext.Provider>
  );
}
