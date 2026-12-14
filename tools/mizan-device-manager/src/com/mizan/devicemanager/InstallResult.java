package com.mizan.devicemanager;

import android.content.*;
import android.content.pm.PackageInstaller;
import android.util.Log;

public class InstallResult extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        String result = status == PackageInstaller.STATUS_SUCCESS ? "Installed MizanTV."
            : status == PackageInstaller.STATUS_PENDING_USER_ACTION
                ? "Android requires on-device approval. Update not complete."
                : "Install did not complete (status " + status + ").";
        if (status == PackageInstaller.STATUS_SUCCESS && intent.getBooleanExtra("managedUpdate", false)) {
            try {
                String tv = "com.mizantv.app";
                android.content.pm.PackageManager pm = context.getPackageManager();
                long installed = pm.getPackageInfo(tv, 0).getLongVersionCode();
                if (installed == intent.getLongExtra("expectedBuild", -1)) {
                    Intent launch = pm.getLeanbackLaunchIntentForPackage(tv);
                    if (launch == null) launch = pm.getLaunchIntentForPackage(tv);
                    if (launch != null) context.startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                }
            } catch (android.content.pm.PackageManager.NameNotFoundException | RuntimeException e) {
                Log.w("MizanDeviceManager", "Installed, but could not reopen MizanTV", e);
            }
        }
        context.getSharedPreferences("update", 0).edit().putString("result", result).apply();
        Log.i("MizanDeviceManager", result);
    }
}
