#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
task_tools="${PROBE_TOOLS:-/tmp/litterlove-probe/tools}"
task_jdk="${JAVA_HOME:-/nix/store/7yx817l98f450lm669sfx4riqw365vmb-openjdk-21.0.13.0.2+1/lib/openjdk}"
task_bt="${ANDROID_BUILD_TOOLS:-$task_tools/build-tools/android-15}"
task_android="${ANDROID_JAR:-$task_tools/platform/android-35/android.jar}"
task_xposed="${XPOSED_API_JAR:-$task_tools/xposed-api-82.jar}"
task_python="${PYTHON:-/nix/store/9qkpw9669q6w9nl6bmh2k35nq76i52nf-python3-3.13.18/bin/python3}"
task_key="${SIGNING_KEYSTORE:-signing.keystore}"
task_alias="${SIGNING_ALIAS:-litterlove}"
task_pass="${SIGNING_STORE_PASSWORD:-android}"
rm -rf build/classes build/dex build/generated build/res build/test
mkdir -p build/classes build/dex build/generated build/res build/test
"$task_jdk/bin/javac" -d build/test app/src/main/java/dev/litterlove/lsposed/SamplePolicy.java app/src/main/java/dev/litterlove/lsposed/FinishFlags.java test/SamplePolicyTest.java
"$task_jdk/bin/java" -cp build/test dev.litterlove.lsposed.SamplePolicyTest
"$task_jdk/bin/javac" -d build/test app/src/main/java/dev/litterlove/lsposed/XiaomiDecoder.java test/XiaomiDecoderTest.java
"$task_jdk/bin/java" -cp build/test XiaomiDecoderTest
"$task_jdk/bin/javac" -d build/test app/src/main/java/dev/litterlove/lsposed/PhonePolicy.java test/PhonePolicyTest.java
"$task_jdk/bin/java" -cp build/test dev.litterlove.lsposed.PhonePolicyTest
"$task_bt/aapt2" compile --dir app/src/main/res -o build/res/resources.zip
"$task_bt/aapt2" link -I "$task_android" --manifest app/src/main/AndroidManifest.xml -A app/src/main/assets --java build/generated --min-sdk-version 28 --target-sdk-version 35 -o build/unsigned.apk build/res/resources.zip
"$task_jdk/bin/javac" -source 8 -target 8 -Xlint:-options -cp "$task_android:$task_xposed" -d build/classes app/src/main/java/dev/litterlove/lsposed/*.java build/generated/dev/litterlove/lsposed/R.java
"$task_jdk/bin/jar" cf build/classes.jar -C build/classes .
"$task_jdk/bin/java" -cp "$task_bt/lib/d8.jar" com.android.tools.r8.D8 --min-api 28 --lib "$task_android" --classpath "$task_xposed" --output build/dex build/classes.jar
"$task_python" - <<'PY'
import zipfile
with zipfile.ZipFile('build/unsigned.apk','a') as z:z.write('build/dex/classes.dex','classes.dex',compress_type=zipfile.ZIP_DEFLATED)
PY
if [[ ! -f "$task_key" ]]; then
    "$task_jdk/bin/keytool" -genkeypair -keystore "$task_key" -storepass "$task_pass" -keypass "$task_pass" -alias "$task_alias" -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=LitterLove LSPosed'
    chmod 600 "$task_key"
fi
"$task_bt/zipalign" -f 4 build/unsigned.apk build/aligned.apk
"$task_jdk/bin/java" -jar "$task_bt/lib/apksigner.jar" sign --ks "$task_key" --ks-key-alias "$task_alias" --ks-pass "pass:$task_pass" --key-pass "pass:$task_pass" --out build/LitterLove-LSPosed.apk build/aligned.apk
"$task_jdk/bin/java" -jar "$task_bt/lib/apksigner.jar" verify --verbose build/LitterLove-LSPosed.apk
sha256sum build/LitterLove-LSPosed.apk
