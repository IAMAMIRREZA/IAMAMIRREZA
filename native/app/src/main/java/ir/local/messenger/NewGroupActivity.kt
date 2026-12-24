package ir.local.messenger

import android.content.Intent
import android.graphics.PorterDuff
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.ImageView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class NewGroupActivity : AppCompatActivity() {

    private var kind = "group"
    private var addTo: String? = null
    private var busy = false
    private var isPublic = false

    private lateinit var nameInput: EditText
    private lateinit var avatarView: TextView
    private lateinit var list: RecyclerView
    private lateinit var empty: TextView
    private lateinit var visBox: View
    private lateinit var privBtn: TextView
    private lateinit var pubBtn: TextView
    private lateinit var idRow: View
    private lateinit var idInput: EditText
    private lateinit var visHint: TextView

    private val items = ArrayList<ContactsActivity.U>()
    private val picked = HashSet<String>()
    private val adapter = PickAdapter()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_new_group)

        kind = intent.getStringExtra("kind") ?: "group"
        addTo = intent.getStringExtra("addTo")

        nameInput = findViewById(R.id.g_name)
        avatarView = findViewById(R.id.g_avatar)
        list = findViewById(R.id.g_list)
        empty = findViewById(R.id.g_empty)
        visBox = findViewById(R.id.g_vis)
        privBtn = findViewById(R.id.g_priv)
        pubBtn = findViewById(R.id.g_pub)
        idRow = findViewById(R.id.g_id_row)
        idInput = findViewById(R.id.g_id)
        visHint = findViewById(R.id.g_vis_hint)

        list.layoutManager = LinearLayoutManager(this)
        list.adapter = adapter
        list.setHasFixedSize(true)
        if (!App.animationsEnabled) list.itemAnimator = null
        list.setItemViewCacheSize(if (App.tier == App.TIER_LOW) 4 else 12)
        list.recycledViewPool.setMaxRecycledViews(0, if (App.tier == App.TIER_LOW) 12 else 26)
        (list.itemAnimator as? androidx.recyclerview.widget.SimpleItemAnimator)?.let { an ->
            an.supportsChangeAnimations = false
            an.addDuration = 200L; an.moveDuration = 240L
            an.removeDuration = 150L; an.changeDuration = 0L
        }

        if (addTo != null) {
            nameInput.visibility = View.GONE
            avatarView.visibility = View.GONE
            visBox.visibility = View.GONE
        } else {
            setupVisibility()
            nameInput.setHint(if (kind == "channel") R.string.channel_name_hint else R.string.group_name_hint)
            avatarView.text = if (kind == "channel") "#" else "+"
            avatarView.background.mutate().setColorFilter(
                Ui.accent(this), PorterDuff.Mode.SRC_IN
            )
        }

        findViewById<View>(R.id.g_back).setOnClickListener { finish() }
        findViewById<View>(R.id.g_done).setOnClickListener { submit() }

        loadContacts()
    }

    /**
     * Public / private switch. A public group or channel needs a public ID,
     * which is exactly what the web client asks for too, so both stay in sync.
     */
    private fun setupVisibility() {
        idInput.setHint(if (kind == "channel") R.string.channel_id_hint else R.string.group_id_hint)
        privBtn.setOnClickListener { applyVis(false) }
        pubBtn.setOnClickListener { applyVis(true) }
        idInput.addTextChangedListener(object : android.text.TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun afterTextChanged(e: android.text.Editable?) {
                val raw = e?.toString() ?: return
                val clean = raw.lowercase().filter { it.isDigit() || it == '_' || (it in 'a'..'z') }.take(32)
                if (clean != raw) {
                    idInput.removeTextChangedListener(this)
                    idInput.setText(clean)
                    idInput.setSelection(clean.length)
                    idInput.addTextChangedListener(this)
                }
            }
        })
        applyVis(false)
    }

    private fun applyVis(pub: Boolean) {
        isPublic = pub
        val accent = Ui.accent(this)
        val sub = ContextCompat.getColor(this, R.color.sub)
        val white = ContextCompat.getColor(this, R.color.white)
        Ui.surface(privBtn, if (pub) R.drawable.chip_off else R.drawable.chip_on)
        Ui.surface(pubBtn, if (pub) R.drawable.chip_on else R.drawable.chip_off)
        if (pub) Ui.tintBg(pubBtn, accent) else Ui.tintBg(privBtn, accent)
        privBtn.setTextColor(if (pub) sub else white)
        pubBtn.setTextColor(if (pub) white else sub)
        visHint.text = getString(
            if (kind == "channel") {
                if (pub) R.string.vis_hint_pub_channel else R.string.vis_hint_priv_channel
            } else {
                if (pub) R.string.vis_hint_pub_group else R.string.vis_hint_priv_group
            }
        )
        val target = if (pub) View.VISIBLE else View.GONE
        if (idRow.visibility != target) {
            if (App.animationsEnabled) {
                if (pub) {
                    idRow.visibility = View.VISIBLE
                    idRow.alpha = 0f
                    idRow.translationY = -10f
                    idRow.animate().alpha(1f).translationY(0f).setDuration(240L)
                        .setInterpolator(android.view.animation.DecelerateInterpolator()).start()
                } else {
                    idRow.animate().alpha(0f).translationY(-8f).setDuration(160L)
                        .withEndAction { idRow.visibility = View.GONE }.start()
                }
            } else {
                idRow.visibility = target
            }
        }
        val btn = if (pub) pubBtn else privBtn
        if (App.animationsEnabled) {
            btn.animate().cancel()
            btn.scaleX = 0.9f
            btn.scaleY = 0.9f
            btn.animate().scaleX(1f).scaleY(1f).setDuration(280L)
                .setInterpolator(android.view.animation.OvershootInterpolator(2.2f)).start()
        }
    }

    private fun loadContacts() {
        lifecycleScope.launch {
            try {
                val arr = withContext(Dispatchers.IO) { Api.contacts() }
                items.clear()
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    items.add(
                        ContactsActivity.U(
                            id = o.optString("id"),
                            name = o.optString("name"),
                            username = o.optString("username", ""),
                            online = o.optBoolean("online", false),
                            contact = true
                        )
                    )
                }
            } catch (e: Exception) {
                items.clear()
            }
            adapter.notifyDataSetChanged()
            empty.visibility = if (items.isEmpty()) View.VISIBLE else View.GONE
        }
    }

    private fun submit() {
        if (busy) return
        val ids = picked.toList()
        val target = addTo

        if (target != null) {
            if (ids.isEmpty()) {
                Toast.makeText(this, getString(R.string.choose_members), Toast.LENGTH_SHORT).show()
                return
            }
            busy = true
            lifecycleScope.launch {
                try {
                    withContext(Dispatchers.IO) { Api.addMembers(target, ids) }
                    Toast.makeText(this@NewGroupActivity, getString(R.string.saved_ok), Toast.LENGTH_SHORT).show()
                    finish()
                } catch (e: Exception) {
                    Toast.makeText(this@NewGroupActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
                } finally {
                    busy = false
                }
            }
            return
        }

        val title = nameInput.text.toString().trim()
        if (title.isEmpty()) {
            Toast.makeText(this, getString(R.string.empty_group_name), Toast.LENGTH_SHORT).show()
            return
        }
        val uname = idInput.text.toString().trim().lowercase().removePrefix("@")
        if (isPublic) {
            if (uname.isEmpty()) {
                Toast.makeText(this, getString(R.string.id_needed), Toast.LENGTH_SHORT).show()
                Ui.shake(idRow)
                return
            }
            if (!Regex("^[a-z0-9_]{3,32}$").matches(uname)) {
                Toast.makeText(this, getString(R.string.id_rule), Toast.LENGTH_SHORT).show()
                Ui.shake(idRow)
                return
            }
        }
        busy = true
        lifecycleScope.launch {
            try {
                val d = withContext(Dispatchers.IO) {
                    Api.createGroup(title, ids, kind, if (isPublic) uname else "", isPublic)
                }
                val i = Intent(this@NewGroupActivity, ChatActivity::class.java)
                i.putExtra("chatId", d.optString("id"))
                i.putExtra("title", d.optString("title", title))
                startActivity(i)
                finish()
            } catch (e: Exception) {
                Toast.makeText(this@NewGroupActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            } finally {
                busy = false
            }
        }
    }

    inner class PickAdapter : RecyclerView.Adapter<PickAdapter.VH>() {

        inner class VH(v: View) : RecyclerView.ViewHolder(v) {
            val avatar: TextView = v.findViewById(R.id.u_avatar)
            val name: TextView = v.findViewById(R.id.u_name)
            val sub: TextView = v.findViewById(R.id.u_sub)
            val check: ImageView = v.findViewById(R.id.u_check)
        }

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
            val v = LayoutInflater.from(parent.context).inflate(R.layout.item_user, parent, false)
            Ui.paintAccent(v)
            return VH(v)
        }

        override fun getItemCount(): Int = items.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            val u = items[position]
            Emoji.applyInto(holder.name, u.name)
            holder.sub.text = if (u.username.isNotBlank()) "@" + u.username else ""
            holder.avatar.text = if (u.name.isNotEmpty()) u.name.substring(0, 1) else "?"
            Ui.avatarPaint(holder.avatar, u.id)
            holder.check.visibility = if (picked.contains(u.id)) View.VISIBLE else View.GONE
            holder.check.setColorFilter(Ui.accent(this@NewGroupActivity))
            holder.itemView.setOnClickListener {
                if (picked.contains(u.id)) picked.remove(u.id) else picked.add(u.id)
                notifyItemChanged(position)
            }
        }
    }
}
