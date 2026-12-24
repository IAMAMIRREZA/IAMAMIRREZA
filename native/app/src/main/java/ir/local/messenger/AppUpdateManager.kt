package ir.local.messenger

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.net.Uri
import android.os.Build
import android.view.Gravity
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.core.content.FileProvider
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

object AppUpdateManager {

    private var activeJob: Job? = null
    private var updateBanner: View? = null
    var availableUpdate: UpdateInfo? = null

    data class UpdateInfo(
        val version: String,
        val versionCode: Int,
        val minSupportedVersionCode: Int,
        val forceUpdate: Boolean,
        val apkUrl: String,
        val whatsNew: String,
        val whatsNewEn: String = ""
    )

    fun check(activity: Activity, scope: CoroutineScope) {
        if (activity.isFinishing || activity.isDestroyed) return
        scope.launch {
            val info = withContext(Dispatchers.IO) { fetchUpdateInfo() } ?: return@launch
            val currentCode = BuildConfig.VERSION_CODE
            val hasNewVersion = currentCode < info.versionCode
            val isKillswitchActive = (info.forceUpdate && hasNewVersion) || currentCode < info.minSupportedVersionCode
            if (isKillswitchActive && !Store.superAdmin) {
                availableUpdate = info
                showForceUpdateDialog(activity, info, scope)
            } else if (hasNewVersion) {
                availableUpdate = info
                showUpdateBanner(activity, info, scope)
            }
        }
    }

    fun startDownloadAndInstall(activity: Activity, info: UpdateInfo, scope: CoroutineScope) {
        showForceUpdateDialog(activity, info, scope)
    }

    private fun showForceUpdateDialog(activity: Activity, info: UpdateInfo, scope: CoroutineScope) {
        val d = activity.resources.displayMetrics.density
        fun px(v: Float) = (v * d).toInt()

        val dialog = android.app.Dialog(activity, android.R.style.Theme_Black_NoTitleBar_Fullscreen).apply {
            requestWindowFeature(android.view.Window.FEATURE_NO_TITLE)
            setCancelable(false)
            setCanceledOnTouchOutside(false)
            setOnKeyListener { _, keyCode, _ ->
                keyCode == android.view.KeyEvent.KEYCODE_BACK
            }
        }

        val root = android.widget.LinearLayout(activity).apply {
            orientation = android.widget.LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(px(24f), px(28f), px(24f), px(28f))
            background = android.graphics.drawable.GradientDrawable().apply {
                cornerRadius = 24f * d
                setColor(Accent.col(activity, R.color.panel))
                setStroke(px(1f), Accent.col(activity, R.color.divider))
            }
        }
        Ui.reglass(root)
        Ui.paintAccent(root)

        val icon = ImageView(activity).apply {
            setImageResource(R.drawable.ic_download)
            setColorFilter(Ui.accent(activity))
            val size = px(56f)
            layoutParams = android.widget.LinearLayout.LayoutParams(size, size).apply {
                bottomMargin = px(16f)
            }
        }
        root.addView(icon)

        val isEn = Ui.locale(activity).language == "en"

        val title = TextView(activity).apply {
            text = if (isEn) "Update required" else "به‌روزرسانی اجباری"
            textSize = 20f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setTextColor(Accent.col(activity, R.color.text))
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, px(8f))
        }
        root.addView(title)

        val desc = TextView(activity).apply {
            text = if (isEn) "This version is no longer supported. Please update to version ${info.version} to continue using Messenger."
                   else "این نسخه از برنامه دیگر پشتیبانی نمی‌شود. لطفاً برای ادامه استفاده از پیام‌رسان، به نسخهٔ ${Presence.faNum(info.version)} به‌روزرسانی کنید."
            textSize = 14f
            setTextColor(Accent.col(activity, R.color.sub))
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, px(20f))
        }
        root.addView(desc)

        val btnBox = FrameLayout(activity).apply {
            layoutParams = android.widget.LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, px(48f))
            background = android.graphics.drawable.GradientDrawable().apply {
                cornerRadius = 24f * d
                setColor(Ui.accent(activity))
            }
            isClickable = true
            Ui.press(this)
        }

        val btnText = TextView(activity).apply {
            text = if (isEn) "Update now" else "به‌روزرسانی فوری"
            textSize = 15.5f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            layoutParams = FrameLayout.LayoutParams(-1, -1)
        }
        btnBox.addView(btnText)

        val spin = ProgressBar(activity).apply {
            isIndeterminate = true
            visibility = View.GONE
            val size = px(26f)
            layoutParams = FrameLayout.LayoutParams(size, size).apply { gravity = Gravity.CENTER }
        }
        btnBox.addView(spin)

        var downloading = false
        btnBox.setOnClickListener {
            if (downloading) return@setOnClickListener
            downloading = true
            btnText.visibility = View.GONE
            spin.visibility = View.VISIBLE

            scope.launch {
                val apkFile = withContext(Dispatchers.IO) {
                    downloadApk(activity, info.apkUrl) { percent ->
                        activity.runOnUiThread {
                            btnText.visibility = View.VISIBLE
                            btnText.text = if (isEn) "Downloading: $percent%" else "در حال دانلود: ${Presence.faNum(percent.toString())}٪"
                        }
                    }
                }
                downloading = false
                spin.visibility = View.GONE
                btnText.visibility = View.VISIBLE
                btnText.text = if (isEn) "Install update" else "نصب به‌روزرسانی"

                if (apkFile != null && apkFile.exists()) {
                    installApk(activity, apkFile)
                } else {
                    Toast.makeText(activity, if (isEn) "Download failed" else "دانلود ناموفق بود", Toast.LENGTH_SHORT).show()
                }
            }
        }
        root.addView(btnBox)

        dialog.setContentView(root)
        dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)
        dialog.window?.setLayout((activity.resources.displayMetrics.widthPixels * 0.88f).toInt(), ViewGroup.LayoutParams.WRAP_CONTENT)
        Glass.blurWindow(dialog.window)
        dialog.show()
    }

    private fun fetchUpdateInfo(): UpdateInfo? = try {
        val base = Api.abs("/api/app/update") ?: (Store.server.trimEnd('/') + "/api/app/update")
        val conn = URL(base).openConnection() as HttpURLConnection
        conn.connectTimeout = 8000
        conn.readTimeout = 8000
        conn.requestMethod = "GET"
        if (conn.responseCode in 200..299) {
            val text = conn.inputStream.bufferedReader().use { it.readText() }
            val o = JSONObject(text)
            UpdateInfo(
                version = o.optString("version", "14.0.28"),
                versionCode = o.optInt("versionCode", 14028),
                minSupportedVersionCode = o.optInt("minSupportedVersionCode", 14020),
                forceUpdate = o.optBoolean("forceUpdate", false),
                apkUrl = o.optString("apkUrl", "/dlist/messenger-native.apk"),
                whatsNew = o.optString("whatsNew", ""),
                whatsNewEn = o.optString("whatsNewEn", "")
            )
        } else null
    } catch (_: Exception) { null }

    private fun showUpdateBanner(activity: Activity, info: UpdateInfo, scope: CoroutineScope) {
        if (updateBanner != null) return
        val root = activity.findViewById<ViewGroup>(R.id.main_root) ?: return
        val d = activity.resources.displayMetrics.density
        fun px(v: Float) = (v * d).toInt()

        val card = LayoutInflater.from(activity).inflate(R.layout.banner_app_update, root, false)
        updateBanner = card
        Ui.reglass(card)
        Ui.paintAccent(card)

        val titleView = card.findViewById<TextView>(R.id.upd_title)
        val badgeView = card.findViewById<TextView>(R.id.upd_version_badge)
        val subView = card.findViewById<TextView>(R.id.upd_sub)
        val btn = card.findViewById<View>(R.id.upd_btn)
        val btnText = card.findViewById<TextView>(R.id.upd_btn_text)
        val spin = card.findViewById<ProgressBar>(R.id.upd_progress)
        val closeBtn = card.findViewById<View>(R.id.upd_close)

        val isEn = Ui.locale(activity).language == "en"
        val descText = if (isEn) {
            if (info.whatsNewEn.isNotBlank()) info.whatsNewEn else info.whatsNew
        } else {
            if (info.whatsNew.isNotBlank()) info.whatsNew else info.whatsNewEn
        }
        titleView.text = if (isEn) "New version available" else "نسخهٔ جدید پیام‌رسان"
        badgeView?.text = if (isEn) "Version ${info.version}" else "نسخهٔ ${Presence.faNum(info.version)}"
        subView.text = if (descText.isNotBlank()) descText else (if (isEn) "Tap update to install the latest features" else "برای دریافت ویژگی‌های جدید به‌روزرسانی کنید")
        btnText.text = if (isEn) "Update" else "به‌روزرسانی"

        if (info.forceUpdate) {
            closeBtn.visibility = View.GONE
        } else {
            closeBtn.setOnClickListener {
                dismissBanner(root, card)
            }
        }

        var downloading = false
        btn.setOnClickListener {
            if (downloading) return@setOnClickListener
            downloading = true
            btnText.visibility = View.GONE
            spin.visibility = View.VISIBLE

            activeJob = scope.launch {
                val apkFile = withContext(Dispatchers.IO) {
                    downloadApk(activity, info.apkUrl) { percent ->
                        activity.runOnUiThread {
                            btnText.visibility = View.VISIBLE
                            btnText.text = if (isEn) "$percent%" else "${Presence.faNum(percent.toString())}٪"
                        }
                    }
                }
                downloading = false
                spin.visibility = View.GONE
                btnText.visibility = View.VISIBLE
                btnText.text = if (isEn) "Install" else "نصب"

                if (apkFile != null && apkFile.exists()) {
                    installApk(activity, apkFile)
                } else {
                    Toast.makeText(activity, if (isEn) "Download failed" else "دانلود ناموفق بود", Toast.LENGTH_SHORT).show()
                }
            }
        }

        val lp = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            gravity = Gravity.BOTTOM
            bottomMargin = px(70f)
            leftMargin = px(12f)
            rightMargin = px(12f)
        }
        root.addView(card, lp)

        card.translationY = px(100f).toFloat()
        card.alpha = 0f
        card.animate().translationY(0f).alpha(1f).setDuration(280).setInterpolator(android.view.animation.DecelerateInterpolator()).start()
    }

    private fun dismissBanner(root: ViewGroup, card: View) {
        card.animate().translationY(card.height.toFloat() + 50f).alpha(0f).setDuration(220).withEndAction {
            root.removeView(card)
            updateBanner = null
        }.start()
    }

    private fun downloadApk(context: Context, relativeUrl: String, onProgress: (Int) -> Unit): File? = try {
        val fullUrl = Api.abs(relativeUrl) ?: (Store.server.trimEnd('/') + relativeUrl)
        val conn = URL(fullUrl).openConnection() as HttpURLConnection
        conn.connectTimeout = 15000
        conn.readTimeout = 60000
        conn.requestMethod = "GET"
        if (conn.responseCode !in 200..299) null
        else {
            val total = conn.contentLength.toLong()
            val dir = File(context.cacheDir, "apks").apply { mkdirs() }
            val apk = File(dir, "update.apk")
            if (apk.exists()) apk.delete()

            var downloaded = 0L
            conn.inputStream.use { input ->
                FileOutputStream(apk).use { output ->
                    val buffer = ByteArray(32 * 1024)
                    var read: Int
                    while (input.read(buffer).also { read = it } != -1) {
                        output.write(buffer, 0, read)
                        downloaded += read
                        if (total > 0) {
                            val pct = ((downloaded * 100) / total).toInt()
                            onProgress(pct)
                        }
                    }
                    output.flush()
                }
            }
            apk
        }
    } catch (_: Exception) { null }

    fun installApk(context: Context, apkFile: File) {
        try {
            val authority = context.packageName + ".media-files"
            val uri = FileProvider.getUriForFile(context, authority, apkFile)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION
            }
            context.startActivity(intent)
        } catch (e: Exception) {
            Toast.makeText(context, e.message ?: "Install error", Toast.LENGTH_LONG).show()
        }
    }
}
