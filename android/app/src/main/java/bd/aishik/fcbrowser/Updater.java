package bd.aishik.fcbrowser;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;

import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Updates the app itself without going to the website: on every start it reads app.json from the "fc-browser" release
  * (published by the build together with the APK). If that is newer than this app, it asks once; "আপডেট করুন"
 * downloads the APK and opens Android's install screen — only "Install" is left to the person (Android never lets
 * an app install itself silently). Most changes never need this: the helper's code comes from fc.aishik.bd anyway.
 */
class Updater {
    static final String INFO = "https://github.com/aishikrehman/fc.aishik.bd/releases/download/fc-browser/app.json";
    static final String APK = "https://github.com/aishikrehman/fc.aishik.bd/releases/download/fc-browser/fc-browser.apk";

    static void check(final Activity a) {
        new Thread(() -> {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(INFO + "?t=" + System.currentTimeMillis()).openConnection();
                c.setUseCaches(false);
                c.setConnectTimeout(8000);
                c.setReadTimeout(8000);
                StringBuilder sb = new StringBuilder();
                try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) {
                    String line;
                    while ((line = r.readLine()) != null) sb.append(line);
                }
                JSONObject j = new JSONObject(sb.toString());
                final long latest = j.optLong("versionCode", 0);
                final String name = j.optString("versionName", "");
                long mine = Build.VERSION.SDK_INT >= 28
                    ? a.getPackageManager().getPackageInfo(a.getPackageName(), 0).getLongVersionCode()
                    : a.getPackageManager().getPackageInfo(a.getPackageName(), 0).versionCode;
                if (latest > mine) a.runOnUiThread(() -> ask(a, name, latest));
            } catch (Exception e) { /* offline: try next start */ }
        }).start();
    }

    static void ask(final Activity a, String name, long code) {
        if (a.isFinishing()) return;
        new AlertDialog.Builder(a)
            .setTitle("FC Browser আপডেট")
            .setMessage("নতুন সংস্করণ " + name + " এসেছে। এখন আপডেট করবেন?\nনামানো হলে শুধু \"Install\" চাপবেন।")
            .setPositiveButton("আপডেট করুন", (d, w) -> download(a, code))
            .setNegativeButton("পরে", null)
            .show();
    }

    static void download(final Activity a, long code) {
        try {
            final String fileName = "fc-browser-" + code + ".apk";
            File old = new File(a.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), fileName);
            if (old.exists()) old.delete();
            final DownloadManager dm = (DownloadManager) a.getSystemService(Context.DOWNLOAD_SERVICE);
            DownloadManager.Request rq = new DownloadManager.Request(Uri.parse(APK))
                .setTitle("FC Browser আপডেট")
                .setMimeType("application/vnd.android.package-archive")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
                .setDestinationInExternalFilesDir(a, Environment.DIRECTORY_DOWNLOADS, fileName);
            final long id = dm.enqueue(rq);
            BroadcastReceiver done = new BroadcastReceiver() {
                @Override
                public void onReceive(Context ctx, Intent it) {
                    if (it.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1) != id) return;
                    try { a.unregisterReceiver(this); } catch (Exception e) { /* ignore */ }
                    File f = new File(a.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), fileName);
                    Uri u = FileProvider.getUriForFile(a, a.getPackageName() + ".files", f);
                    Intent in = new Intent(Intent.ACTION_VIEW)
                        .setDataAndType(u, "application/vnd.android.package-archive")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    try { a.startActivity(in); } catch (Exception e) { /* no installer */ }
                }
            };
            IntentFilter flt = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
            if (Build.VERSION.SDK_INT >= 33) a.registerReceiver(done, flt, Context.RECEIVER_EXPORTED);
            else a.registerReceiver(done, flt);
        } catch (Exception e) {
            // fall back to the phone's browser
            try { a.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(APK))); } catch (Exception x) { /* ignore */ }
        }
    }
}
