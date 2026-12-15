# WorkOnline Mobile & Google Play Store Guide

WorkOnline is configured for **all devices** (Android phones & tablets, iPhone & iPad, Chromebooks, and Desktop) and includes a **native Android project (`/android`)** ready for the **Google Play Store**.

---

## 1. Cross-Device Support (Already Active)
- **Progressive Web App (PWA)**:
  - `app/manifest.ts` serves `/manifest.webmanifest` with adaptive & maskable icons, shortcuts (*Document Studio*, *PDF Tools*, *AI Workspace*, *Student Zone*), and `standalone` display mode.
  - `public/sw.js` caches core assets and provides `/offline.html` fallback.
  - Mobile browsers on Android Chrome and iOS Safari prompt/guide users to install WorkOnline directly to their Home Screen (`components/pwa/mobile-app-provider.tsx`).
- **Mobile & Tablet Responsive UI**:
  - Bottom thumb navigation bar (`components/layout/mobile-bottom-nav.tsx`) on phones and tablets.
  - Document Studio (`components/editor/word-editor.tsx`) automatically uses **Mobile Reflow View** (`Mobile Fit` / `Page View` toggle), a bottom **Mobile Quick Formatting Bar**, and full-screen overlays for AI Copilot, Comments, and Navigation Pane.

---

## 2. How to Build the Google Play Store App (`.aab` & `.apk`)

The native Android Gradle project is located in `/android` (`packageId`: `app.workonline.studio`).

### Step A: Deploy Your Live Website URL
1. Deploy your Next.js app to Vercel (or your custom HTTPS domain, e.g., `https://your-workonline-domain.vercel.app`).
2. Set `NEXT_PUBLIC_SITE_URL` in Vercel to that exact HTTPS URL.

### Step B: Build Without Installing Android Studio Locally (GitHub Actions — Easiest)
1. Push this repository to GitHub.
2. Go to **GitHub -> Actions -> "Build Android App (APK & Play Store AAB)" -> Run workflow**.
3. Enter your live HTTPS URL (for example `https://your-app.vercel.app`).
4. Download the generated **`app-debug.apk`** (for testing directly on any Android phone) and **`app-release.aab`** (for uploading to Google Play Console).

### Step C: Build Locally with Android Studio (Optional)
If you install **Android Studio** + **JDK 17** on Windows/macOS:
```bash
# 1. Point Capacitor to your deployed HTTPS URL
set CAPACITOR_SERVER_URL=https://your-app.vercel.app
npx cap sync android

# 2. Open in Android Studio
npx cap open android
```
Inside Android Studio:
- Choose **Build -> Generate Signed Bundle / APK -> Android App Bundle (.aab)** to create your Play Store release bundle.

---

## 3. Google Play Console Checklist
1. **Package Name**: `app.workonline.studio`
2. **Privacy Policy URL**: `https://your-domain.com/privacy` (already built into WorkOnline at `/privacy`)
3. **App Signing & Digital Asset Links**:
   - Once you upload your `.aab` to Google Play Console, copy your **App Signing SHA-256 fingerprint** from *Setup -> App integrity*.
   - Paste it into `public/.well-known/assetlinks.json` (and `twa-manifest.json` if using Bubblewrap TWA) and redeploy your site.
4. **Store Listing Graphics**:
   - App Icon (512x512 PNG): `public/brand/logo-512.png`
   - Feature Graphic (1200x630 / 1024x500): `public/og-image.png`
