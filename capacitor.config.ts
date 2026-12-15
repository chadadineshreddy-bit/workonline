import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl = process.env.CAPACITOR_SERVER_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://workonline.app";

const config: CapacitorConfig = {
  appId: "app.workonline.studio",
  appName: "WorkOnline",
  webDir: "capacitor-www",
  backgroundColor: "#070405",
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith("http://"),
    androidScheme: "https",
    errorPath: "index.html",
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    StatusBar: {
      style: "DARK",
      backgroundColor: "#070405",
    },
  },
};

export default config;
