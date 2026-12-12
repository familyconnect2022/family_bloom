"""CI-only offline APK startup smoke, not authenticated E2E or device benchmark."""
import json
import os
import pathlib
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

PACKAGE = "com.familybloom.android"
OUT = pathlib.Path("bloom-emulator-results")
OUT.mkdir(exist_ok=True)
result = {"schemaVersion": 1, "caseId": "AW-T01", "platform": "android", "runtime": "android-emulator", "fixtureId": "apk-startup-offline-v1", "sourceSha": os.environ.get("BLOOM_CI_SOURCE_SHA") or os.environ.get("GITHUB_SHA"), "status": "FAIL", "assertions": {}, "metrics": {"loginScreenMs": None, "ThisTimeMs": None, "TotalTimeMs": None, "WaitTimeMs": None}}

def write(name, content):
    (OUT / name).write_text(content, encoding="utf-8")

def adb(*args, timeout=30, check=True):
    try:
        completed = subprocess.run(["adb", *args], timeout=timeout, check=False, capture_output=True)
    except subprocess.TimeoutExpired as exc:
        message = f"ADB timeout: {args!r}\nstdout: {exc.stdout!r}\nstderr: {exc.stderr!r}\n"
        with (OUT / "adb-failures.txt").open("a", encoding="utf-8") as fp:
            fp.write(message)
        print(message, file=sys.stderr, flush=True)
        raise
    stdout = completed.stdout.decode("utf-8", "replace")
    stderr = completed.stderr.decode("utf-8", "replace")
    if completed.returncode:
        message = f"ADB exit {completed.returncode}: {args!r}\nstdout: {stdout}\nstderr: {stderr}\n"
        with (OUT / "adb-failures.txt").open("a", encoding="utf-8") as fp:
            fp.write(message)
        print(message, file=sys.stderr, flush=True)
        if check:
            completed.check_returncode()
    return stdout

def ui():
    # Do not accept a stale dump when UIAutomator reports an error.
    adb("shell", "rm", "-f", "/sdcard/bloom-ci-ui.xml")
    adb("shell", "uiautomator", "dump", "/sdcard/bloom-ci-ui.xml", timeout=20)
    return adb("shell", "cat", "/sdcard/bloom-ci-ui.xml")

emulator_verified = False
try:
    assert os.environ.get("CI") == "true" and (os.environ.get("GITHUB_ACTIONS") == "true" or os.environ.get("CIRCLECI") == "true"), "CI_ONLY"
    assert re.fullmatch(r"[0-9a-f]{40}", result["sourceSha"] or ""), "SOURCE_SHA_REQUIRED"
    assert adb("shell", "getprop", "ro.kernel.qemu").strip() == "1", "EMULATOR_ONLY"
    emulator_verified = True
    apk = os.environ["BLOOM_SMOKE_APK"]
    assert pathlib.Path(apk).is_file()
    assert adb("shell", "getprop", "sys.boot_completed").strip() == "1", "EMULATOR_NOT_BOOTED"
    user = adb("shell", "am", "get-current-user").strip()
    assert re.fullmatch(r"\d+", user), "INVALID_ANDROID_USER"
    # Fresh synthetic app only. No credentials or real family data.
    adb("shell", "cmd", "connectivity", "airplane-mode", "enable")
    adb("shell", "svc", "wifi", "disable")
    adb("shell", "svc", "data", "disable")
    assert adb("shell", "settings", "get", "global", "airplane_mode_on").strip() == "1"
    installed = adb("install", "--user", user, apk, timeout=120)
    write("apk-install.txt", installed)
    assert re.search(r"^Success\s*$", installed, re.M), "APK_INSTALL_FAILED"
    paths = adb("shell", "pm", "path", "--user", user, PACKAGE)
    write("package-path.txt", paths)
    assert any(line.startswith("package:") for line in paths.splitlines()), "APK_PACKAGE_NOT_INSTALLED"
    resolved = adb("shell", "cmd", "package", "resolve-activity", "--brief", "--user", user, "-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER", "-p", PACKAGE)
    write("launcher-resolution.txt", resolved)
    print("Launcher resolution:", resolved, flush=True)
    components = [line.strip() for line in resolved.splitlines() if re.fullmatch(re.escape(PACKAGE) + r"/[A-Za-z0-9_.$]+", line.strip())]
    assert len(components) == 1, "APK_LAUNCHER_NOT_RESOLVED"
    adb("shell", "am", "force-stop", "--user", user, PACKAGE)
    adb("logcat", "-b", "crash", "-c")
    start = time.monotonic()
    launch = adb("shell", "am", "start", "-W", "--user", user, "-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER", "-n", components[0], timeout=60)
    write("am-start.txt", launch)
    print("Activity launch:", launch, flush=True)
    assert re.search(r"^Status: ok\s*$", launch, re.M), "APK_LAUNCH_FAILED"
    for field in ("ThisTime", "TotalTime", "WaitTime"):
        match = re.search(rf"^{field}:\s*(\d+)", launch, re.M)
        if match:
            result["metrics"][field + "Ms"] = int(match.group(1))
    deadline = time.monotonic() + 90
    while time.monotonic() < deadline:
        try:
            xml = ui()
            write("last-ui.xml", xml)
            root = ET.fromstring(xml)
            nodes = [n for n in root.iter("node") if n.get("package") == PACKAGE]
            text = " ".join((n.get("text") or "") + " " + (n.get("content-desc") or "") for n in nodes)
            if ("Số điện thoại" in text or "CHỌN TÀI KHOẢN GOOGLE" in text) and nodes:
                result["metrics"]["loginScreenMs"] = round((time.monotonic() - start) * 1000)
                result["assertions"]["appReady"] = True
                write("login-ui.xml", xml)
                break
        except (subprocess.SubprocessError, ET.ParseError):
            pass
        time.sleep(1)
    else:
        raise AssertionError("LOGIN_SCREEN_NOT_READY")
    # Diagnostics describe this emulator only, not real device or CPU-only timings.
    write("meminfo.txt", adb("shell", "dumpsys", "meminfo", PACKAGE))
    write("gfxinfo.txt", adb("shell", "dumpsys", "gfxinfo", PACKAGE))
    crashes = adb("logcat", "-b", "crash", "-d")
    assert PACKAGE not in crashes, "APP_CRASH"
    assert adb("shell", "pidof", PACKAGE).strip(), "APP_PROCESS_MISSING"
    result["assertions"]["noCrash"] = True
    result["status"] = "PASS"
finally:
    write("report.json", json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    # Collect evidence only after verifying the isolated CI emulator.
    if emulator_verified:
        try:
            with (OUT / "screen.png").open("wb") as fp:
                subprocess.run(["adb", "exec-out", "screencap", "-p"], stdout=fp, timeout=15, check=False)
            write("crash-log.txt", adb("logcat", "-b", "crash", "-d", check=False))
            write("startup-log.txt", adb("logcat", "-d", "-t", "1500", "ReactNativeJS:V", "ReactNative:V", "AndroidRuntime:E", "ActivityTaskManager:I", "*:S", check=False))
            write("activity-state.txt", adb("shell", "dumpsys", "activity", "activities", check=False))
        except (subprocess.SubprocessError, OSError):
            pass
