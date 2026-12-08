#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
task_tools="${PROBE_TOOLS:-/tmp/litterlove-probe/tools}"
task_jdk="${JAVA_HOME:-/nix/store/7yx817l98f450lm669sfx4riqw365vmb-openjdk-21.0.13.0.2+1/lib/openjdk}"
task_bt="${ANDROID_BUILD_TOOLS:-$task_tools/build-tools/android-15}"
task_android="${ANDROID_JAR:-$task_tools/platform/android-35/android.jar}"
task_python="${PYTHON:-/nix/store/9qkpw9669q6w9nl6bmh2k35nq76i52nf-python3-3.13.18/bin/python3}"
mkdir -p build/instrumentation/classes build/instrumentation/dex
"$task_jdk/bin/javac" -source 8 -target 8 -Xlint:-options -cp "$task_android:build/classes" -d build/instrumentation/classes app/src/androidTest/java/dev/litterlove/lsposed/CoreInstrumentation.java
"$task_jdk/bin/jar" cf build/instrumentation/classes.jar -C build/instrumentation/classes .
"$task_jdk/bin/java" -cp "$task_bt/lib/d8.jar" com.android.tools.r8.D8 --min-api 28 --lib "$task_android" --classpath build/classes.jar --output build/instrumentation/dex build/instrumentation/classes.jar
"$task_bt/aapt2" link -I "$task_android" --manifest app/src/androidTest/AndroidManifest.xml -o build/instrumentation/unsigned.apk
"$task_python" - <<'PY'
import zipfile
with zipfile.ZipFile('build/instrumentation/unsigned.apk','a') as z:z.write('build/instrumentation/dex/classes.dex','classes.dex',compress_type=zipfile.ZIP_DEFLATED)
PY
"$task_jdk/bin/java" -jar "$task_bt/lib/apksigner.jar" sign --ks "${SIGNING_KEYSTORE:-signing.keystore}" --ks-key-alias "${SIGNING_ALIAS:-litterlove}" --ks-pass "pass:${SIGNING_STORE_PASSWORD:-android}" --key-pass "pass:${SIGNING_STORE_PASSWORD:-android}" --out build/LitterLove-tests.apk build/instrumentation/unsigned.apk
adb install --no-incremental -r build/LitterLove-tests.apk
task_test_output="$(adb shell am instrument -w dev.litterlove.lsposed.tests/dev.litterlove.lsposed.CoreInstrumentation)"
printf '%s\n' "$task_test_output"
[[ "$task_test_output" == *"PASS: SQLite"* && "$task_test_output" != *"FAIL:"* ]]
