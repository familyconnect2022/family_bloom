package expo.modules.familybloomoverlay

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import expo.modules.kotlin.exception.CodedException
import java.io.File
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout

@OptIn(UnstableApi::class)
internal class BloomVideoTranscoder(private val context: Context) {
  private data class Track(val format: MediaFormat, val start: Double) {
    val mime: String get() = format.getString(MediaFormat.KEY_MIME).orEmpty()
    val duration: Double get() = if (format.containsKey(MediaFormat.KEY_DURATION))
      format.getLong(MediaFormat.KEY_DURATION).toDouble() else 0.0
    fun integer(key: String): Int = runCatching { format.getInteger(key) }.getOrDefault(0)
  }

  private val main = Handler(Looper.getMainLooper())
  private var active: Pair<String, () -> Unit>? = null

  private fun fail(code: String) = CodedException(code, code, null)

  fun inspect(file: File): Map<String, Any> {
    val extractor = MediaExtractor()
    val retriever = MediaMetadataRetriever()
    try {
      extractor.setDataSource(file.absolutePath)
      retriever.setDataSource(file.absolutePath)
      val tracks = (0 until extractor.trackCount).map { index ->
        extractor.selectTrack(index)
        val track = Track(extractor.getTrackFormat(index), extractor.sampleTime.toDouble())
        extractor.unselectTrack(index)
        track
      }
      val v = tracks.firstOrNull { it.mime.startsWith("video/") } ?: throw fail("VIDEO_DECODE_FAILED")
      val audio = tracks.filter { it.mime.startsWith("audio/") }
      val a = audio.firstOrNull()
      val durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull() ?: 0.0
      val durationUs = v.duration.takeIf { it > 0 } ?: durationMs * 1000
      val rotation = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
      val rotated = rotation % 180 != 0
      val width = v.integer(if (rotated) MediaFormat.KEY_HEIGHT else MediaFormat.KEY_WIDTH)
      val height = v.integer(if (rotated) MediaFormat.KEY_WIDTH else MediaFormat.KEY_HEIGHT)
      val fps = v.integer(MediaFormat.KEY_FRAME_RATE).takeIf { it > 0 }?.toDouble()
        ?: if (Build.VERSION.SDK_INT >= 28 && durationUs > 0) {
          val count = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT)?.toIntOrNull() ?: 0
          count * 1_000_000.0 / durationUs
        } else 0.0
      return mapOf(
        "format" to (retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_MIMETYPE) ?: ""),
        "width" to width, "height" to height, "fps" to fps, "durationUs" to durationUs,
        "videoMime" to v.mime, "videoStartUs" to v.start,
        "audioMime" to (a?.mime ?: ""), "audioStartUs" to (a?.start ?: 0.0),
        "audioDurationUs" to (a?.duration ?: 0.0), "channels" to (a?.integer(MediaFormat.KEY_CHANNEL_COUNT) ?: 0),
        "audioTracks" to audio.size, "videoTracks" to tracks.count { it.mime.startsWith("video/") }
      )
    } catch (error: Exception) {
      if (error is CodedException) throw error
      throw fail("VIDEO_DECODE_FAILED")
    } finally {
      extractor.release()
      retriever.release()
    }
  }

  fun frame(file: File, timeUs: Long, width: Int, height: Int): Bitmap {
    if (Build.VERSION.SDK_INT < 27) throw fail("VIDEO_SAMPLE_FAILED")
    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(file.absolutePath)
      val frame = retriever.getScaledFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST, width, height)
        ?: throw fail("VIDEO_SAMPLE_FAILED")
      return Bitmap.createScaledBitmap(frame, width, height, true).also { if (it !== frame) frame.recycle() }
    } finally {
      retriever.release()
    }
  }

  fun cancel(output: String) {
    main.post { if (active?.first == output) active?.second?.invoke() }
  }

  suspend fun transcode(file: File, output: File, width: Int, height: Int, bitrate: Int) = withContext(Dispatchers.Main) {
    require(width in 2..3840 && height in 2..3840 && bitrate in 280_000..50_000_000)
    if (active != null) throw fail("VIDEO_PROCESSING_BUSY")
    val outputUri = Uri.fromFile(output).toString()
    withTimeout(90_000) {
      suspendCancellableCoroutine<Unit> { continuation ->
        val encoder = DefaultEncoderFactory.Builder(context).setRequestedVideoEncoderSettings(
          VideoEncoderSettings.Builder().setBitrate(bitrate).build()
        ).build()
        val transformer = Transformer.Builder(context)
          .setVideoMimeType(MimeTypes.VIDEO_H264)
          .setAudioMimeType(MimeTypes.AUDIO_AAC)
          .setEncoderFactory(encoder)
          .addListener(object : Transformer.Listener {
            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
              active = null
              if (continuation.isActive) continuation.resume(Unit)
            }

            override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
              active = null
              if (continuation.isActive) continuation.resumeWithException(fail("VIDEO_OPTIMIZE_FAILED"))
            }
          }).build()
        val cancel = {
          if (active?.first == outputUri) {
            active = null
            transformer.cancel()
            if (continuation.isActive) continuation.resumeWithException(fail("VIDEO_OPTIMIZE_CANCELLED"))
          }
        }
        active = outputUri to cancel
        continuation.invokeOnCancellation { main.post { cancel() } }
        val item = EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(file)))
          .setEffects(Effects(emptyList(), listOf(Presentation.createForWidthAndHeight(width, height, Presentation.LAYOUT_SCALE_TO_FIT))))
          .build()
        try {
          transformer.start(item, output.absolutePath)
        } catch (_: Exception) {
          active = null
          if (continuation.isActive) continuation.resumeWithException(fail("VIDEO_OPTIMIZE_FAILED"))
        }
      }
    }
  }
}
