package ir.local.messenger

import android.content.Intent
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.Gravity
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Telegram style global search: a dedicated screen with a people strip on top,
 * category chips (all / chats / messages / media / files / links / music) and a
 * result list that also matches media file names.
 */
class SearchActivity : AppCompatActivity() {

    private lateinit var qInput: EditText
    private lateinit var qList: RecyclerView
    private lateinit var qEmpty: TextView
    private lateinit var peopleWrap: View
    private lateinit var peopleBox: LinearLayout
    private lateinit var chipsBox: LinearLayout
    private lateinit var clearBtn: View

    private val rows = ArrayList<Row>()
    private val found = ArrayList<Row>()
    private val adapter = ResultAdapter()
    private var job: Job? = null
    private var filter = "all"

    private val timeFmt = SimpleDateFormat("HH:mm", Locale("fa"))
    private val musicRe = Regex("\\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|wma|mid|amr)(\\?|$)")
    private val linkRe = Regex("(https?://|www\\.)", RegexOption.IGNORE_CASE)

    private val chips = listOf(
        "all" to R.string.f_all,
        "chats" to R.string.f_chats,
        "msgs" to R.string.f_msgs,
        "media" to R.string.f_media,
        "files" to R.string.f_files,
        "links" to R.string.f_links,
        "music" to R.string.f_music
    )

    data class Row(
        val section: String,
        val title: String,
        val sub: String,
        val time: String,
        val kind: String,
        val id: String,
        val seq: Int,
        val cat: String,
        val avatar: String = "",
        /* a public chat found by name or by a pasted invite link is not
           necessarily mine yet, so the tap has to offer joining instead of
           opening a door that is locked */
        val joined: Boolean = true,
        val joinKey: String = ""
    )

    /* org.json turns a JSON null into the *string* "null" the moment you ask for
       a string, so `username: null` printed "@null" under the row and
       `avatar: null` was fetched as if it were a URL. Optional strings come
       through here now. */
    private fun jstr(o: JSONObject, key: String): String =
        if (o.isNull(key)) "" else o.optString(key, "")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_search)

        qInput = findViewById(R.id.q_input)
        qList = findViewById(R.id.q_list)
        qEmpty = findViewById(R.id.q_empty)
        peopleWrap = findViewById(R.id.q_people_wrap)
        peopleBox = findViewById(R.id.q_people)
        chipsBox = findViewById(R.id.q_chips)
        clearBtn = findViewById(R.id.q_clear)

        findViewById<View>(R.id.q_back).setOnClickListener { finish() }
        clearBtn.setOnClickListener { qInput.setText("") }

        qList.layoutManager = LinearLayoutManager(this)
        qList.adapter = adapter
        BounceOverScroll.attach(qList, 48f, 0.38f)
        if (!App.animationsEnabled) qList.itemAnimator = null
        qList.setItemViewCacheSize(if (App.tier == App.TIER_LOW) 4 else 12)
        qList.recycledViewPool.setMaxRecycledViews(0, if (App.tier == App.TIER_LOW) 12 else 26)
        (qList.itemAnimator as? androidx.recyclerview.widget.SimpleItemAnimator)?.let { an ->
            an.supportsChangeAnimations = false
            an.addDuration = 180L; an.moveDuration = 220L
            an.removeDuration = 140L; an.changeDuration = 0L
        }

        buildChips()
        loadPeople()

        val preset = intent.getStringExtra("q") ?: ""
        if (preset.isNotBlank()) {
            qInput.setText(preset)
            qInput.setSelection(preset.length)
        }

        qInput.addTextChangedListener(object : TextWatcher {
            override fun afterTextChanged(s: Editable?) {
                val q = s?.toString()?.trim() ?: ""
                clearBtn.visibility = if (q.isEmpty()) View.GONE else View.VISIBLE
                schedule(q)
            }

            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
        })

        qInput.requestFocus()
        if (preset.isNotBlank()) schedule(preset)
    }

    // ---------- category chips ----------

    private fun buildChips() {
        chipsBox.removeAllViews()
        val d = resources.displayMetrics.density
        for ((key, res) in chips) {
            val t = TextView(this)
            t.text = getString(res)
            t.textSize = 13.5f
            t.gravity = Gravity.CENTER
            t.setPadding((15 * d).toInt(), (7 * d).toInt(), (15 * d).toInt(), (7 * d).toInt())
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
            lp.marginEnd = (6 * d).toInt()
            t.layoutParams = lp
            t.tag = key
            t.setOnClickListener {
                if (filter != key) {
                    filter = key
                    paintChips()
                    applyFilter()
                    if (App.animationsEnabled) {
                        it.scaleX = 0.9f
                        it.scaleY = 0.9f
                        it.animate().scaleX(1f).scaleY(1f).setDuration(180L).start()
                    }
                }
            }
            chipsBox.addView(t)
        }
        paintChips()
    }

    private fun paintChips() {
        for (i in 0 until chipsBox.childCount) {
            val v = chipsBox.getChildAt(i) as? TextView ?: continue
            val on = v.tag == filter
            Ui.surface(v, if (on) R.drawable.seg_on else R.drawable.seg_off)
            v.setTextColor(Accent.col(this, if (on) R.color.on_accent else R.color.sub))
        }
    }

    // ---------- people strip ----------

    private fun loadPeople() {
        lifecycleScope.launch {
            val arr = try {
                withContext(Dispatchers.IO) { Api.contacts() }
            } catch (e: Exception) {
                null
            } ?: return@launch
            if (arr.length() == 0) {
                peopleWrap.visibility = View.GONE
                return@launch
            }
            val d = resources.displayMetrics.density
            peopleBox.removeAllViews()
            val max = if (arr.length() > 14) 14 else arr.length()
            for (i in 0 until max) {
                val u = arr.optJSONObject(i) ?: continue
                val id = u.optString("id", "")
                val name = u.optString("name", "")
                val cell = LinearLayout(this@SearchActivity)
                cell.orientation = LinearLayout.VERTICAL
                cell.gravity = Gravity.CENTER_HORIZONTAL
                cell.setPadding((8 * d).toInt(), (2 * d).toInt(), (8 * d).toInt(), (6 * d).toInt())
                val av = TextView(this@SearchActivity)
                av.layoutParams = LinearLayout.LayoutParams((52 * d).toInt(), (52 * d).toInt())
                av.gravity = Gravity.CENTER
                av.setTextColor(ContextCompat.getColor(this@SearchActivity, R.color.white))
                av.textSize = 19f
                Ui.avatarPaint(av, id)
                Media.avatarInto(av, u.optString("avatar", ""), if (name.isNotEmpty()) name.substring(0, 1) else "?")
                val lb = TextView(this@SearchActivity)
                lb.text = if (name.length > 9) name.substring(0, 9) else name
                lb.textSize = 11.5f
                lb.gravity = Gravity.CENTER
                lb.maxLines = 1
                lb.setTextColor(ContextCompat.getColor(this@SearchActivity, R.color.sub))
                val lp = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
                lp.topMargin = (5 * d).toInt()
                lb.layoutParams = lp
                cell.addView(av)
                cell.addView(lb)
                Ui.surface(cell, R.drawable.ripple_round)
                cell.setOnClickListener { openUser(id, name) }
                peopleBox.addView(cell)
                if (App.animationsEnabled) {
                    cell.alpha = 0f
                    cell.translationY = 12f
                    cell.animate().alpha(1f).translationY(0f).setStartDelay((i * 26).toLong())
                        .setDuration(220L).start()
                }
            }
        }
    }

    // ---------- search ----------

    private fun schedule(q: String) {
        job?.cancel()
        if (q.length < 2) {
            found.clear()
            applyFilter()
            qEmpty.visibility = View.GONE
            peopleWrap.visibility = if (peopleBox.childCount > 0) View.VISIBLE else View.GONE
            return
        }
        job = lifecycleScope.launch {
            delay(260)
            runSearch(q)
        }
    }

    private suspend fun runSearch(q: String) {
        try {
            val res = withContext(Dispatchers.IO) { Api.search(q) }
            val fresh = ArrayList<Row>()

            val users = res.optJSONArray("users")
            if (users != null) for (i in 0 until users.length()) {
                val u = users.optJSONObject(i) ?: continue
                val uname = jstr(u, "username")
                fresh.add(
                    Row(
                        section = "",
                        title = u.optString("name", ""),
                        sub = if (uname.isNotBlank()) "@" + uname else "",
                        time = "",
                        kind = "user",
                        id = u.optString("id", ""),
                        seq = 0,
                        cat = "chats",
                        avatar = jstr(u, "avatar")
                    )
                )
            }

            val chats = res.optJSONArray("chats")
            if (chats != null) for (i in 0 until chats.length()) {
                val c = chats.optJSONObject(i) ?: continue
                val uname = jstr(c, "username")
                val inv = jstr(c, "invite")
                fresh.add(
                    Row(
                        section = "",
                        title = c.optString("title", ""),
                        sub = if (uname.isNotBlank()) "@" + uname else c.optString("type", ""),
                        time = "",
                        kind = "chat",
                        id = c.optString("id", ""),
                        seq = 0,
                        cat = "chats",
                        avatar = jstr(c, "avatar"),
                        joined = c.optBoolean("joined", true),
                        /* the invite token is only echoed back when I pasted it;
                           otherwise the public @name is the key */
                        joinKey = if (inv.isNotBlank()) inv else uname
                    )
                )
            }

            val msgs = res.optJSONArray("messages")
            if (msgs != null) for (i in 0 until msgs.length()) {
                val m = msgs.optJSONObject(i) ?: continue
                val at = if (m.optLong("at", 0L) > 0L) m.optLong("at", 0L) else m.optLong("sentAt", 0L)
                val media = m.optJSONObject("media")
                val text = m.optString("text", "")
                val mkind = media?.optString("kind") ?: ""
                val mname = media?.optString("name") ?: ""
                val murl = media?.optString("url") ?: ""
                val cat = when {
                    media == null -> if (linkRe.containsMatchIn(text)) "links" else "msgs"
                    mkind == "audio" || musicRe.containsMatchIn((mname + " " + murl).lowercase(Locale.US)) -> "music"
                    mkind == "image" || mkind == "video" || mkind == "gif" ||
                        mkind == "videonote" || mkind == "sticker" || mkind == "voice" -> "media"
                    else -> "files"
                }
                val sub = when {
                    text.isNotBlank() -> Markup.plain(this@SearchActivity, text)
                    mname.isNotBlank() -> mname
                    else -> mediaLabel(mkind)
                }
                fresh.add(
                    Row(
                        section = "",
                        title = m.optString("chatTitle", ""),
                        sub = sub,
                        time = if (at > 0L) timeFmt.format(Date(at)) else "",
                        kind = "message",
                        id = m.optString("chatId", ""),
                        seq = m.optInt("seq", 0),
                        cat = cat
                    )
                )
            }

            found.clear()
            // v14.0.89: locked chats stay out of search while their tab is closed
            found.addAll(fresh.filter {
                !((it.kind == "chat" || it.kind == "message") && ChatLock.hidden(this@SearchActivity, it.id))
            })
            peopleWrap.visibility = View.GONE
            applyFilter()
        } catch (e: Exception) {
            applyFilter()
        }
    }

    private fun mediaLabel(kind: String): String = when (kind) {
        "image" -> getString(R.string.f_media)
        "video" -> getString(R.string.f_media)
        "voice" -> getString(R.string.f_media)
        "audio" -> getString(R.string.f_music)
        else -> getString(R.string.f_files)
    }

    private fun applyFilter() {
        rows.clear()
        var lastCat = ""
        for (r in found) {
            if (filter != "all" && r.cat != filter) continue
            val head = if (r.cat != lastCat) sectionOf(r) else ""
            lastCat = r.cat
            rows.add(r.copy(section = head))
        }
        adapter.notifyDataSetChanged()
        qEmpty.visibility = if (rows.isEmpty() && qInput.text.length >= 2) View.VISIBLE else View.GONE
    }

    private fun sectionOf(r: Row): String = when (r.cat) {
        "chats" -> getString(if (r.kind == "user") R.string.sec_users else R.string.sec_chats)
        "media" -> getString(R.string.f_media)
        "files" -> getString(R.string.f_files)
        "links" -> getString(R.string.f_links)
        "music" -> getString(R.string.f_music)
        else -> getString(R.string.sec_messages)
    }

    // ---------- open ----------

    private fun openUser(id: String, title: String) {
        if (id.isBlank()) return
        lifecycleScope.launch {
            try {
                val chat = withContext(Dispatchers.IO) { Api.privateChat(id) }
                val obj: JSONObject = chat.optJSONObject("chat") ?: chat
                openChat(obj.optString("id", ""), obj.optString("title", title), 0)
            } catch (e: Exception) {
            }
        }
    }

    private fun openRow(row: Row) {
        when (row.kind) {
            "user" -> openUser(row.id, row.title)
            "chat" -> if (!row.joined) askJoin(row) else openChat(row.id, row.title, row.seq)
            else -> openChat(row.id, row.title, row.seq)
        }
    }

    /**
     * A public group found by its link or its name is not mine yet. Telegram asks
     * before it drops you into a room full of strangers, so this does too; the key
     * is whatever we were given - the invite token if I pasted one, the public
     * @name otherwise, and as a last resort the id, which `/api/join` also takes.
     */
    private fun askJoin(row: Row) {
        val key = if (row.joinKey.isNotBlank()) row.joinKey else row.id
        Ui.AccentBuilder(this)
            .setMessage(getString(R.string.search_join_q, row.title))
            .setNegativeButton(R.string.cancel, null)
            .setPositiveButton(R.string.join_do) { _, _ ->
                lifecycleScope.launch {
                    try {
                        val d = withContext(Dispatchers.IO) { Api.joinByKey(key) }
                        val obj: JSONObject = d.optJSONObject("chat") ?: d
                        val id = obj.optString("id", row.id)
                        android.widget.Toast
                            .makeText(this@SearchActivity, R.string.joined_ok, android.widget.Toast.LENGTH_SHORT)
                            .show()
                        openChat(id, obj.optString("title", row.title), 0)
                    } catch (e: Exception) {
                        android.widget.Toast.makeText(
                            this@SearchActivity,
                            e.message?.ifBlank { null } ?: getString(R.string.err_unknown),
                            android.widget.Toast.LENGTH_SHORT
                        ).show()
                    }
                }
            }
            .show()
    }

    private fun openChat(id: String, title: String, seq: Int) {
        if (id.isBlank()) return
        val i = Intent(this, ChatActivity::class.java)
        i.putExtra("chatId", id)
        i.putExtra("title", title)
        if (seq > 0) i.putExtra("jumpSeq", seq)
        startActivity(i)
    }

    inner class ResultAdapter : RecyclerView.Adapter<ResultAdapter.RVH>() {

        inner class RVH(v: View) : RecyclerView.ViewHolder(v) {
            val section: TextView = v.findViewById(R.id.r_section)
            val avatar: TextView = v.findViewById(R.id.r_avatar)
            val title: TextView = v.findViewById(R.id.r_title)
            val sub: TextView = v.findViewById(R.id.r_sub)
            val time: TextView = v.findViewById(R.id.r_time)
        }

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RVH =
            RVH(LayoutInflater.from(parent.context).inflate(R.layout.item_result, parent, false)
                .also { Ui.paintAccent(it) })

        override fun getItemCount() = rows.size

        override fun onBindViewHolder(holder: RVH, position: Int) {
            val row = rows[position]
            if (row.section.isNotBlank()) {
                holder.section.visibility = View.VISIBLE
                holder.section.text = row.section
            } else {
                holder.section.visibility = View.GONE
            }
            Emoji.applyInto(holder.title, row.title)
            Emoji.applyInto(holder.sub, row.sub)
            holder.sub.visibility = if (row.sub.isBlank()) View.GONE else View.VISIBLE
            holder.time.text = row.time
            Ui.avatarPaint(holder.avatar, row.id)
            Media.avatarInto(
                holder.avatar,
                row.avatar,
                if (row.title.isNotEmpty()) row.title.substring(0, 1) else "?"
            )
            holder.itemView.setOnClickListener { openRow(row) }
            if (App.animationsEnabled) {
                holder.itemView.alpha = 0f
                holder.itemView.animate().alpha(1f).setDuration(160L).start()
            }
        }
    }
}
