package com.mizan.devicemanager;

import android.app.admin.DevicePolicyManager;
import android.app.job.*;
import android.content.*;
import android.util.Log;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

public class UpdateJob extends JobService {
    private static final int JOB_ID = 18731;
    private volatile Thread worker;

    static void schedule(Context context) {
        context.getSystemService(JobScheduler.class).schedule(
            new JobInfo.Builder(JOB_ID, new ComponentName(context, UpdateJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .setPeriodic(15 * 60 * 1000L)
                .build());
    }

    @Override public boolean onStartJob(JobParameters params) {
        Thread task = new Thread(() -> {
            try { poll(); }
            catch (Exception e) { Log.w("MizanDeviceManager", "Update check did not complete", e); }
            finally { if (!Thread.currentThread().isInterrupted()) jobFinished(params, false); }
        });
        worker = task;
        task.start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters params) {
        if (worker != null) worker.interrupt();
        return true;
    }

    private void poll() throws Exception {
        if (!getSystemService(DevicePolicyManager.class).isDeviceOwnerApp(getPackageName())) return;
        android.content.SharedPreferences prefs = getSharedPreferences("managed", 0);
        String code = prefs.getString("code", "");
        if (!code.matches("[A-Za-z0-9_-]{1,128}:[a-f0-9]{64}")) return;
        String[] credentials = code.split(":", 2);
        long installed = getPackageManager().getPackageInfo("com.mizantv.app", 0).getLongVersionCode();
        URL endpoint = new URL("https://mizan-frontend.vercel.app/api/mizantv/devices/" + credentials[0] + "/updates");
        HttpsURLConnection connection = (HttpsURLConnection) endpoint.openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(10000);
        connection.setReadTimeout(15000);
        connection.setRequestMethod("POST");
        connection.setDoOutput(true);
        connection.setRequestProperty("Authorization", "Bearer " + credentials[1]);
        connection.setRequestProperty("Content-Type", "application/json");
        JSONObject update;
        try {
            try (OutputStream out = connection.getOutputStream()) {
                out.write(new JSONObject().put("action", "poll").put("installedBuild", installed).toString().getBytes(StandardCharsets.UTF_8));
            }
            try (InputStream in = connection.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[4096];
                int n;
                while ((n = in.read(buf)) != -1) {
                    if (out.size() + n > 16384) throw new IOException("Oversized update response");
                    out.write(buf, 0, n);
                }
                update = new JSONObject(out.toString("UTF-8")).optJSONObject("update");
            }
        } finally { connection.disconnect(); }
        if (update == null || Thread.currentThread().isInterrupted()) return;
        long build = update.getLong("buildNumber");
        String url = update.getString("url");
        if (build <= installed || build == prefs.getLong("submittedBuild", 0) ||
            !url.matches("https://github\\.com/XolifyDev/mizantv-downloads/releases/download/[A-Za-z0-9._-]+/MizanTV\\.apk")) return;
        HttpsURLConnection download = (HttpsURLConnection) new URL(url).openConnection();
        download.setConnectTimeout(10000);
        download.setReadTimeout(30000);
        try (InputStream in = download.getInputStream()) {
            if (Thread.currentThread().isInterrupted()) return;
            MainActivity.install(this, in, build);
            prefs.edit().putLong("submittedBuild", build).commit();
        } finally { download.disconnect(); }
    }
}
