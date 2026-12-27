#!/bin/sh
# Membuat CumiDarat.apk tanpa Android Studio.
# Ubuntu: sudo apt install default-jdk aapt apksigner zipalign dalvik-exchange libandroid-23-java
set -e
cd "$(dirname "$0")"
JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
KEY=${KEYSTORE:-$PWD/cumidarat.jks}; PASS=${KEYPASS:-cumidarat}
rm -rf out; mkdir -p out/gen out/cls out/assets; cp -R ../web out/assets/web
aapt package -f -m -J out/gen -M AndroidManifest.xml -S res -I "$JAR"
javac -nowarn -Xlint:-options -source 8 -target 8 -bootclasspath "$JAR" -d out/cls $(find src out/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output=out/classes.dex out/cls
aapt package -f -M AndroidManifest.xml -S res -A out/assets -I "$JAR" -F out/raw.apk
(cd out && aapt add raw.apk classes.dex >/dev/null)
zipalign -f 4 out/raw.apk out/aligned.apk
[ -f "$KEY" ] || keytool -genkeypair -keystore "$KEY" -storepass "$PASS" -keypass "$PASS" -alias cumi -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Cumi Darat"
apksigner sign --ks "$KEY" --ks-pass "pass:$PASS" --out CumiDarat.apk out/aligned.apk
echo "Jadi: android/CumiDarat.apk"
