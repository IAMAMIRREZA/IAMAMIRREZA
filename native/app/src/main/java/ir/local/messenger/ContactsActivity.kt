package ir.local.messenger

import android.app.AlertDialog
import android.content.Intent
import android.graphics.PorterDuff
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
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
import org.json.JSONArray

class ContactsActivity : AppCompatActivity() {

    data class U(
        val id: String,
        val name: String,
        val username: String,
        val online: Boolean,
        val contact: Boolean,
        val avatar: String = "",
        val lastSeen: Long = 0L
    )

    private lateinit var list: RecyclerView
    private lateinit var search: EditText
    private lateinit var empty: TextView

    private val items = ArrayList<U>()
    private val adapter = UserAdapter()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_contacts)
        findViewById<android.view.View>(android.R.id.content).post { Ui.paintAccent(findViewById(android.R.id.content)) }
        Ui.edgeToEdge(this, findViewById(R.id.contacts_root))
        Ui.insetPad(findViewById(R.id.c_head), top = true)
        Ui.insetMargin(findViewById(R.id.tab_bar))
        Ui.insetPad(findViewById(R.id.c_list), bottom = true)
        TabBar.attach(this, TabBar.CONTACTS)

        list = findViewById(R.id.c_list)
        search = findViewById(R.id.c_search)
        empty = findViewById(R.id.c_empty)

        list.layoutManager = LinearLayoutManager(this)
        list.adapter = adapter
        BounceOverScroll.attach(list, 48f, 0.38f)
        list.setHasFixedSize(true)
        if (!App.animationsEnabled) list.itemAnimator = null
        list.setItemViewCacheSize(if (App.tier == App.TIER_LOW) 4 else 12)
        list.recycledViewPool.setMaxRecycledViews(0, if (App.tier == App.TIER_LOW) 12 else 26)
        (list.itemAnimator as? androidx.recyclerview.widget.SimpleItemAnimator)?.let { an ->
            an.supportsChangeAnimations = false
            an.addDuration = 200L; an.moveDuration = 240L
            an.removeDuration = 150L; an.changeDuration = 0L
        }

        findViewById<View>(R.id.c_back).setOnClickListener { onBackPressed() }
        findViewById<View>(R.id.c_add).setOnClickListener { addByIdDialog() }
        findViewById<View>(R.id.c_phone).setOnClickListener { importFromPhonebook() }

        search.addTextChangedListener(object : TextWatcher {
            override fun afterTextChanged(s: Editable?) {
                val q = s?.toString()?.trim() ?: ""
                if (q.length >= 3) findUser(q) else loadContacts()
            }
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
        })

        loadContacts()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        val i = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        startActivity(i)
        finish()
        if (Ui.animationsEnabled) {
            overridePendingTransition(R.anim.tab_in, R.anim.tab_out)
        } else {
            overridePendingTransition(0, 0)
        }
    }

    private fun parse(arr: JSONArray, contact: Boolean): ArrayList<U> {
        val out = ArrayList<U>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            out.add(
                U(
                    id = o.optString("id"),
                    name = o.optString("name"),
                    username = o.optString("username", ""),
                    online = o.optBoolean("online", false),
                    contact = contact,
                    avatar = o.optString("avatar", ""),
                    lastSeen = o.optLong("lastSeen", 0L)
                )
            )
        }
        return out
    }

    private fun loadContacts() {
        lifecycleScope.launch {
            try {
                val arr = withContext(Dispatchers.IO) { Api.contacts() }
                items.clear()
                items.addAll(parse(arr, true))
            } catch (e: Exception) {
                items.clear()
            }
            adapter.notifyDataSetChanged()
            empty.setText(R.string.no_contacts)
            empty.visibility = if (items.isEmpty()) View.VISIBLE else View.GONE
        }
    }

    private fun findUser(q: String) {
        lifecycleScope.launch {
            try {
                val arr = withContext(Dispatchers.IO) { Api.users(q) }
                items.clear()
                items.addAll(parse(arr, false))
            } catch (e: Exception) {
                items.clear()
            }
            adapter.notifyDataSetChanged()
            empty.setText(R.string.user_not_found)
            empty.visibility = if (items.isEmpty()) View.VISIBLE else View.GONE
        }
    }

    private fun openChat(u: U) {
        lifecycleScope.launch {
            try {
                val d = withContext(Dispatchers.IO) { Api.privateChat(u.id) }
                val i = Intent(this@ContactsActivity, ChatActivity::class.java)
                i.putExtra("chatId", d.optString("id"))
                i.putExtra("title", d.optString("title", u.name))
                startActivity(i)
                finish()
            } catch (e: Exception) {
                Toast.makeText(this@ContactsActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun addByIdDialog() {
        val input = EditText(this)
        input.hint = getString(R.string.add_by_id_hint)
        input.setSingleLine(true)
        val pad = (16 * resources.displayMetrics.density).toInt()
        val wrap = android.widget.FrameLayout(this)
        wrap.setPadding(pad, pad / 2, pad, 0)
        wrap.addView(input)
        Ui.AccentBuilder(this)
            .setTitle(R.string.add_by_id_title)
            .setView(wrap)
            .setNegativeButton(R.string.cancel, null)
            .setPositiveButton(R.string.add_contact) { _, _ ->
                val q = input.text.toString().trim().trimStart('@')
                if (q.isNotEmpty()) addById(q)
            }
            .show()
    }

    private fun addById(q: String) {
        lifecycleScope.launch {
            try {
                val arr = withContext(Dispatchers.IO) { Api.users(q) }
                var found: org.json.JSONObject? = null
                for (i in 0 until arr.length()) {
                    val u = arr.optJSONObject(i) ?: continue
                    val un = u.optString("username", "")
                    if (un.equals(q, true) || u.optString("id", "") == q) {
                        found = u
                        break
                    }
                }
                if (found == null && arr.length() == 1) found = arr.optJSONObject(0)
                val target = found
                if (target == null) {
                    Toast.makeText(this@ContactsActivity, R.string.user_not_found, Toast.LENGTH_SHORT).show()
                    return@launch
                }
                withContext(Dispatchers.IO) { Api.setContact(target.optString("id", ""), true) }
                Toast.makeText(this@ContactsActivity, R.string.contact_added_ok, Toast.LENGTH_SHORT).show()
                search.setText("")
                loadContacts()
            } catch (e: Exception) {
                Toast.makeText(this@ContactsActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
        }
    }

    /*
     * ============================================================
     *
     * ============================================================
     */
    private val contactsPerm = registerForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) scanPhonebook()
        else Toast.makeText(this, R.string.phone_perm_needed, Toast.LENGTH_LONG).show()
    }

    private fun importFromPhonebook() {
        val ok = ContextCompat.checkSelfPermission(
            this, android.Manifest.permission.READ_CONTACTS
        ) == android.content.pm.PackageManager.PERMISSION_GRANTED
        if (ok) scanPhonebook()
        else contactsPerm.launch(android.Manifest.permission.READ_CONTACTS)
    }

    private fun scanPhonebook() {
        Toast.makeText(this, R.string.phone_scanning, Toast.LENGTH_SHORT).show()
        val country = Phone.byIso(Store.phoneCountry) ?: Phone.guess()
        lifecycleScope.launch {
            val hashes = withContext(Dispatchers.IO) { readPhonebook(country) }
            if (hashes.isEmpty()) {
                Toast.makeText(this@ContactsActivity, R.string.phone_no_valid, Toast.LENGTH_SHORT).show()
                return@launch
            }
            try {
                val arr = withContext(Dispatchers.IO) { Api.matchContacts(hashes) }
                if (arr.length() == 0) {
                    Toast.makeText(this@ContactsActivity, R.string.phone_none_found, Toast.LENGTH_LONG).show()
                    return@launch
                }
                Toast.makeText(
                    this@ContactsActivity,
                    getString(R.string.phone_found, Presence.faNum(arr.length().toString())),
                    Toast.LENGTH_LONG
                ).show()
                search.setText("")
                loadContacts()
            } catch (e: Exception) {
                Toast.makeText(this@ContactsActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun readPhonebook(country: Phone.Country): List<String> {
        val out = LinkedHashSet<String>()
        try {
            val cur = contentResolver.query(
                android.provider.ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                arrayOf(android.provider.ContactsContract.CommonDataKinds.Phone.NUMBER),
                null, null, null
            ) ?: return emptyList()
            cur.use { c ->
                while (c.moveToNext() && out.size < 2000) {
                    val raw = c.getString(0) ?: continue
                    val r = Phone.normalize(country, raw)
                    if (r.ok && r.e164.isNotEmpty()) {
                        val h = Phone.hash(r.e164)
                        if (h.isNotEmpty()) out.add(h)
                    }
                }
            }
        } catch (e: Throwable) {
            return emptyList()
        }
        return out.toList()
    }

    private fun toggleContact(u: U) {
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.setContact(u.id, !u.contact) }
                Toast.makeText(this@ContactsActivity, getString(R.string.saved_ok), Toast.LENGTH_SHORT).show()
                search.setText("")
                loadContacts()
            } catch (e: Exception) {
                Toast.makeText(this@ContactsActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun userMenu(u: U) {
        val second = getString(if (u.contact) R.string.remove_contact else R.string.add_contact)
        val options = arrayOf<CharSequence>(getString(R.string.open_chat), second)
        Ui.AccentBuilder(this)
            .setTitle(u.name)
            .setItems(options) { _, which ->
                if (which == 0) openChat(u) else toggleContact(u)
            }
            .show()
    }

    inner class UserAdapter : RecyclerView.Adapter<UserAdapter.VH>() {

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
            holder.itemView.animate().cancel()
            holder.itemView.alpha = 1f
            holder.itemView.translationY = 0f
            Emoji.applyInto(holder.name, u.name)
            holder.sub.text = Presence.text(this@ContactsActivity, u.online, u.lastSeen)
            holder.sub.setTextColor(
                ContextCompat.getColor(
                    this@ContactsActivity,
                    if (u.online) R.color.online else R.color.sub
                )
            )
            val initial = if (u.name.isNotEmpty()) u.name.substring(0, 1) else "?"
            Ui.avatarPaint(holder.avatar, u.id)
            holder.avatar.text = initial
            Media.avatarInto(holder.avatar, u.avatar, initial)
            holder.check.visibility = View.GONE
            holder.itemView.setOnClickListener { openChat(u) }
            holder.itemView.setOnLongClickListener {
                userMenu(u)
                true
            }
        }
    }
}
