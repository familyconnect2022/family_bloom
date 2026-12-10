"""CI-only offline APK startup smoke, not authenticated E2E or device benchmark."""
import json
import os
import pathlib
import re
import subprocess
import time
import xml.etree.ElementTree as ET

PACKAGE = "com.familybloom.android"
OUT = pathlib.Path("bloom-emulator-results")
OUT.mkdir(exist_ok=True)
result = {"schemaVersion": 1, "caseId": "AW-T01", "platform": "android", "runtime": "android-emulator", "fixtureId": "apk-startup-offline-v1", "sourceSha": os.environ.get("BLOOM_CI_SOURCE_SHA") or os.environ.get("GITHUB_SHA"), "status": "FAIL", "assertions": {}, "metrics": {"loginScreenMs": None, "ThisTimeMs": None, "TotalTimeMs": None, "WaitTimeMs": None}}
def adb(*args, timeout=30, check=True):
    return subprocess.run(["adb", *args], timeout=timeout, check=check, capture_output=True).stdout.decode("utf-8", "replace")
def write(name, content):
    (OUT / name).write_text(content, encoding="utf-8")
def ui():
    adb("shell", "uiautomator", "dump", "/sdcard/bloom-ci-ui.xml", timeout=20)
    return adb("shell", "cat", "/sdcard/bloom-ci-ui.xml")
try:
    assert os.environ.get("CI") == "true" and (os.environ.get("GITHUB_ACTIONS") == "true" or os.environ.get("CIRCLECI") == "true"), "CI_ONLY"
    assert re.fullmatch(r"[0-9a-f]{40}", result["sourceSha"] or ""), "SOURCE_SHA_REQUIRED"
    assert adb("shell", "getprop", "ro.kernel.qemu").strip() == "1", "EMULATOR_ONLY"
    apk = os.environ["BLOOM_SMOKE_APK"]
    assert pathlib.Path(apk).is_file()
    # Fresh synthetic app only. No credentials or real family data.
    adb("shell", "cmd", "connectivity", "airplane-mode", "enable")
    adb("shell", "svc", "wifi", "disable")
    adb("shell", "svc", "data", "disable")
    assert adb("shell", "settings", "get", "global", "airplane_mode_on").strip() == "1"
    adb("install", apk, timeout=120)
    adb("shell", "am", "force-stop", PACKAGE)
    adb("logcat", "-b", "crash", "-c")
    start = time.monotonic()
    launch = adb("shell", "am", "start", "-W", "-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER", "-p", PACKAGE, timeout=60)
    write("am-start.txt", launch)
    assert "Status: ok" in launch, "APK_LAUNCH_FAILED"
    for field in ("ThisTime", "TotalTime", "WaitTime"):
        match = re.search(rf"^{field}:\s*(\d+)", launch, re.M)
        if match:
            result["metrics"][field + "Ms"] = int(match.group(1))
    deadline = time.monotonic() + 90
    while time.monotonic() < deadline:
        try:
            xml = ui()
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
except Exception as exc:
    # Keep shared report schema; the traceback is available separately in CI.
    # Fixed messages only; do not export arbitrary exception strings.
    raise
finally:
    write("report.json", json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    # Best effort evidence from isolated emulator, including failures.
    try:
        with (OUT / "screen.png").open("wb") as fp:
            subprocess.run(["adb", "exec-out", "screencap", "-p"], stdout=fp, timeout=15, check=False)
        write("crash-log.txt", adb("logcat", "-b", "crash", "-d", check=False))
    except (subprocess.SubprocessError, OSError):
        pass
