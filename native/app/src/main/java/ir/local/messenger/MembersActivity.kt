package ir.local.messenger

import android.content.Intent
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
import org.json.JSONObject

class MembersActivity : AppCompatActivity() {

    data class M(
        val id: String,
        val name: String,
        val username: String,
        val avatar: String,
        val role: String,
        val title: String,
        val online: Boolean,
        val lastSeen: Long
    )

    private lateinit var list: RecyclerView
    private lateinit var search: EditText
    private lateinit var empty: TextView
    private lateinit var head: TextView

    private val all = ArrayList<M>()
    private val shown = ArrayList<M>()
    private val adapter = Adp()

    private var chatId = ""
    private var chatType = "group"
    private var creatorId = ""
    private var iAmAdmin = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        chatId = intent.getStringExtra("chatId") ?: ""
        chatType = intent.getStringExtra("chatType") ?: "group"
        if (chatId.isBlank()) { finish(); return }

        setContentView(R.layout.activity_members)
        findViewById<android.view.View>(android.R.id.content).post { Ui.paintAccent(findViewById(android.R.id.content)) }
        Ui.edgeToEdge(this, findViewById(R.id.mb_root))
        Ui.insetPad(findViewById(R.id.mb_head), top = true)
        Ui.insetPad(findViewById(R.id.mb_list), bottom = true)

        list = findViewById(R.id.mb_list)
        search = findViewById(R.id.mb_search)
        empty = findViewById(R.id.mb_empty)
        head = findViewById(R.id.mb_title)

        head.setText(if (chatType == "channel") R.string.subscribers_title else R.string.members_title)
        findViewById<View>(R.id.mb_back).setOnClickListener { finish() }
        Ui.press(findViewById(R.id.mb_back))

        list.layoutManager = LinearLayoutManager(this)
        list.adapter = adapter
        BounceOverScroll.attach(list, 50f, 0.40f)
        list.setHasFixedSize(true)
        if (!App.animationsEnabled) list.itemAnimator = null
        list.setItemViewCacheSize(if (App.tier == App.TIER_LOW) 6 else 16)
        list.recycledViewPool.setMaxRecycledViews(0, if (App.tier == App.TIER_LOW) 12 else 26)

        search.addTextChangedListener(object : android.text.TextWatcher {
            override fun afterTextChanged(s: android.text.Editable?) = filter()
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
        })

        findViewById<View>(R.id.mb_add).setOnClickListener {
            val i = Intent(this, NewGroupActivity::class.java)
            i.putExtra("addTo", chatId)
            startActivity(i)
        }

        load()
    }

    override fun onResume() {
        super.onResume()
        load()
    }

    private fun load() {
        lifecycleScope.launch {
            val res = try {
                withContext(Dispatchers.IO) { Api.members(chatId) }
            } catch (e: Exception) {
                empty.setText(R.string.members_load_failed)
                empty.visibility = View.VISIBLE
                return@launch
            }
            creatorId = res.optString("creatorId", res.optString("ownerId", ""))
            val myRole = res.optString("myRole", "")
            iAmAdmin = myRole == "owner" || myRole == "admin" || Store.superAdmin
            findViewById<View>(R.id.mb_add).visibility =
                if (iAmAdmin) View.VISIBLE else View.GONE

            val adminSet = HashSet<String>()
            res.optJSONArray("admins")?.let { a ->
                for (i in 0 until a.length()) {
                    val v = a.optString(i, "")
                    if (v.isNotBlank()) adminSet.add(v)
                }
            }
            val titles = res.optJSONObject("titles")
            val arr = res.optJSONArray("members")
            all.clear()
            if (arr != null) {
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    val id = o.optString("id")
                    if (id.isBlank()) continue
                    val raw = titles?.optString(id, "") ?: ""
                    val role = when {
                        id == creatorId -> "owner"
                        adminSet.contains(id) || o.optString("role", "") == "admin" -> "admin"
                        else -> o.optString("role", "member")
                    }
                    all.add(
                        M(
                            id = id,
                            name = o.optString("name", getString(R.string.no_name)),
                            username = o.optString("username", ""),
                            avatar = o.optString("avatar", ""),
                            role = role,
                            title = if (raw == "null") "" else raw,
                            online = o.optBoolean("online", false),
                            lastSeen = o.optLong("lastSeen", 0L)
                        )
                    )
                }
            }
            all.sortWith(
                compareBy(
                    { if (it.role == "owner") 0 else if (it.role == "admin") 1 else 2 },
                    { it.name.lowercase() }
                )
            )
            head.text = getString(
                if (chatType == "channel") R.string.subscribers_title else R.string.members_title
            ) + " · " + Presence.faNum(all.size.toString())
            filter()
        }
    }

    private fun filter() {
        val q = search.text.toString().trim()
        shown.clear()
        for (m in all) {
            if (q.isEmpty() ||
                m.name.contains(q, ignoreCase = true) ||
                m.username.contains(q, ignoreCase = true)
            ) shown.add(m)
        }
        adapter.notifyDataSetChanged()
        empty.setText(if (all.isEmpty()) R.string.members_none else R.string.nothing_found)
        empty.visibility = if (shown.isEmpty()) View.VISIBLE else View.GONE
    }

    private fun openChat(m: M) {
        if (m.id == Store.userId) return
        lifecycleScope.launch {
            try {
                val d = withContext(Dispatchers.IO) { Api.privateChat(m.id) }
                val i = Intent(this@MembersActivity, ChatActivity::class.java)
                i.putExtra("chatId", d.optString("id"))
                i.putExtra("title", d.optString("title", m.name))
                startActivity(i)
            } catch (e: Exception) {
                Toast.makeText(this@MembersActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun memberMenu(m: M) {
        if (!iAmAdmin || m.id == creatorId || m.id == Store.userId) { openChat(m); return }
        val isAdm = m.role == "admin"
        val items = if (isAdm) {
            arrayOf(
                getString(R.string.open_chat),
                getString(R.string.edit_admin_rights),
                getString(R.string.member_title),
                getString(R.string.revoke_admin),
                getString(R.string.remove_member)
            )
        } else {
            arrayOf(
                getString(R.string.open_chat),
                getString(R.string.make_admin),
                getString(R.string.restrict_member),
                getString(R.string.remove_member)
            )
        }
        Ui.AccentBuilder(this)
            .setTitle(m.name)
            .setItems(items) { _, which ->
                if (isAdm) {
                    when (which) {
                        0 -> openChat(m)
                        1 -> editAdminRights(m)
                        2 -> askTitle(m)
                        3 -> setAdmin(m, false)
                        4 -> kick(m)
                    }
                } else {
                    when (which) {
                        0 -> openChat(m)
                        1 -> editAdminRights(m)
                        2 -> restrictMember(m)
                        3 -> kick(m)
                    }
                }
            }
            .show()
    }

    private fun editAdminRights(m: M) {
        val keys = arrayOf("changeInfo", "deleteMessages", "banUsers", "inviteUsers", "pinMessages", "manageCall", "addAdmins")
        val labels = arrayOf(
            getString(R.string.admin_right_change_info),
            getString(R.string.admin_right_delete_messages),
            getString(R.string.admin_right_ban_users),
            getString(R.string.admin_right_invite_users),
            getString(R.string.admin_right_pin_messages),
            getString(R.string.admin_right_manage_call),
            getString(R.string.admin_right_add_admins)
        )
        val checked = booleanArrayOf(true, true, true, true, true, true, false)
        Ui.AccentBuilder(this)
            .setTitle(getString(R.string.edit_admin_rights) + " — " + m.name)
            .setMultiChoiceItems(labels, checked) { _, which, isChecked ->
                checked[which] = isChecked
            }
            .setPositiveButton(R.string.save) { _, _ ->
                val rightsObj = JSONObject()
                for (i in keys.indices) {
                    rightsObj.put(keys[i], checked[i])
                }
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.setAdmin(chatId, m.id, true, rightsObj) }
                        Toast.makeText(this@MembersActivity, getString(R.string.admin_rights_saved), Toast.LENGTH_SHORT).show()
                        load()
                    } catch (e: Exception) {
                        Toast.makeText(this@MembersActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun restrictMember(m: M) {
        val keys = arrayOf("sendMessages", "sendMedia", "sendStickers", "sendPolls", "embedLinks", "addMembers", "pinMessages", "changeInfo")
        val labels = arrayOf(
            getString(R.string.member_right_send_messages),
            getString(R.string.member_right_send_media),
            getString(R.string.member_right_send_stickers),
            getString(R.string.member_right_send_polls),
            getString(R.string.member_right_embed_links),
            getString(R.string.member_right_add_members),
            getString(R.string.member_right_pin_messages),
            getString(R.string.member_right_change_info)
        )
        val checked = booleanArrayOf(true, true, true, true, true, true, false, false)
        Ui.AccentBuilder(this)
            .setTitle(getString(R.string.restrict_member) + " — " + m.name)
            .setMultiChoiceItems(labels, checked) { _, which, isChecked ->
                checked[which] = isChecked
            }
            .setPositiveButton(R.string.save) { _, _ ->
                val rightsObj = JSONObject()
                for (i in keys.indices) {
                    rightsObj.put(keys[i], checked[i])
                }
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.restrict(chatId, m.id, rightsObj, 0L) }
                        Toast.makeText(this@MembersActivity, getString(R.string.restrictions_saved), Toast.LENGTH_SHORT).show()
                        load()
                    } catch (e: Exception) {
                        Toast.makeText(this@MembersActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun setAdmin(m: M, on: Boolean) {
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.setAdmin(chatId, m.id, on) }
                load()
            } catch (e: Exception) {
                Toast.makeText(this@MembersActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun kick(m: M) {
        Ui.AccentBuilder(this)
            .setMessage(getString(R.string.remove_member) + " — " + m.name)
            .setPositiveButton(R.string.confirm) { _, _ ->
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.kick(chatId, m.id) }
                        load()
                    } catch (e: Exception) {
                        Toast.makeText(this@MembersActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun askTitle(m: M) {
        val input = EditText(this)
        input.setSingleLine(true)
        input.hint = getString(R.string.member_title_hint)
        input.setText(m.title)
        val pad = (16 * resources.displayMetrics.density).toInt()
        val wrap = android.widget.FrameLayout(this)
        wrap.setPadding(pad, pad / 2, pad, 0)
        wrap.addView(input)
        val dlg = Ui.AccentBuilder(this)
            .setTitle(R.string.member_title)
            .setView(wrap)
            .setNegativeButton(R.string.cancel, null)
            .setPositiveButton(R.string.save) { _, _ ->
                val v = input.text.toString().trim()
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.memberTitle(chatId, m.id, v) }
                        Toast.makeText(
                            this@MembersActivity,
                            getString(R.string.member_title_saved),
                            Toast.LENGTH_SHORT
                        ).show()
                        load()
                    } catch (e: Exception) {
                        Toast.makeText(this@MembersActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
                    }
                }
            }
            .create()
        dlg.show()
        Ui.tintDialog(dlg)
    }

    inner class Adp : RecyclerView.Adapter<Adp.VH>() {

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

        override fun getItemCount(): Int = shown.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            val m = shown[position]
            holder.itemView.animate().cancel()
            holder.itemView.alpha = 1f
            val initial = if (m.name.isNotEmpty()) m.name.substring(0, 1) else "?"
            Emoji.applyInto(holder.name, m.name)
            Ui.avatarPaint(holder.avatar, m.id)
            holder.avatar.text = initial
            Media.avatarInto(holder.avatar, m.avatar, initial)
            val tag = when {
                m.title.isNotBlank() -> m.title
                m.role == "owner" -> getString(R.string.owner_tag)
                m.role == "admin" -> getString(R.string.admin_tag)
                else -> ""
            }
            val presence = Presence.text(this@MembersActivity, m.online, m.lastSeen)
            holder.sub.text = when {
                tag.isNotBlank() && m.username.isNotBlank() -> tag + " · @" + m.username
                tag.isNotBlank() -> tag
                m.username.isNotBlank() -> "@" + m.username
                else -> presence
            }
            holder.sub.setTextColor(
                ContextCompat.getColor(
                    this@MembersActivity,
                    if (tag.isNotBlank()) R.color.accent else R.color.sub
                )
            )
            holder.check.visibility = View.GONE
            holder.itemView.setOnClickListener { openChat(m) }
            holder.itemView.setOnLongClickListener {
                memberMenu(m)
                true
            }
        }
    }
}
