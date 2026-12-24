package ir.local.messenger

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.animation.AccelerateDecelerateInterpolator
import android.view.animation.DecelerateInterpolator
import android.view.animation.LinearInterpolator
import android.view.animation.OvershootInterpolator
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import android.widget.VideoView
import org.json.JSONObject
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class StoryViewerActivity : AppCompatActivity() {

    companion object {
        var activeGroups: List<UserStoryGroup>? = null

        private var sourceView = java.lang.ref.WeakReference<View>(null)
        fun launch(activity: Activity, groupIdx: Int = 0, storyIdx: Int = 0, anchor: View? = null) {
            sourceView = java.lang.ref.WeakReference(anchor)
            val i = Intent(activity, StoryViewerActivity::class.java).apply {
                putExtra("groupIdx", groupIdx)
                putExtra("storyIdx", storyIdx)
                if (anchor != null && anchor.isAttachedToWindow && anchor.width > 0 && anchor.height > 0) {
                    val loc = IntArray(2); anchor.getLocationOnScreen(loc)
                    putExtra("morphX", loc[0]); putExtra("morphY", loc[1])
                    putExtra("morphW", anchor.width); putExtra("morphH", anchor.height)
                }
            }
            activity.startActivity(i)
            activity.overridePendingTransition(0, 0)
        }
    }

    private lateinit var root: FrameLayout
    private lateinit var mediaContainer: FrameLayout
    private lateinit var image: ImageView
    private lateinit var video: VideoView
    private lateinit var spinner: ProgressBar
    private lateinit var topOverlay: LinearLayout
    private lateinit var bottomOverlay: LinearLayout
    private lateinit var segmentsBox: LinearLayout
    private lateinit var avatar: TextView
    private lateinit var authorName: TextView
    private lateinit var timeView: TextView
    private lateinit var caption: TextView
    private lateinit var speedBtn: TextView
    private lateinit var doubleTapHeart: ImageView

    // Bottom Rows
    private lateinit var viewerControls: LinearLayout
    private lateinit var authorControls: LinearLayout
    private lateinit var replyInput: EditText
    private lateinit var likeBtn: ImageView
    private lateinit var viewsPill: LinearLayout
    private lateinit var viewsCount: TextView
    private lateinit var likesCount: TextView
    private lateinit var deleteBtn: ImageButton
    private lateinit var authorShareBtn: ImageButton

    private var morphAnimator: ValueAnimator? = null
    private var dismissing = false
    private var morphRadius = 0f
    private var groupIndex = 0
    private var storyIndex = 0
    private val groups = ArrayList<UserStoryGroup>()

    private var progressAnimator: ValueAnimator? = null
    private var progressPaused = false
    private var mediaPlayer: MediaPlayer? = null
    private var currentSpeed = 1.0f
    private var currentDuration = 5000L

    private lateinit var scaleDetector: ScaleGestureDetector
    private var scaleFactor = 1.0f
    private var isHolding = false
    private val holdHandler = Handler(Looper.getMainLooper())
    private var holdRunnable: Runnable? = null
    private var lastTapTime = 0L

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
        setContentView(R.layout.activity_story_viewer)

        root = findViewById(R.id.story_root)
        mediaContainer = findViewById(R.id.story_media_container)
        image = findViewById(R.id.story_image)
        video = findViewById(R.id.story_video)
        spinner = findViewById(R.id.story_progress_spinner)
        topOverlay = findViewById(R.id.story_top_overlay)
        bottomOverlay = findViewById(R.id.story_bottom_overlay)
        segmentsBox = findViewById(R.id.story_segments_box)
        avatar = findViewById(R.id.story_avatar)
        authorName = findViewById(R.id.story_author_name)
        timeView = findViewById(R.id.story_time)
        caption = findViewById(R.id.story_caption)
        speedBtn = findViewById(R.id.story_speed_btn)
        doubleTapHeart = findViewById(R.id.story_double_tap_heart)

        viewerControls = findViewById(R.id.story_viewer_controls)
        authorControls = findViewById(R.id.story_author_controls)
        replyInput = findViewById(R.id.story_reply_input)
        likeBtn = findViewById(R.id.story_like_btn)
        viewsPill = findViewById(R.id.story_views_pill)
        viewsCount = findViewById(R.id.story_views_count)
        likesCount = findViewById(R.id.story_likes_count)
        deleteBtn = findViewById(R.id.story_delete_btn)
        authorShareBtn = findViewById(R.id.story_author_share_btn)
        val sendBtn = findViewById<ImageButton>(R.id.story_send_btn)

        // Handle keyboard insets to smoothly lift reply box above keyboard
        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val ime = insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.ime()).bottom
            val nav = insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.navigationBars()).bottom
            val shift = if (ime > 0) ime else nav
            bottomOverlay.translationY = -shift.toFloat()
            insets
        }

        groupIndex = intent.getIntExtra("groupIdx", 0)
        storyIndex = intent.getIntExtra("storyIdx", 0)

        activeGroups?.let {
            groups.clear()
            groups.addAll(it)
        }

        if (groups.isEmpty()) {
            finish()
            return
        }

        findViewById<View>(R.id.story_close_btn).setOnClickListener { finishWithDismiss() }
        findViewById<View>(R.id.story_menu_btn).setOnClickListener { showStoryMenu() }
        findViewById<View>(R.id.story_share_btn).setOnClickListener { shareStory() }
        authorShareBtn.setOnClickListener { shareStory() }
        Ui.press(findViewById(R.id.story_close_btn), findViewById(R.id.story_menu_btn),
            findViewById(R.id.story_add_btn), findViewById(R.id.story_share_btn),
            sendBtn, likeBtn, deleteBtn, authorShareBtn)

        setupPinchZoom()
        setupSpeedControls()
        setupReplyAndLike()

        // Wait for measured bounds; before that avoid a flash of the full-screen viewer.
        if (Ui.animationsEnabled && (Build.VERSION.SDK_INT < 26 || ValueAnimator.areAnimatorsEnabled())) {
            root.alpha = 0f
            root.post { if (!isFinishing && !dismissing) animateStoryMorph(false) }
        }

        renderCurrentStory()
    }

    private fun setupPinchZoom() {
        scaleDetector = ScaleGestureDetector(this, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScaleBegin(detector: ScaleGestureDetector): Boolean {
                pauseStory()
                return true
            }

            override fun onScale(detector: ScaleGestureDetector): Boolean {
                scaleFactor *= detector.scaleFactor
                scaleFactor = scaleFactor.coerceIn(1.0f, 4.0f)
                mediaContainer.scaleX = scaleFactor
                mediaContainer.scaleY = scaleFactor
                return true
            }

            override fun onScaleEnd(detector: ScaleGestureDetector) {
                if (scaleFactor <= 1.05f) {
                    mediaContainer.animate().scaleX(1.0f).scaleY(1.0f).setDuration(200L).start()
                    scaleFactor = 1.0f
                    resumeStory()
                }
            }
        })
    }

    private fun setupSpeedControls() {
        val speeds = listOf(1.0f, 1.5f, 2.0f, 0.5f)
        speedBtn.setOnClickListener {
            var curIdx = speeds.indexOf(currentSpeed)
            curIdx = (curIdx + 1) % speeds.size
            currentSpeed = speeds[curIdx]
            speedBtn.text = "${currentSpeed}x"
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && mediaPlayer != null) {
                try {
                    mediaPlayer?.playbackParams = mediaPlayer!!.playbackParams.apply { speed = currentSpeed }
                } catch (_: Exception) {}
            }
        }
    }

    private fun setupReplyAndLike() {
        val sendBtn = findViewById<ImageButton>(R.id.story_send_btn)
        val shareBtn = findViewById<View>(R.id.story_share_btn)

        fun doSendReply() {
            val txt = replyInput.text.toString().trim()
            if (txt.isNotBlank()) {
                val story = currentStory() ?: return
                replyInput.text.clear()
                replyInput.clearFocus()
                resumeStory()
                val imm = getSystemService(android.content.Context.INPUT_METHOD_SERVICE) as? android.view.inputmethod.InputMethodManager
                imm?.hideSoftInputFromWindow(replyInput.windowToken, 0)
                val isEn = Ui.locale(this).language == "en"
                Toast.makeText(this, if (isEn) "Reply sent" else "پاسخ ارسال شد", Toast.LENGTH_SHORT).show()
                lifecycleScope.launch(Dispatchers.IO) {
                    try {
                        val d = Api.privateChat(story.userId)
                        val cid = d.optString("id")
                        if (cid.isNotBlank()) {
                            val sr = JSONObject().apply {
                                put("storyId", story.id)
                                put("userId", story.userId)
                                put("userName", story.userName)
                                put("mediaUrl", story.mediaUrl)
                                put("mediaKind", story.mediaKind)
                                put("caption", story.caption)
                            }
                            Api.send(cid, txt, storyReply = sr)
                        }
                    } catch (_: Exception) {}
                }
            }
        }

        replyInput.addTextChangedListener(object : android.text.TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                val hasText = !s.isNullOrBlank()
                sendBtn?.visibility = if (hasText) View.VISIBLE else View.GONE
                likeBtn.visibility = if (hasText) View.GONE else View.VISIBLE
                shareBtn?.visibility = if (hasText) View.GONE else View.VISIBLE
            }
            override fun afterTextChanged(s: android.text.Editable?) {}
        })

        sendBtn?.setOnClickListener { doSendReply() }

        replyInput.setOnFocusChangeListener { _, hasFocus ->
            if (hasFocus) pauseStory(hideOverlays = false) else resumeStory()
        }

        likeBtn.setOnClickListener {
            val story = currentStory() ?: return@setOnClickListener
            story.isLiked = !story.isLiked
            story.likesCount += if (story.isLiked) 1 else -1
            updateLikeUi(story.isLiked)
            if (story.isLiked) {
                popLikeButton()
            }
            lifecycleScope.launch(Dispatchers.IO) {
                try { Api.likeStory(story.id) } catch (_: Exception) {}
            }
        }

        viewsPill.setOnClickListener {
            val story = currentStory() ?: return@setOnClickListener
            showViewersSheet(story)
        }

        deleteBtn.setOnClickListener {
            val story = currentStory() ?: return@setOnClickListener
            confirmDeleteStory(story)
        }

        replyInput.setOnEditorActionListener { _, _, _ ->
            doSendReply()
            true
        }
    }

    private fun popLikeButton() {
        likeBtn.animate().scaleX(1.4f).scaleY(1.4f).setDuration(160L).withEndAction {
            likeBtn.animate().scaleX(1.0f).scaleY(1.0f).setDuration(160L).start()
        }.start()
    }

    private fun showDoubleTapHeart() {
        doubleTapHeart.visibility = View.VISIBLE
        doubleTapHeart.scaleX = 0f
        doubleTapHeart.scaleY = 0f
        doubleTapHeart.alpha = 0.9f
        doubleTapHeart.animate()
            .scaleX(1.25f)
            .scaleY(1.25f)
            .setInterpolator(OvershootInterpolator(2.5f))
            .setDuration(320L)
            .withEndAction {
                doubleTapHeart.animate()
                    .scaleX(1.6f)
                    .scaleY(1.6f)
                    .alpha(0f)
                    .setDuration(240L)
                    .withEndAction {
                        doubleTapHeart.visibility = View.GONE
                    }
                    .start()
            }
            .start()
    }

    private fun storyTimeAgo(ts: Long): String {
        if (ts <= 0L) return ""
        val diff = Math.max(0L, System.currentTimeMillis() - ts)
        val mins = (diff / 60000L).toInt()
        val hours = (diff / 3600000L).toInt()
        val days = (diff / 86400000L).toInt()
        val isEn = Ui.locale(this).language == "en"
        return when {
            mins < 1 -> if (isEn) "just now" else "همین حالا"
            mins < 60 -> if (isEn) "${mins}m ago" else "${Presence.faNum(mins.toString())} دقیقه پیش"
            hours < 24 -> if (isEn) "${hours}h ago" else "${Presence.faNum(hours.toString())} ساعت پیش"
            else -> if (isEn) "${days}d ago" else "${Presence.faNum(days.toString())} روز پیش"
        }
    }

    private fun currentGroup(): UserStoryGroup? = groups.getOrNull(groupIndex)
    private fun currentStory(): StoryItem? = currentGroup()?.stories?.getOrNull(storyIndex)

    private fun renderCurrentStory() {
        progressAnimator?.removeAllListeners()
        progressAnimator?.cancel()
        progressAnimator = null
        mediaPlayer = null

        val group = currentGroup() ?: run { finish(); return }
        val story = currentStory() ?: run { nextStory(); return }

        // Mark as viewed on server
        if (!story.isViewed) {
            story.isViewed = true
            group.hasUnread = group.stories.any { !it.isViewed }
            lifecycleScope.launch(Dispatchers.IO) {
                try { Api.viewStory(story.id) } catch (_: Exception) {}
            }
        }

        authorName.text = story.userName
        timeView.text = storyTimeAgo(story.createdAt)
        avatar.text = story.userName.trim().take(1).uppercase()
        Ui.avatarPaint(avatar, story.userId)
        Media.avatarInto(avatar, story.userAvatar, story.userName.take(1))

        if (story.caption.isNotBlank()) {
            caption.text = story.caption
            caption.visibility = View.VISIBLE
        } else {
            caption.visibility = View.GONE
        }

        updateLikeUi(story.isLiked)
        buildSegmentBars(group.stories.size, storyIndex)

        val isMine = story.userId == Store.userId
        findViewById<View>(R.id.story_add_btn).apply {
            visibility = if (isMine) View.VISIBLE else View.GONE
            setOnClickListener {
                startActivity(Intent(this@StoryViewerActivity, CreateStoryActivity::class.java))
            }
        }
        if (isMine) {
            viewerControls.visibility = View.GONE
            authorControls.visibility = View.VISIBLE
            viewsCount.text = Presence.faNum(story.viewsCount.toString())
            likesCount.text = Presence.faNum(story.likesCount.toString())
        } else {
            viewerControls.visibility = View.VISIBLE
            authorControls.visibility = View.GONE
        }

        val isVideo = story.mediaKind == "video" || story.mediaUrl.endsWith(".mp4")
        speedBtn.visibility = if (isVideo) View.VISIBLE else View.GONE
        currentDuration = (story.duration.coerceAtLeast(isVideo.let { if (it) 15 else 5 })) * 1000L

        if (isVideo) {
            image.visibility = View.GONE
            video.visibility = View.VISIBLE
            spinner.visibility = View.VISIBLE
            video.setVideoURI(Uri.parse(MediaHttp.absolute(story.mediaUrl)))
            video.setOnPreparedListener { mp ->
                mediaPlayer = mp
                spinner.visibility = View.GONE
                mp.isLooping = false
                currentDuration = mp.duration.toLong().coerceAtLeast(3000L)
                video.start()
                startProgress(currentDuration)
            }
            video.setOnCompletionListener {
                nextStory()
            }
        } else {
            video.visibility = View.GONE
            image.visibility = View.VISIBLE
            spinner.visibility = View.VISIBLE
            Media.into(image, story.mediaUrl, 1280, force = true) {
                spinner.visibility = View.GONE
                startProgress(currentDuration)
            }
        }
    }

    private fun updateLikeUi(isLiked: Boolean) {
        likeBtn.setImageResource(if (isLiked) R.drawable.ic_heart_filled else R.drawable.ic_heart)
    }

    private fun buildSegmentBars(total: Int, activeIdx: Int) {
        segmentsBox.removeAllViews()
        val d = resources.displayMetrics.density

        for (i in 0 until total) {
            val track = FrameLayout(this).apply {
                val lp = LinearLayout.LayoutParams(0, (3 * d).toInt(), 1f).apply {
                    setMargins((2 * d).toInt(), 0, (2 * d).toInt(), 0)
                }
                layoutParams = lp
                background = GradientDrawable().apply {
                    cornerRadius = 2f * d
                    setColor(Color.parseColor("#55FFFFFF"))
                }
            }

            val fill = View(this).apply {
                val initWidth = when {
                    i < activeIdx -> -1
                    else -> 0
                }
                layoutParams = FrameLayout.LayoutParams(initWidth, ViewGroup.LayoutParams.MATCH_PARENT)
                background = GradientDrawable().apply {
                    cornerRadius = 2f * d
                    setColor(Color.WHITE)
                }
            }

            track.addView(fill)
            segmentsBox.addView(track)
        }
    }

    private fun startProgress(dur: Long) {
        progressAnimator?.removeAllListeners()
        progressAnimator?.cancel()
        progressAnimator = null
        val track = (segmentsBox.getChildAt(storyIndex) as? FrameLayout) ?: return
        val currentSeg = track.getChildAt(0) ?: return

        var isCanceled = false
        val va = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = (dur / currentSpeed).toLong()
            interpolator = LinearInterpolator()
            addUpdateListener { animator ->
                val fraction = animator.animatedValue as Float
                val targetW = (currentSeg.parent as View).width * fraction
                currentSeg.layoutParams = currentSeg.layoutParams.apply {
                    width = targetW.toInt()
                }
            }
            addListener(object : AnimatorListenerAdapter() {
                override fun onAnimationCancel(animation: Animator) {
                    isCanceled = true
                }
                override fun onAnimationEnd(animation: Animator) {
                    if (!isCanceled && !progressPaused && (currentSeg.layoutParams.width >= (currentSeg.parent as View).width - 4)) {
                        nextStory()
                    }
                }
            })
        }
        progressAnimator = va
        va.start()
    }

    private fun pauseStory(hideOverlays: Boolean = true) {
        if (progressPaused) return
        progressPaused = true
        progressAnimator?.pause()
        if (video.isPlaying) video.pause()
        if (hideOverlays) {
            topOverlay.animate().alpha(0f).setDuration(150L).start()
            bottomOverlay.animate().alpha(0f).setDuration(150L).start()
        }
    }

    private fun resumeStory() {
        if (!progressPaused) return
        progressPaused = false
        progressAnimator?.resume()
        if (video.visibility == View.VISIBLE && !video.isPlaying) video.start()
        topOverlay.animate().alpha(1f).setDuration(150L).start()
        bottomOverlay.animate().alpha(1f).setDuration(150L).start()
    }

    private fun animateCubeTransition(toNext: Boolean, onMidpoint: () -> Unit) {
        val d = resources.displayMetrics.density
        mediaContainer.cameraDistance = 9000f * d

        val outPivot = if (toNext) mediaContainer.width.toFloat() else 0f
        val inPivot = if (toNext) 0f else mediaContainer.width.toFloat()
        val outRot = if (toNext) -42f else 42f
        val inRot = if (toNext) 42f else -42f

        mediaContainer.pivotX = outPivot
        mediaContainer.pivotY = mediaContainer.height / 2f

        mediaContainer.animate()
            .rotationY(outRot)
            .scaleX(0.92f)
            .scaleY(0.92f)
            .alpha(0.5f)
            .setDuration(140L)
            .setInterpolator(AccelerateDecelerateInterpolator())
            .withEndAction {
                onMidpoint()
                mediaContainer.pivotX = inPivot
                mediaContainer.pivotY = mediaContainer.height / 2f
                mediaContainer.rotationY = inRot
                mediaContainer.animate()
                    .rotationY(0f)
                    .scaleX(1.0f)
                    .scaleY(1.0f)
                    .alpha(1.0f)
                    .setDuration(160L)
                    .setInterpolator(DecelerateInterpolator())
                    .start()
            }
            .start()
    }

    private fun nextStory() {
        progressAnimator?.removeAllListeners()
        progressAnimator?.cancel()
        progressAnimator = null
        val group = groups.getOrNull(groupIndex) ?: return
        if (storyIndex < group.stories.size - 1) {
            storyIndex++
            renderCurrentStory()
        } else if (groupIndex < groups.size - 1) {
            animateCubeTransition(toNext = true) {
                groupIndex++
                storyIndex = 0
                renderCurrentStory()
            }
        } else {
            finishWithDismiss()
        }
    }

    private fun prevStory() {
        progressAnimator?.removeAllListeners()
        progressAnimator?.cancel()
        progressAnimator = null
        if (storyIndex > 0) {
            storyIndex--
            renderCurrentStory()
        } else if (groupIndex > 0) {
            animateCubeTransition(toNext = false) {
                groupIndex--
                val prevGroup = groups[groupIndex]
                storyIndex = maxOf(0, prevGroup.stories.size - 1)
                renderCurrentStory()
            }
        }
    }

    private var startTouchX = 0f
    private var startTouchY = 0f

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (dismissing || morphAnimator?.isRunning == true) return true
        scaleDetector.onTouchEvent(event)
        if (scaleDetector.isInProgress || event.pointerCount > 1 || scaleFactor > 1.05f) {
            holdRunnable?.let { holdHandler.removeCallbacks(it) }
            root.translationY = 0f
            root.scaleX = 1f
            root.scaleY = 1f
            if (event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL) {
                if (scaleFactor > 1.05f) {
                    mediaContainer.animate().scaleX(1.0f).scaleY(1.0f).translationX(0f).translationY(0f).setDuration(220L).start()
                    scaleFactor = 1.0f
                    resumeStory()
                }
            }
            return true
        }

        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                startTouchX = event.rawX
                startTouchY = event.rawY
                isHolding = false
                holdRunnable = Runnable {
                    isHolding = true
                    pauseStory()
                }
                holdHandler.postDelayed(holdRunnable!!, 220L)
            }
            MotionEvent.ACTION_MOVE -> {
                val dy = event.rawY - startTouchY
                val dx = event.rawX - startTouchX
                if (Math.abs(dy) > 16 || Math.abs(dx) > 16) {
                    holdRunnable?.let { holdHandler.removeCallbacks(it) }
                }
                if (dy > 0 && Math.abs(dy) > Math.abs(dx)) {
                    root.translationY = dy * 0.75f
                    val scale = (1f - (dy / root.height * 0.45f)).coerceIn(0.65f, 1f)
                    root.scaleX = scale
                    root.scaleY = scale
                }
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                holdRunnable?.let { holdHandler.removeCallbacks(it) }
                if (isHolding) {
                    isHolding = false
                    resumeStory()
                    return true
                }

                val dy = event.rawY - startTouchY
                val dx = event.rawX - startTouchX

                if (dy > 120 && Math.abs(dy) > Math.abs(dx) * 1.3f) {
                    finishWithDismiss()
                    return true
                } else {
                    root.animate().translationY(0f).scaleX(1f).scaleY(1f).setDuration(180L).start()
                }

                if (Math.abs(dx) > 90) {
                    if (dx < 0) nextStory() else prevStory()
                    return true
                }

                if (Math.abs(dx) < 20 && Math.abs(dy) < 20) {
                    val now = System.currentTimeMillis()
                    if (now - lastTapTime < 320L) {
                        // Double Tap: Like!
                        val story = currentStory()
                        if (story != null && !story.isLiked) {
                            story.isLiked = true
                            story.likesCount += 1
                            updateLikeUi(true)
                            showDoubleTapHeart()
                            popLikeButton()
                            lifecycleScope.launch(Dispatchers.IO) {
                                try { Api.likeStory(story.id) } catch (_: Exception) {}
                            }
                        } else if (story != null) {
                            showDoubleTapHeart()
                        }
                    } else {
                        val w = root.width
                        if (event.x < w * 0.35f) prevStory() else nextStory()
                    }
                    lastTapTime = now
                }
            }
        }
        return true
    }

    override fun onBackPressed() {
        if (replyInput.hasFocus()) {
            replyInput.clearFocus()
            val imm = getSystemService(android.content.Context.INPUT_METHOD_SERVICE) as? android.view.inputmethod.InputMethodManager
            imm?.hideSoftInputFromWindow(replyInput.windowToken, 0)
            resumeStory()
            return
        }
        finishWithDismiss()
    }

    private fun finishWithDismiss() {
        if (dismissing) return
        dismissing = true
        holdRunnable?.let { holdHandler.removeCallbacks(it) }
        progressAnimator?.removeAllListeners()
        progressAnimator?.cancel()
        progressAnimator = null
        animateStoryMorph(true)
    }

    private fun animateStoryMorph(closing: Boolean) {
        morphAnimator?.cancel(); morphAnimator = null
        root.animate().cancel()
        if (!Ui.animationsEnabled || (Build.VERSION.SDK_INT >= 26 && !ValueAnimator.areAnimatorsEnabled()) || root.width == 0 || root.height == 0) {
            root.alpha = 1f
            if (closing) { finish(); overridePendingTransition(0, 0) }
            return
        }
        val hostPos = IntArray(2); root.getLocationOnScreen(hostPos)
        // getLocationOnScreen incorporates transforms; subtract current position so
        // a swipe-to-dismiss still returns smoothly to the correct source.
        hostPos[0] -= (root.translationX + root.pivotX * (1f-root.scaleX)).toInt()
        hostPos[1] -= (root.translationY + root.pivotY * (1f-root.scaleY)).toInt()
        var x = intent.getIntExtra("morphX", Int.MIN_VALUE)
        var y = intent.getIntExtra("morphY", Int.MIN_VALUE)
        var w = intent.getIntExtra("morphW", 0); var h = intent.getIntExtra("morphH", 0)
        val source = sourceView.get()
        if (source != null && source.isAttachedToWindow && source.isShown && source.width > 0 && source.height > 0) {
            val xy = IntArray(2); source.getLocationOnScreen(xy)
            x = xy[0]; y = xy[1]; w = source.width; h = source.height
        }
        val valid = x != Int.MIN_VALUE && y != Int.MIN_VALUE && w > 0 && h > 0
        val endScaleX = if (valid) (w.toFloat()/root.width).coerceIn(.03f, 1f) else .94f
        val endScaleY = if (valid) (h.toFloat()/root.height).coerceIn(.03f, 1f) else .94f
        val endX = if (valid) (x-hostPos[0]).toFloat() else root.width*.03f
        val endY = if (valid) (y-hostPos[1]).toFloat() else root.height*.03f
        // Keep the present visual position when changing pivot after a swipe.
        root.translationX += root.pivotX * (1f-root.scaleX)
        root.translationY += root.pivotY * (1f-root.scaleY)
        root.pivotX = 0f; root.pivotY = 0f
        val startX:Float; val startY:Float; val startSX:Float; val startSY:Float; val startAlpha:Float
        if (closing) {
            startX=root.translationX; startY=root.translationY; startSX=root.scaleX; startSY=root.scaleY; startAlpha=root.alpha
        } else {
            startX=endX; startY=endY; startSX=endScaleX; startSY=endScaleY; startAlpha=if(valid) .75f else 0f
        }
        val toX=if(closing) endX else 0f; val toY=if(closing) endY else 0f
        val toSX=if(closing) endScaleX else 1f; val toSY=if(closing) endScaleY else 1f
        val toAlpha=if(closing) 0f else 1f
        val round = 24f * resources.displayMetrics.density
        root.outlineProvider = object : android.view.ViewOutlineProvider() {
            override fun getOutline(v: View, outline: android.graphics.Outline) { outline.setRoundRect(0,0,v.width,v.height,morphRadius) }
        }
        root.clipToOutline = true
        val animation = ValueAnimator.ofFloat(0f,1f).apply {
            duration = if(closing) 230L else 340L
            interpolator = if(closing) android.view.animation.PathInterpolator(.4f,0f,.8f,.4f) else android.view.animation.PathInterpolator(.16f,1f,.3f,1f)
            addUpdateListener {
                val t=it.animatedValue as Float
                fun mix(a:Float,b:Float)=a+(b-a)*t
                root.translationX=mix(startX,toX); root.translationY=mix(startY,toY)
                root.scaleX=mix(startSX,toSX); root.scaleY=mix(startSY,toSY); root.alpha=mix(startAlpha,toAlpha)
                morphRadius=if(closing) round*t else round*(1f-t)
                root.invalidateOutline()
            }
            addListener(object : AnimatorListenerAdapter() {
                private var cancelled=false
                override fun onAnimationCancel(animation: Animator) { cancelled=true }
                override fun onAnimationEnd(animation: Animator) {
                    if (morphAnimator === animation) morphAnimator=null
                    if(cancelled) return
                    root.clipToOutline=false
                    if(closing) { finish(); overridePendingTransition(0,0) }
                    else { root.pivotX=root.width/2f; root.pivotY=root.height/2f }
                }
            })
        }
        morphAnimator=animation; animation.start()
    }

    override fun onDestroy() {
        morphAnimator?.cancel(); morphAnimator = null
        holdRunnable?.let { holdHandler.removeCallbacks(it) }
        super.onDestroy()
    }

    private fun confirmDeleteStory(story: StoryItem) {
        pauseStory()
        val isEn = Ui.locale(this).language == "en"
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(if (isEn) "Delete Story" else "حذف استوری")
            .setMessage(if (isEn) "Are you sure you want to delete this story?" else "آیا مطمئن هستید که می‌خواهید این استوری را حذف کنید؟")
            .setPositiveButton(if (isEn) "Delete" else "حذف") { _, _ ->
                lifecycleScope.launch(Dispatchers.IO) {
                    try {
                        Api.deleteStory(story.id)
                        withContext(Dispatchers.Main) {
                            Toast.makeText(this@StoryViewerActivity, if (isEn) "Story deleted" else "استوری حذف شد", Toast.LENGTH_SHORT).show()
                            val curGroup = currentGroup()
                            if (curGroup != null) {
                                (curGroup.stories as? ArrayList)?.remove(story)
                                if (curGroup.stories.isEmpty()) {
                                    groups.remove(curGroup)
                                    if (groups.isEmpty()) {
                                        finish()
                                        return@withContext
                                    }
                                    if (groupIndex >= groups.size) groupIndex = groups.size - 1
                                    storyIndex = 0
                                } else {
                                    if (storyIndex >= curGroup.stories.size) storyIndex = curGroup.stories.size - 1
                                }
                                renderCurrentStory()
                            } else {
                                finish()
                            }
                        }
                    } catch (e: Exception) {
                        withContext(Dispatchers.Main) {
                            Toast.makeText(this@StoryViewerActivity, e.message ?: "Failed", Toast.LENGTH_SHORT).show()
                            resumeStory()
                        }
                    }
                }
            }
            .setNegativeButton(R.string.cancel) { _, _ ->
                resumeStory()
            }
            .setOnCancelListener {
                resumeStory()
            }
            .show()
    }

    private fun showStoryMenu() {
        pauseStory()
        val story = currentStory() ?: return
        val isMine = story.userId == Store.userId || Store.superAdmin
        val isEn = Ui.locale(this).language == "en"

        val items = ArrayList<String>()
        if (isMine) items.add(if (isEn) "Delete story" else "حذف استوری")
        items.add(if (isEn) "Copy link" else "کپی پیوند")
        items.add(if (isEn) "Hide stories" else "پنهان‌سازی استوری‌ها")

        Ui.AccentBuilder(this, R.style.AppDialog)
            .setItems(items.toTypedArray()) { _, which ->
                when (items[which]) {
                    "Delete story", "حذف استوری" -> {
                        confirmDeleteStory(story)
                    }
                    "Copy link", "کپی پیوند" -> {
                        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                        cm.setPrimaryClip(android.content.ClipData.newPlainText("story", MediaHttp.absolute(story.mediaUrl)))
                        Toast.makeText(this, if (isEn) "Link copied" else "پیوند کپی شد", Toast.LENGTH_SHORT).show()
                        resumeStory()
                    }
                    "Hide stories", "پنهان‌سازی استوری‌ها" -> {
                        lifecycleScope.launch(Dispatchers.IO) {
                            try {
                                Api.hideStory(story.userId, true)
                                withContext(Dispatchers.Main) {
                                    Toast.makeText(this@StoryViewerActivity, if (isEn) "Stories hidden" else "استوری‌های کاربر پنهان شد", Toast.LENGTH_SHORT).show()
                                    nextStory()
                                }
                            } catch (_: Exception) {}
                        }
                    }
                }
            }
            .setOnDismissListener { resumeStory() }
            .show()
    }

    private fun shareStory() {
        val story = currentStory() ?: return
        pauseStory()
        val isEn = Ui.locale(this).language == "en"
        val d = resources.displayMetrics.density
        fun px(v: Float) = (v * d).toInt()

        val recentChats = ShareUi14024.recent(this).filter {
            it.optString("type") != "channel" || it.optBoolean("canSend", true)
        }

        val sheet = Ui.Sheet(this)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(px(16f), px(12f), px(16f), px(20f))
            background = GradientDrawable().apply {
                setColor(Accent.col(this@StoryViewerActivity, R.color.panel))
                cornerRadii = floatArrayOf(20f * d, 20f * d, 20f * d, 20f * d, 0f, 0f, 0f, 0f)
            }
        }

        val grab = View(this).apply {
            layoutParams = LinearLayout.LayoutParams(px(36f), px(4f)).apply {
                gravity = Gravity.CENTER_HORIZONTAL
                bottomMargin = px(12f)
            }
            background = GradientDrawable().apply {
                cornerRadius = 2f * d
                setColor(Color.parseColor("#44FFFFFF"))
            }
        }
        root.addView(grab)

        val head = TextView(this).apply {
            text = if (isEn) "Send Story to Chat" else "ارسال استوری به گفتگو"
            textSize = 16.5f
            setTextColor(Accent.col(this@StoryViewerActivity, R.color.text))
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setPadding(0, 0, 0, px(12f))
        }
        root.addView(head)

        val scroll = android.widget.ScrollView(this).apply {
            layoutParams = LinearLayout.LayoutParams(-1, px(260f))
        }
        val list = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        scroll.addView(list)
        root.addView(scroll)

        for (c in recentChats.take(20)) {
            val cid = c.optString("id")
            val title = c.optString("title").ifBlank { c.optJSONObject("peer")?.optString("name") ?: "Chat" }
            val avatarUrl = c.optString("avatar").ifBlank { c.optJSONObject("peer")?.optString("avatar") ?: "" }

            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, px(8f), 0, px(8f))
                isClickable = true
                isFocusable = true
                setOnClickListener {
                    sheet.dismiss()
                    sendStoryToChat(cid, title, story)
                }
            }

            val av = TextView(this).apply {
                val s = px(38f)
                layoutParams = LinearLayout.LayoutParams(s, s)
                text = title.trim().take(1).uppercase()
                textSize = 15f
                setTextColor(Color.WHITE)
                gravity = Gravity.CENTER
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(Ui.accent(this@StoryViewerActivity))
                }
                Media.avatarInto(this, avatarUrl, title.take(1))
            }

            val tv = TextView(this).apply {
                text = title
                textSize = 15f
                setTextColor(Accent.col(this@StoryViewerActivity, R.color.text))
                setTypeface(typeface, android.graphics.Typeface.BOLD)
                layoutParams = LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = px(12f) }
            }

            val sendIcon = ImageView(this).apply {
                setImageResource(R.drawable.ic_send)
                setColorFilter(Ui.accent(this@StoryViewerActivity))
                layoutParams = LinearLayout.LayoutParams(px(22f), px(22f)).apply { marginEnd = px(8f) }
            }

            row.addView(av)
            row.addView(tv)
            row.addView(sendIcon)
            list.addView(row)
        }

        val otherAppsBtn = TextView(this).apply {
            text = if (isEn) "Share to other apps…" else "اشتراک‌گذاری در سایر برنامه‌ها…"
            textSize = 14f
            gravity = Gravity.CENTER
            setTextColor(Ui.accent(this@StoryViewerActivity))
            setPadding(0, px(14f), 0, px(4f))
            setOnClickListener {
                sheet.dismiss()
                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_TEXT, MediaHttp.absolute(story.mediaUrl))
                }
                startActivity(Intent.createChooser(shareIntent, if (Ui.locale(this@StoryViewerActivity).language == "en") "Share story" else "اشتراک‌گذاری استوری"))
            }
        }
        root.addView(otherAppsBtn)

        if (Glass.enabled() && !NativeSettingsData.powerSavingEnabled) Ui.surface(root, R.drawable.sheet_bg)
        sheet.setContentView(root)
        sheet.setOnDismissListener { resumeStory() }
        sheet.show()
    }

    private fun sendStoryToChat(targetChatId: String, targetTitle: String, story: StoryItem) {
        val isEn = Ui.locale(this).language == "en"
        Toast.makeText(this, if (isEn) "Story sent to $targetTitle" else "استوری به «$targetTitle» ارسال شد", Toast.LENGTH_SHORT).show()
        resumeStory()

        lifecycleScope.launch(Dispatchers.IO) {
            try {
                val mediaObj = JSONObject().apply {
                    put("kind", "story_share")
                    put("storyId", story.id)
                    put("storyUserId", story.userId)
                    put("storyUserName", story.userName)
                    put("storyUserAvatar", story.userAvatar)
                    put("url", story.mediaUrl)
                    put("name", "Story from " + story.userName)
                }
                val cap = if (story.caption.isNotBlank()) story.caption else "استوری از " + story.userName
                Api.sendMedia(targetChatId, cap, mediaObj)
            } catch (_: Exception) {}
        }
    }

    private fun showViewersSheet(story: StoryItem) {
        pauseStory()
        val isEn = Ui.locale(this).language == "en"
        val d = resources.displayMetrics.density
        fun px(v: Float) = (v * d).toInt()

        val sheet = Ui.Sheet(this)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(px(16f), px(12f), px(16f), px(20f))
            background = GradientDrawable().apply {
                setColor(Accent.col(this@StoryViewerActivity, R.color.panel))
                cornerRadii = floatArrayOf(20f * d, 20f * d, 20f * d, 20f * d, 0f, 0f, 0f, 0f)
            }
        }

        val grab = View(this).apply {
            layoutParams = LinearLayout.LayoutParams(px(36f), px(4f)).apply {
                gravity = Gravity.CENTER_HORIZONTAL
                bottomMargin = px(12f)
            }
            background = GradientDrawable().apply {
                cornerRadius = 2f * d
                setColor(Color.parseColor("#44FFFFFF"))
            }
        }
        root.addView(grab)

        val head = TextView(this).apply {
            text = if (isEn) "Viewers (${story.viewsCount})" else "بازدیدکنندگان (${Presence.faNum(story.viewsCount.toString())})"
            textSize = 16f
            setTextColor(Accent.col(this@StoryViewerActivity, R.color.text))
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setPadding(0, 0, 0, px(12f))
        }
        root.addView(head)

        val scroll = object : android.widget.ScrollView(this) {
            override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
                val maxHeightSpec = MeasureSpec.makeMeasureSpec(px(280f), MeasureSpec.AT_MOST)
                super.onMeasure(widthMeasureSpec, maxHeightSpec)
            }
        }.apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        }
        val list = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        scroll.addView(list)
        root.addView(scroll)

        val spin = ProgressBar(this).apply {
            layoutParams = LinearLayout.LayoutParams(px(32f), px(32f)).apply { gravity = Gravity.CENTER }
        }
        list.addView(spin)

        val delRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(px(4f), px(14f), px(4f), px(4f))
            val ic = ImageView(this@StoryViewerActivity).apply {
                setImageResource(R.drawable.ic_trash)
                setColorFilter(Color.parseColor("#FF3B30"))
                layoutParams = LinearLayout.LayoutParams(px(20f), px(20f))
            }
            val tv = TextView(this@StoryViewerActivity).apply {
                text = if (isEn) "Delete Story" else "حذف استوری"
                setTextColor(Color.parseColor("#FF3B30"))
                textSize = 14.5f
                layoutParams = LinearLayout.LayoutParams(-2, -2).apply { marginStart = px(12f) }
            }
            addView(ic)
            addView(tv)
            setOnClickListener {
                sheet.dismiss()
                confirmDeleteStory(story)
            }
        }
        root.addView(delRow)

        if (Glass.enabled() && !NativeSettingsData.powerSavingEnabled) Ui.surface(root, R.drawable.sheet_bg)
        sheet.setContentView(root)
        sheet.setOnDismissListener { resumeStory() }
        sheet.show()

        lifecycleScope.launch(Dispatchers.IO) {
            try {
                val res = Api.call("stories/viewers?storyId=" + story.id)
                val viewers = res.optJSONArray("viewers") ?: org.json.JSONArray()
                withContext(Dispatchers.Main) {
                    list.removeAllViews()
                    if (viewers.length() == 0) {
                        val empty = TextView(this@StoryViewerActivity).apply {
                            text = if (isEn) "No views yet" else "هنوز کسی این استوری را ندیده است"
                            textSize = 14f
                            setTextColor(Accent.col(this@StoryViewerActivity, R.color.sub))
                            gravity = Gravity.CENTER
                            setPadding(0, px(30f), 0, 0)
                        }
                        list.addView(empty)
                    } else {
                        for (i in 0 until viewers.length()) {
                            val v = viewers.optJSONObject(i) ?: continue
                            val u = v.optJSONObject("user")
                            val liked = v.optBoolean("liked", false)
                            val row = LinearLayout(this@StoryViewerActivity).apply {
                                orientation = LinearLayout.HORIZONTAL
                                gravity = Gravity.CENTER_VERTICAL
                                setPadding(0, px(8f), 0, px(8f))
                            }
                            val av = TextView(this@StoryViewerActivity).apply {
                                val s = px(36f)
                                layoutParams = LinearLayout.LayoutParams(s, s)
                                val nm = u?.optString("name", "U") ?: "U"
                                text = nm.trim().take(1).uppercase()
                                textSize = 14f
                                setTextColor(Color.WHITE)
                                gravity = Gravity.CENTER
                                background = GradientDrawable().apply {
                                    shape = GradientDrawable.OVAL
                                    setColor(Ui.accent(this@StoryViewerActivity))
                                }
                                Media.avatarInto(this, u?.optString("avatar", null), nm.take(1))
                            }
                            val nameTv = TextView(this@StoryViewerActivity).apply {
                                layoutParams = LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = px(12f) }
                                text = u?.optString("name", "User") ?: "User"
                                textSize = 14.5f
                                setTextColor(Accent.col(this@StoryViewerActivity, R.color.text))
                                setTypeface(typeface, android.graphics.Typeface.BOLD)
                            }
                            row.addView(av)
                            row.addView(nameTv)
                            if (liked) {
                                val heart = ImageView(this@StoryViewerActivity).apply {
                                    setImageResource(R.drawable.ic_heart_filled)
                                    layoutParams = LinearLayout.LayoutParams(px(18f), px(18f))
                                }
                                row.addView(heart)
                            }
                            list.addView(row)
                        }
                    }
                }
            } catch (_: Exception) {
                withContext(Dispatchers.Main) {
                    list.removeAllViews()
                }
            }
        }
    }
}
