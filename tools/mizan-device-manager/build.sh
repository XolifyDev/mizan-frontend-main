#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
sdk="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
tools="$sdk/build-tools/37.0.0"
jar="$sdk/platforms/android-36/android.jar"
java="${JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}/bin"
export JAVA_HOME="${java%/bin}"
export PATH="$java:$PATH"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
mkdir -p "$out/classes" build
manifest=AndroidManifest.xml
sources=(src/com/mizan/devicemanager/*.java)
if [[ "${1:-}" == pilot ]]; then
  : "${MIZAN_MANAGER_KEYSTORE:?Set the dedicated Device Manager signing keystore}"
  : "${MIZAN_MANAGER_STORE_PASS:?Set the signing password}"
  sed -e '/<instrumentation /d' -e 's/ android:debuggable="true" android:testOnly="true"//'     -e 's/package="com.mizan.devicemanager"/package="com.mizan.devicemanager" android:versionCode="1" android:versionName="0.1.0"/'     AndroidManifest.xml > "$out/AndroidManifest.xml"
  manifest="$out/AndroidManifest.xml"
  sources=(src/com/mizan/devicemanager/{Admin,InstallResult,MainActivity,UpdateJob}.java)
fi
"$tools/aapt2" compile --dir res -o "$out/res.zip"
"$tools/aapt2" link -I "$jar" --manifest "$manifest" -o "$out/base.apk" "$out/res.zip"
javac -source 8 -target 8 -classpath "$jar" -d "$out/classes" "${sources[@]}"
"$tools/d8" --lib "$jar" --min-api 30 --output "$out" "$out/classes"/com/mizan/devicemanager/*.class
(cd "$out"; zip -q base.apk classes.dex)
"$tools/zipalign" -p 4 "$out/base.apk" "$out/aligned.apk"
if [[ "${1:-}" == pilot ]]; then
  "$tools/apksigner" sign --ks "$MIZAN_MANAGER_KEYSTORE" --ks-key-alias mizan-manager \
    --ks-pass env:MIZAN_MANAGER_STORE_PASS --out build/MizanDeviceManager-pilot.apk "$out/aligned.apk"
  "$tools/apksigner" verify build/MizanDeviceManager-pilot.apk
  exit
fi
keytool -genkeypair -keystore "$out/test.jks" -storepass changeme -keypass changeme -alias test -keyalg RSA -validity 7 -dname CN=MizanEmulatorTest >/dev/null 2>&1
"$tools/apksigner" sign --ks "$out/test.jks" --ks-pass pass:changeme --out build/MizanDeviceManager-test.apk "$out/aligned.apk"
