package expo.modules.familybloomoverlay

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.util.Base64
import androidx.exifinterface.media.ExifInterface
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.InputStream
import java.security.MessageDigest
import kotlin.math.max
import kotlin.math.roundToInt

class BloomMediaModule : Module() {
  private data class Shape(val width: Int, val height: Int, val mime: String)
  private val context get() = requireNotNull(appContext.reactContext).applicationContext
  private val directory get() = File(context.cacheDir, "bloom-adaptive-media").apply { mkdirs() }
  private val video by lazy { BloomVideoTranscoder(context) }
  private var cleaned = false
  private val maxPixels = 60_000_000L
  private val workingPixels = 9_000_000L

  private fun fail(code: String): Nothing = throw CodedException(code, code, null)

  private fun temporary(suffix: String) = File.createTempFile("bloom-", suffix, directory)
  private fun uri(file: File) = Uri.fromFile(file).toString()

  private fun cacheFile(uri: String): File {
    val parsed = Uri.parse(uri)
    if (parsed.scheme != "file") fail("IMAGE_READ_FAILED")
    val file = File(parsed.path ?: fail("IMAGE_READ_FAILED")).canonicalFile
    if (file.parentFile != directory.canonicalFile || !file.isFile) fail("IMAGE_READ_FAILED")
    return file
  }

  private fun hash(input: InputStream): String = input.use {
    val digest = MessageDigest.getInstance("SHA-256")
    val buffer = ByteArray(64 * 1024)
    while (true) {
      val length = it.read(buffer)
      if (length < 0) break
      digest.update(buffer, 0, length)
    }
    digest.digest().joinToString("") { byte -> "%02x".format(byte) }
  }

  private fun stage(source: String, limit: Int): Map<String, Any> {
    val parsed = Uri.parse(source)
    if (parsed.scheme !in listOf("content", "file") || limit !in 1..104_857_600) fail("IMAGE_READ_FAILED")
    if (!cleaned) {
      cleaned = true
      val cutoff = System.currentTimeMillis() - 48L * 60L * 60L * 1000L
      directory.listFiles()?.filter { it.name.startsWith("bloom-") && it.lastModified() < cutoff }?.forEach { it.delete() }
    }
    val file = temporary(".source")
    try {
      val openStarted = SystemClock.elapsedRealtime()
      val descriptor = context.contentResolver.openAssetFileDescriptor(parsed, "r") ?: fail("IMAGE_READ_FAILED")
      val providerMs = SystemClock.elapsedRealtime() - openStarted
      val readStarted = SystemClock.elapsedRealtime()
      val digest = MessageDigest.getInstance("SHA-256")
      var received = 0
      descriptor.use { asset ->
        val expected = asset.length
        if (expected > limit) fail("IMAGE_FILE_LIMIT")
        asset.createInputStream().use { input ->
          file.outputStream().use { output ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
              val length = input.read(buffer)
              if (length < 0) break
              received += length
              if (received > limit) fail("IMAGE_FILE_LIMIT")
              digest.update(buffer, 0, length)
              output.write(buffer, 0, length)
            }
          }
        }
        if (expected > 0 && received.toLong() != expected) fail("IMAGE_READ_INCOMPLETE")
      }
      if (received == 0) fail("IMAGE_EMPTY")
      val readMs = SystemClock.elapsedRealtime() - readStarted
      return mapOf(
        "uri" to uri(file), "bytes" to received, "providerMs" to providerMs, "readMs" to readMs,
        "sha256" to digest.digest().joinToString("") { "%02x".format(it) }
      )
    } catch (error: Exception) {
      file.delete()
      if (error is CodedException) throw error
      fail("IMAGE_READ_FAILED")
    }
  }

  private fun oriented(file: File, bitmap: Bitmap): Bitmap {
    val exif = runCatching { ExifInterface(file.absolutePath) }.getOrNull() ?: return bitmap
    val rotation = exif.rotationDegrees
    if (rotation == 0 && !exif.isFlipped) return bitmap
    val matrix = Matrix().apply {
      if (exif.isFlipped) postScale(-1f, 1f)
      postRotate(rotation.toFloat())
    }
    return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
      .also { if (it !== bitmap) bitmap.recycle() }
  }

  private fun legacyShape(file: File): Shape {
    val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file.absolutePath, options)
    if (options.outWidth <= 0 || options.outHeight <= 0) fail("IMAGE_DECODE_FAILED")
    val rotate = runCatching { ExifInterface(file.absolutePath).rotationDegrees }.getOrDefault(0)
    val mime = options.outMimeType ?: fail("IMAGE_UNSUPPORTED_FORMAT")
    return if (rotate % 180 != 0) Shape(options.outHeight, options.outWidth, mime)
      else Shape(options.outWidth, options.outHeight, mime)
  }

  private fun shape(file: File): Shape {
    val result = if (Build.VERSION.SDK_INT >= 28) {
      var info: Shape? = null
      ImageDecoder.decodeBitmap(ImageDecoder.createSource(file)) { decoder, header, _ ->
        if (header.size.width.toLong() * header.size.height > maxPixels) fail("IMAGE_DIMENSIONS_INVALID")
        info = Shape(header.size.width, header.size.height, header.mimeType)
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        decoder.setTargetSize(1, 1)
      }.recycle()
      info ?: fail("IMAGE_DECODE_FAILED")
    } else legacyShape(file)
    if (result.width < 1 || result.height < 1 || result.width.toLong() * result.height > maxPixels)
      fail("IMAGE_DIMENSIONS_INVALID")
    return result
  }

  private fun bitmap(file: File, width: Int, height: Int): Bitmap {
    if (width < 1 || height < 1 || width.toLong() * height > workingPixels) fail("IMAGE_DIMENSIONS_INVALID")
    if (Build.VERSION.SDK_INT >= 28) {
      return ImageDecoder.decodeBitmap(ImageDecoder.createSource(file)) { decoder, info, _ ->
        if (info.size.width.toLong() * info.size.height > maxPixels) fail("IMAGE_DIMENSIONS_INVALID")
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
        decoder.setTargetSize(width, height)
      }
    }
    val info = legacyShape(file)
    if (info.width.toLong() * info.height > maxPixels) fail("IMAGE_DIMENSIONS_INVALID")
    var divisor = 1
    while (info.width.toLong() * info.height / (divisor * divisor) > workingPixels ||
      (info.width / (divisor * 2) >= width && info.height / (divisor * 2) >= height)) divisor *= 2
    val options = BitmapFactory.Options().apply {
      inSampleSize = divisor
      inPreferredConfig = Bitmap.Config.ARGB_8888
      if (Build.VERSION.SDK_INT >= 26) inPreferredColorSpace = ColorSpace.get(ColorSpace.Named.SRGB)
    }
    val decoded = oriented(file, BitmapFactory.decodeFile(file.absolutePath, options) ?: fail("IMAGE_DECODE_FAILED"))
    return Bitmap.createScaledBitmap(decoded, width, height, true)
      .also { if (it !== decoded) decoded.recycle() }
  }

  private fun rgba(file: File, width: Int, height: Int, area: Boolean): String {
    if (width !in 1..448 || height !in 1..448) fail("IMAGE_DIMENSIONS_INVALID")
    val factor = if (area) 4 else 1
    val stride = width * factor
    val bitmap = bitmap(file, stride, height * factor)
    return try { rgbaBitmap(bitmap, width, height, factor) } finally { bitmap.recycle() }
  }

  private fun rgbaBitmap(bitmap: Bitmap, width: Int, height: Int, factor: Int): String {
    val stride = width * factor
    val scan = IntArray(stride * factor)
    val result = ByteArray(width * height * 4)
    for (y in 0 until height) {
      bitmap.getPixels(scan, 0, stride, 0, y * factor, stride, factor)
      for (x in 0 until width) {
        var red = 0
        var green = 0
        var blue = 0
        var alpha = 0
        for (row in 0 until factor) for (column in 0 until factor) {
          val pixel = scan[row * stride + x * factor + column]
          red += Color.red(pixel)
          green += Color.green(pixel)
          blue += Color.blue(pixel)
          alpha += Color.alpha(pixel)
        }
        val index = (y * width + x) * 4
        val count = factor * factor
        result[index] = ((red + count / 2) / count).toByte()
        result[index + 1] = ((green + count / 2) / count).toByte()
        result[index + 2] = ((blue + count / 2) / count).toByte()
        result[index + 3] = ((alpha + count / 2) / count).toByte()
      }
    }
    return Base64.encodeToString(result, Base64.NO_WRAP)
  }


  @Suppress("DEPRECATION")
  private fun encode(file: File, srcWidth: Int, srcHeight: Int, longEdge: Int, format: String, quality: Int): Map<String, Any> {
    if (longEdge < 1 || quality !in 0..100) fail("IMAGE_OPTIMIZE_FAILED")
    val scale = minOf(1.0, longEdge.toDouble() / max(srcWidth, srcHeight))
    val width = maxOf(1, (srcWidth * scale).roundToInt())
    val height = maxOf(1, (srcHeight * scale).roundToInt())
    val (codec, extension) = when (format) {
      "image/jpeg" -> Bitmap.CompressFormat.JPEG to ".jpg"
      "image/png" -> Bitmap.CompressFormat.PNG to ".png"
      "image/webp" -> (if (Build.VERSION.SDK_INT >= 30)
        Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.WEBP) to ".webp"
      else -> fail("IMAGE_UNSUPPORTED_FORMAT")
    }
    val bitmap = bitmap(file, width, height)
    val target = temporary(extension)
    try {
      if (!target.outputStream().use { bitmap.compress(codec, quality, it) } || target.length() < 1)
        fail("IMAGE_OPTIMIZE_FAILED")
      return mapOf("uri" to uri(target), "bytes" to target.length(), "width" to width, "height" to height, "format" to format)
    } catch (error: Exception) {
      target.delete()
      throw error
    } finally {
      bitmap.recycle()
    }
  }

  private fun videoFrame(file: File, timeUs: Long, width: Int, height: Int): String {
    if (width !in 2..256 || height !in 2..256) fail("VIDEO_SAMPLE_FAILED")
    val frame = video.frame(file, timeUs, width, height)
    return try { rgbaBitmap(frame, width, height, 1) } finally { frame.recycle() }
  }

  override fun definition() = ModuleDefinition {
    Name("BloomMedia")
    AsyncFunction("stage") { source: String, limit: Int -> stage(source, limit) }
    AsyncFunction("inspectImage") { source: String ->
      val shape = try { shape(cacheFile(source)) } catch (error: Exception) {
        if (error is CodedException) throw error
        fail("IMAGE_DECODE_FAILED")
      }
      mapOf("width" to shape.width, "height" to shape.height, "format" to shape.mime)
    }
    AsyncFunction("sampleImage") { source: String, width: Int, height: Int, area: Boolean ->
      rgba(cacheFile(source), width, height, area)
    }
    AsyncFunction("encodeImage") { source: String, width: Int, height: Int, longEdge: Int, format: String, quality: Int ->
      encode(cacheFile(source), width, height, longEdge, format, quality)
    }
    AsyncFunction("inspectVideo") { source: String -> video.inspect(cacheFile(source)) }
    AsyncFunction("sampleVideoFrame") { source: String, timeUs: Double, width: Int, height: Int ->
      videoFrame(cacheFile(source), timeUs.toLong(), width, height)
    }
    AsyncFunction("transcodeVideo") Coroutine {
        source: String, output: String, width: Int, height: Int, bitrate: Int ->
      video.transcode(cacheFile(source), cacheFile(output), width, height, bitrate)
    }
    Function("cancelVideo") { output: String -> video.cancel(output) }
    AsyncFunction("hashFile") { source: String -> hash(cacheFile(source).inputStream()) }
    AsyncFunction("temporaryFile") { suffix: String ->
      if (!Regex("\\.[a-z]{1,5}").matches(suffix)) fail("IMAGE_READ_FAILED")
      uri(temporary(suffix))
    }
    AsyncFunction("removeFile") { source: String -> cacheFile(source).delete() }
  }
}
