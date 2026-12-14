package com.mizan.devicemanager;

import android.app.*;
import android.app.admin.DevicePolicyManager;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.Bundle;
import android.widget.*;
import java.io.*;
import java.security.MessageDigest;

public class MainActivity extends Activity {
    private static final String TV = "com.mizantv.app";
    private static final String SIGNER = "1f93aeeff20d388a7fa84052d41e385d6549d27d28b7bfb04d8d5792accbda3c";
    private TextView status;
    private boolean installing;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(32, 32, 32, 32);
        status = new TextView(this);
        status.setTextSize(24);
        root.addView(status);
        Button select = new Button(this);
        select.setText("Select signed MizanTV update");
        select.setOnClickListener(v -> {
            if (!isOwner() || installing) return;
            try {
                startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), 1);
            } catch (ActivityNotFoundException e) {
                status.setText("No file picker is installed on this device.");
            }
        });
        root.addView(select);
        Button launch = new Button(this);
        launch.setText("Open MizanTV");
        launch.setOnClickListener(v -> {
            Intent app = getPackageManager().getLeanbackLaunchIntentForPackage(TV);
            if (app == null) app = getPackageManager().getLaunchIntentForPackage(TV);
            if (app != null) startActivity(app);
        });
        root.addView(launch);
        Button enroll = new Button(this);
        enroll.setText("Configure managed updates");
        enroll.setOnClickListener(v -> {
            if (!isOwner()) return;
            EditText input = new EditText(this);
            input.setHint("Paste enrollment code");
            new AlertDialog.Builder(this).setTitle("Managed updates").setView(input)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Save", (dialog, button) -> {
                    String code = input.getText().toString().trim();
                    if (!code.matches("[A-Za-z0-9_-]{1,128}:[a-f0-9]{64}")) {
                        status.setText("Invalid enrollment code.");
                        return;
                    }
                    getSharedPreferences("managed", 0).edit().clear().putString("code", code).apply();
                    UpdateJob.schedule(this);
                    status.setText("Update checks enabled.");
                }).show();
        });
        root.addView(enroll);
        setContentView(root);
    }

    @Override protected void onResume() {
        super.onResume();
        status.setText(isOwner() ? getSharedPreferences("update", 0).getString("result", "Device owner ready.")
            : "Device owner enrollment required.");
    }

    private boolean isOwner() {
        return getSystemService(DevicePolicyManager.class).isDeviceOwnerApp(getPackageName());
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != 1 || result != RESULT_OK || data == null || data.getData() == null || installing) return;
        installing = true;
        status.setText("Verifying APK...");
        new Thread(() -> {
            try {
                install(data.getData());
                runOnUiThread(() -> status.setText("Submitted to Android. Reopen Device Manager to check the result."));
            } catch (Exception e) {
                runOnUiThread(() -> status.setText("Update rejected: " + e.getMessage()));
            } finally {
                runOnUiThread(() -> installing = false);
            }
        }).start();
    }

    private void install(Uri uri) throws Exception {
        try (InputStream input = getContentResolver().openInputStream(uri)) {
            install(this, input, 0);
        }
    }

    static void install(Context context, InputStream input, long expectedBuild) throws Exception {
        if (!context.getSystemService(DevicePolicyManager.class).isDeviceOwnerApp(context.getPackageName())) throw new IOException("Not enrolled as device owner");
        File file = File.createTempFile("mizan-", ".apk", context.getCacheDir());
        try {
            try (OutputStream out = new FileOutputStream(file)) {
                byte[] buffer = new byte[65536];
                long bytes = 0;
                int count;
                while ((count = input.read(buffer)) != -1) {
                    bytes += count;
                    if (bytes > 150L * 1024 * 1024) throw new IOException("APK too large");
                    out.write(buffer, 0, count);
                }
            }
            PackageManager pm = context.getPackageManager();
            PackageInfo apk = pm.getPackageArchiveInfo(file.getPath(), PackageManager.GET_SIGNING_CERTIFICATES | PackageManager.GET_SIGNATURES);
            if (apk == null || !TV.equals(apk.packageName)) throw new IOException("Invalid package");
            Signature[] signers = apk.signingInfo == null ? apk.signatures : apk.signingInfo.getApkContentsSigners();
            if (signers == null || signers.length != 1) throw new IOException("Missing APK signature");
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(signers[0].toByteArray());
            StringBuilder hex = new StringBuilder();
            for (byte b : digest) hex.append(String.format(java.util.Locale.ROOT, "%02x", b & 255));
            if (!SIGNER.contentEquals(hex)) throw new IOException("Signer mismatch");
            if (expectedBuild > 0 && apk.getLongVersionCode() != expectedBuild) throw new IOException("APK build mismatch");
            if (apk.getLongVersionCode() <= pm.getPackageInfo(TV, 0).getLongVersionCode())
                throw new IOException("APK is not newer than installed build");
            PackageInstaller installer = pm.getPackageInstaller();
            PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            params.setAppPackageName(TV);
            int id = installer.createSession(params);
            boolean submitted = false;
            try (PackageInstaller.Session session = installer.openSession(id);
                 InputStream in = new FileInputStream(file)) {
                try (OutputStream out = session.openWrite("base.apk", 0, file.length())) {
                    byte[] buffer = new byte[65536];
                    int count;
                    while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
                    session.fsync(out);
                }
                Intent callback = new Intent(context, InstallResult.class)
                    .putExtra("expectedBuild", apk.getLongVersionCode())
                    .putExtra("managedUpdate", expectedBuild > 0);
                session.commit(PendingIntent.getBroadcast(context, id, callback,
                    PendingIntent.FLAG_MUTABLE).getIntentSender());
                submitted = true;
            } finally {
                if (!submitted) installer.abandonSession(id);
            }
        } finally {
            file.delete();
        }
    }
}
