package expo.modules.familybloomoverlay

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import android.os.Process
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject

/** App-private diagnostics. The JS layer gates access on verified Firebase developer identity.
 * Android exit history is queried only for a previously marked developer process.
 * No exception message, raw OS trace, article data, or account ID is exported.
 */
class BloomCrashJournalModule : Module() {
  private val lock = Any()
  private var activeOwner: String? = null
  private fun context(): Context = requireNotNull(appContext.reactContext).applicationContext
  private fun prefs() = context().getSharedPreferences("bloom_developer_crash_v1", Context.MODE_PRIVATE)
  private fun records(owner: String): JSONArray = try {
    JSONArray(prefs().getString("rows:$owner", "[]") ?: "[]")
  } catch (_: Exception) { JSONArray() }

  private fun add(owner: String, row: JSONObject): Boolean {
    val old = records(owner)
    val next = JSONArray()
    for (i in maxOf(0, old.length() - 29) until old.length()) next.put(old.optJSONObject(i))
    next.put(row)
    return prefs().edit().putString("rows:$owner", next.toString()).commit()
  }

  private fun recoverExit(owner: String) {
    val p = prefs()
    val pid = p.getInt("pid", -1)
    val started = p.getLong("started", 0L)
    if (Build.VERSION.SDK_INT < 30 || pid <= 0 || pid == Process.myPid() || p.getString("owner", null) != owner) return
    val ctx = context()
    val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return
    val exit = am.getHistoricalProcessExitReasons(ctx.packageName, pid, 8)
      .filter { it.timestamp >= started && it.processName == ctx.applicationInfo.processName }
      .maxByOrNull { it.timestamp } ?: return
    val kind = when (exit.reason) {
      ApplicationExitInfo.REASON_CRASH -> "ANDROID_JAVA_CRASH"
      ApplicationExitInfo.REASON_CRASH_NATIVE -> "ANDROID_NATIVE_CRASH"
      ApplicationExitInfo.REASON_ANR -> "ANDROID_ANR"
      ApplicationExitInfo.REASON_LOW_MEMORY -> "ANDROID_LOW_MEMORY"
      else -> return
    }
    val id = "os-" + exit.timestamp + "-" + pid
    val previous = records(owner)
    for (i in 0 until previous.length()) if (previous.optJSONObject(i)?.optString("id") == id) return
    val at = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.US).apply {
      timeZone = java.util.TimeZone.getTimeZone("UTC")
    }.format(java.util.Date(exit.timestamp))
    add(owner, JSONObject().put("id", id).put("at", at).put("kind", kind)
      .put("context", "android_process_exit").put("fatal", true)
      .put("version", p.getString("version", "unknown")).put("platform", "android")
      .put("os", Build.VERSION.SDK_INT.toString()).put("reason", exit.reason))
  }

  override fun definition() = ModuleDefinition {
    Name("BloomCrashJournal")
    Function("supportsExitInfo") { Build.VERSION.SDK_INT >= 30 }
    Function("setScope") { owner: String?, version: String ->
      synchronized(lock) {
        val p = prefs()
        if (owner.isNullOrBlank()) {
          activeOwner = null
          // Do not erase a previous process marker before Firebase restores auth.
          if (p.getInt("pid", -1) == Process.myPid()) p.edit().remove("owner").remove("pid").remove("started").remove("version").commit()
        } else {
          try { recoverExit(owner) } catch (_: Exception) { /* OS history is best effort */ }
          activeOwner = owner
          if (p.getInt("pid", -1) != Process.myPid() || p.getString("owner", null) != owner) {
            p.edit().putString("owner", owner).putInt("pid", Process.myPid())
              .putLong("started", System.currentTimeMillis()).putString("version", version.take(40)).commit()
          }
        }
        Unit
      }
    }
    Function("append") { owner: String, value: String ->
      synchronized(lock) {
        if (owner != activeOwner || value.length > 8192) false
        else try { add(owner, JSONObject(value)) } catch (_: Exception) { false }
      }
    }
    Function("read") { owner: String ->
      synchronized(lock) { if (owner == activeOwner) records(owner).toString() else "[]" }
    }
    Function("clear") { owner: String ->
      synchronized(lock) { if (owner == activeOwner) prefs().edit().remove("rows:$owner").commit(); Unit }
    }
  }
}
