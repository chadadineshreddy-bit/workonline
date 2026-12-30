package app.workonline.studio;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "PhoneStorage")
public class PhoneStoragePlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void saveToDownloads(PluginCall call) {
        String rawFilename = call.getString("filename");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String base64Data = call.getString("data");

        if (rawFilename == null || rawFilename.trim().isEmpty() || base64Data == null) {
            call.reject("Missing filename or base64 data.");
            return;
        }

        // Sanitize filename to avoid path traversal or invalid Android FAT characters
        String filename = rawFilename.trim().replaceAll("[\\\\/:*?\"<>|]", "_");

        executor.execute(() -> {
            try {
                byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = getContext().getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                    values.put(
                        MediaStore.MediaColumns.RELATIVE_PATH,
                        Environment.DIRECTORY_DOWNLOADS + "/WorkOnline"
                    );
                    values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                    Uri collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                    Uri itemUri = resolver.insert(collection, values);
                    if (itemUri == null) {
                        call.reject("Failed to create MediaStore Downloads entry.");
                        return;
                    }

                    try (OutputStream out = resolver.openOutputStream(itemUri)) {
                        if (out == null) {
                            call.reject("Failed to open output stream for Downloads.");
                            return;
                        }
                        out.write(bytes);
                        out.flush();
                    }

                    ContentValues doneValues = new ContentValues();
                    doneValues.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    resolver.update(itemUri, doneValues, null, null);

                    JSObject res = new JSObject();
                    res.put("uri", itemUri.toString());
                    res.put("savedPath", "Downloads/WorkOnline/" + filename);
                    call.resolve(res);
                    return;
                }

                // Legacy Android 9 (API 28) and below fallback
                File publicDownloads = Environment.getExternalStoragePublicDirectory(
                    Environment.DIRECTORY_DOWNLOADS
                );
                File targetDir = new File(publicDownloads, "WorkOnline");
                if (!targetDir.exists() && !targetDir.mkdirs()) {
                    // Fallback to app-specific external downloads dir if legacy storage permission is missing
                    File appExt = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    targetDir = new File(appExt != null ? appExt : getContext().getFilesDir(), "WorkOnline");
                    if (!targetDir.exists()) {
                        targetDir.mkdirs();
                    }
                }

                File outFile = new File(targetDir, filename);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }

                MediaScannerConnection.scanFile(
                    getContext(),
                    new String[]{outFile.getAbsolutePath()},
                    new String[]{mimeType},
                    null
                );

                JSObject res = new JSObject();
                res.put("uri", Uri.fromFile(outFile).toString());
                res.put("savedPath", "Downloads/WorkOnline/" + filename);
                call.resolve(res);
            } catch (Exception ex) {
                call.reject("Save to phone storage failed: " + ex.getMessage(), ex);
            }
        });
    }
}
