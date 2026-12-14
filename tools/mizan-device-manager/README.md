# Mizan Device Manager prototype

Emulator-only device-owner prototype. Do not install on a live display.
The build is debuggable and test-only, with a disposable signing key and
instrumentation. It polls for authenticated, narrowly scoped MizanTV update approvals. It does not reboot the device.

Build with `bash build.sh` (Android SDK platform 36, build tools 37.0.0,
and a JDK). Install the test APK with `adb -s <emulator> install -t`.
Enroll on a clean emulator using:
`adb -s <emulator> shell dpm set-device-owner com.mizan.devicemanager/.Admin`.

Install the existing MizanTV APK first. Then use the manager to select a
newer APK, or stage it in the manager's private files as `candidate.apk`
and run its instrumentation. The manager checks package, signing
certificate, and build number before submitting a PackageInstaller
session. Check the installation callback and the actual installed build,
not just the session submission result.

The dashboard generates a private enrollment code; paste it into the
enrolled manager. Apply the TVUpdateEnrollment migration before deploying
the API. The manager polls approximately every 15 minutes, subject to
Android scheduling. Urgent releases can start during the masjid's local
midnight hour; regular releases require explicit approval of their build.
The API reports the installed package version, not successful app launch.
Automatic relaunch and application-level check-in remain unverified.

## Android TV 13 result

Enrollment and APK validation passed. Android started the install, but the
emulator showed a Google Play Protect warning requiring interaction before
the update could finish. The installed app remained on build 36. Device
ownership did not remove that verification step. Do not disable Play
Protect to make this test pass. The release/distribution path and vendor
firmware must be validated before enabling unattended rollout.

After explicitly approving the warning on the isolated emulator, Android
reported install success and the installed MizanTV version advanced to 37.
This verifies the supervised update path, not unattended installation.

The dashboard pilot is off by default. Set server-only
`MIZAN_UPDATE_PILOT_USER_ID` and `MIZAN_UPDATE_PILOT_DISPLAY_ID`
to enable it for exactly one authorized masjid owner/admin and one
Android display. Removing the display setting disables device polling.
