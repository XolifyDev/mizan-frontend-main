package com.mizan.devicemanager;

import android.app.Instrumentation;
import android.content.Intent;
import android.os.Bundle;
import java.io.FileInputStream;

public class UpdateSmokeTest extends Instrumentation {
    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        start();
    }

    @Override public void onStart() {
        Bundle result = new Bundle();
        try {
            Intent launch = new Intent(getTargetContext(), MainActivity.class);
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            MainActivity activity = (MainActivity) startActivitySync(launch);
            getTargetContext().getSharedPreferences("update", 0).edit().remove("result").commit();
            try (FileInputStream apk = getTargetContext().openFileInput("candidate.apk")) {
                MainActivity.install(activity, apk, 0);
            }
            String outcome = "Timed out waiting for installer callback";
            for (int i = 0; i < 120; i++) {
                String reported = getTargetContext().getSharedPreferences("update", 0).getString("result", null);
                if (reported != null) {
                    outcome = reported;
                    break;
                }
                Thread.sleep(500);
            }
            result.putString("stream", outcome);
            if (!"Installed MizanTV.".equals(outcome)) {
                finish(0, result);
                return;
            }
            finish(-1, result);
        } catch (Exception e) {
            result.putString("stream", e.toString());
            finish(0, result);
        }
    }
}
