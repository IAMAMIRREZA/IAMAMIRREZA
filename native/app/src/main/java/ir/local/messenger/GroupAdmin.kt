package ir.local.messenger

/*
 * ============================================================
 * Group and channel administration
 *
 * The Android counterpart of the web management panel. Built in code rather
 * than from a layout file so it stays in step with the panel on the web
 * without a second set of XML to keep aligned.
 *
 * Reached by a long press on the chat header of any group or channel where
 * the signed-in account holds administrator rights.
 * ============================================================
 */

import android.app.Activity
import android.app.Dialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.widget.ArrayAdapter
import android.widget.CheckBox
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** A right an administrator may hold. `only` pins it to one kind of chat. */
private class Right(val key: String, val label: Int, val only: String? = null)

private val ADMIN_RIGHTS = listOf(
    Right("changeInfo", R.string.right_change_info),
    Right("postMessages", R.string.right_post_messages, "channel"),
    Right("editMessages", R.string.right_edit_messages, "channel"),
    Right("deleteMessages", R.string.right_delete_messages),
    Right("banUsers", R.string.right_ban_users),
    Right("inviteUsers", R.string.right_invite_users),
    Right("pinMessages", R.string.right_pin_messages),
    Right("manageCall", R.string.right_manage_call),
    Right("addAdmins", R.string.right_add_admins),
    Right("anonymous", R.string.right_anonymous)
)

private val MEMBER_RIGHTS = listOf(
    Right("sendMessages", R.string.mright_send_messages),
    Right("sendMedia", R.string.mright_send_media),
    Right("sendVoice", R.string.nui_group_voice),
    Right("sendStickers", R.string.mright_send_stickers),
    Right("sendPolls", R.string.mright_send_polls),
    Right("embedLinks", R.string.mright_embed_links),
    Right("addMembers", R.string.mright_add_members),
    Right("pinMessages", R.string.mright_pin_messages),
    Right("changeInfo", R.string.mright_change_info)
)

private val ACTION_LABELS = mapOf(
    "admin.promote" to R.string.act_promote,
    "admin.demote" to R.string.act_demote,
    "member.ban" to R.string.act_ban,
    "member.kick" to R.string.act_kick,
    "member.unban" to R.string.act_unban,
    "member.restrict" to R.string.act_restrict,
    "member.unrestrict" to R.string.act_unrestrict,
    "link.create" to R.string.act_link_create,
    "link.revoke" to R.string.act_link_revoke,
    "link.delete" to R.string.act_link_delete,
    "link.edit" to R.string.act_link_edit,
    "request.approve" to R.string.act_request_approve,
    "request.decline" to R.string.act_request_decline
)

object GroupAdmin {

    fun open(a: Activity, chatId: String, chatType: String) {
        Sheet(a, chatId, chatType).show()
    }

    private class Sheet(
        private val a: Activity,
        private val chatId: String,
        private val chatType: String
    ) {

        private var dialog: Dialog? = null
        private lateinit var tabRow: LinearLayout
        private lateinit var body: LinearLayout
        private var info: JSONObject = JSONObject()
        private var tab = "members"
        private var renderGeneration = 0
        private val accountScope = Notice.scope()
        private var writing = false

        private val stamp = SimpleDateFormat("yyyy/MM/dd HH:mm", Ui.locale(a))

        // ------------------------------------------------------------ chrome

        private fun dp(n: Int): Int = (n * a.resources.displayMetrics.density).toInt()
        private fun col(id: Int): Int = Accent.col(a, id)
        private fun s(id: Int): String = a.getString(id)

        private fun toast(m: String) {
            if (m.isNotEmpty()) Toast.makeText(a, m, Toast.LENGTH_SHORT).show()
        }

        fun show() {
            val d = Dialog(a)
            d.requestWindowFeature(Window.FEATURE_NO_TITLE)

            val card = LinearLayout(a)
            card.orientation = LinearLayout.VERTICAL
            card.setPadding(0, dp(8), 0, 0)
            Ui.surface(card, R.drawable.sheet_bg)

            val grab = View(a)
            val gp = LinearLayout.LayoutParams(dp(36), dp(4))
            gp.gravity = Gravity.CENTER_HORIZONTAL
            gp.bottomMargin = dp(8)
            grab.layoutParams = gp
            grab.setBackgroundResource(R.drawable.grabber)
            card.addView(grab)

            val head = TextView(a)
            head.text = s(R.string.ga_title)
            head.textSize = 17f
            head.setTypeface(head.typeface, Typeface.BOLD)
            head.setTextColor(col(R.color.text))
            head.setPadding(dp(18), 0, dp(18), dp(10))
            card.addView(head)

            tabRow = LinearLayout(a)
            tabRow.orientation = LinearLayout.HORIZONTAL
            tabRow.setPadding(dp(12), 0, dp(12), dp(8))
            val scroller = HorizontalScrollView(a)
            scroller.isHorizontalScrollBarEnabled = false
            scroller.addView(tabRow)
            card.addView(scroller)

            body = LinearLayout(a)
            body.orientation = LinearLayout.VERTICAL
            body.setPadding(dp(18), 0, dp(18), dp(22))
            val scroll = ScrollView(a)
            scroll.isFillViewport = true
            scroll.addView(body)
            val sp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                (a.resources.displayMetrics.heightPixels * 0.70).toInt()
            )
            scroll.layoutParams = sp
            card.addView(scroll)

            d.setContentView(card)
            d.window?.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
            d.window?.setLayout(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
            d.window?.setGravity(Gravity.BOTTOM)
            dialog = d
            Glass.blurWindow(d.window)
            d.show()
            d.window?.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            d.window?.setGravity(Gravity.BOTTOM)
            Glass.blurWindow(d.window)
            Ui.insetPad(card, bottom = true)
            Ui.paintAccent(card)
            Ui.readable(card)
            Ui.reglass(card)

            reload { paint() }
        }

        private fun chip(label: String, on: Boolean, badge: Int, fn: () -> Unit): TextView {
            val t = TextView(a)
            t.text = if (badge > 0) "$label  $badge" else label
            t.textSize = 13f
            t.setTypeface(t.typeface, Typeface.BOLD)
            t.setPadding(dp(14), dp(8), dp(14), dp(8))
            t.setTextColor(if (on) col(R.color.on_accent) else col(R.color.sub))
            Ui.surface(t, if (on) R.drawable.chip_on else R.drawable.chip_off)
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT
            )
            lp.marginEnd = dp(6)
            t.layoutParams = lp
            t.isClickable = true
            Ui.press(t)
            t.setOnClickListener { fn() }
            return t
        }

        private fun section(label: String) {
            val t = TextView(a)
            t.text = label
            t.textSize = 14f
            t.setTypeface(t.typeface, Typeface.BOLD)
            t.setTextColor(col(R.color.sub))
            t.setPadding(0, dp(16), 0, dp(6))
            body.addView(t)
        }

        private fun note(label: String) {
            val t = TextView(a)
            t.text = label
            t.textSize = 14f
            t.setTextColor(col(R.color.sub))
            t.setPadding(0, dp(10), 0, dp(2))
            body.addView(t)
        }

        private fun empty(label: String) {
            val t = TextView(a)
            t.text = label
            t.textSize = 14f
            t.gravity = Gravity.CENTER
            t.setTextColor(col(R.color.sub))
            t.setPadding(0, dp(34), 0, dp(34))
            body.addView(t)
        }

        private fun check(label: String, on: Boolean, locked: Boolean): CheckBox {
            val c = CheckBox(a)
            c.text = label
            c.textSize = 14f
            c.isChecked = on
            c.isEnabled = !locked
            c.setTextColor(col(R.color.text))
            c.setPadding(0, dp(6), 0, dp(6))
            body.addView(c)
            return c
        }

        private fun input(label: String, value: String, digits: Boolean): EditText {
            val l = TextView(a)
            l.text = label
            l.textSize = 14f
            l.setTextColor(col(R.color.sub))
            l.setPadding(0, dp(12), 0, dp(4))
            body.addView(l)
            val e = EditText(a)
            e.setText(value)
            e.textSize = 14f
            e.setTextColor(col(R.color.text))
            e.inputType = if (digits) InputType.TYPE_CLASS_NUMBER else InputType.TYPE_CLASS_TEXT
            body.addView(e)
            return e
        }

        private fun spinner(label: String, labels: List<String>, chosen: Int): Spinner {
            val l = TextView(a)
            l.text = label
            l.textSize = 14f
            l.setTextColor(col(R.color.sub))
            l.setPadding(0, dp(12), 0, dp(4))
            body.addView(l)
            val sp = Spinner(a)
            sp.adapter = ArrayAdapter(a, android.R.layout.simple_spinner_dropdown_item, labels)
            if (chosen in labels.indices) sp.setSelection(chosen)
            body.addView(sp)
            return sp
        }

        private fun person(name: String, sub: String, host: LinearLayout = body): LinearLayout {
            val row = LinearLayout(a)
            row.orientation = LinearLayout.VERTICAL
            row.setPadding(0, dp(9), 0, dp(9))

            val n = TextView(a)
            n.text = name
            n.textSize = 15f
            n.setTypeface(n.typeface, Typeface.BOLD)
            n.setTextColor(col(R.color.text))
            row.addView(n)

            if (sub.isNotEmpty()) {
                val t = TextView(a)
                t.text = sub
                t.textSize = 14f
                t.setTextColor(col(R.color.sub))
                t.setPadding(0, dp(2), 0, 0)
                row.addView(t)
            }

            val acts = LinearLayout(a)
            acts.orientation = LinearLayout.HORIZONTAL
            acts.setPadding(0, dp(6), 0, 0)
            val actionsScroll = HorizontalScrollView(a)
            actionsScroll.isHorizontalScrollBarEnabled = false
            actionsScroll.addView(acts)
            row.addView(actionsScroll)
            row.tag = acts
            host.addView(row)

            val line = View(a)
            line.layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1))
            line.setBackgroundColor(col(R.color.divider))
            host.addView(line)
            return row
        }

        private fun act(host: LinearLayout, label: String, danger: Boolean, fn: () -> Unit) {
            val t = TextView(a)
            t.text = label
            t.textSize = 13.5f
            t.setTypeface(t.typeface, Typeface.BOLD)
            t.setPadding(dp(14), dp(8), dp(14), dp(8))
            t.setTextColor(if (danger) Color.WHITE else col(R.color.text))
            Ui.surface(t, if (danger) R.drawable.btn_danger else R.drawable.btn_tonal)
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT
            )
            lp.marginEnd = dp(8)
            t.layoutParams = lp
            t.gravity = Gravity.CENTER
            t.isClickable = true
            t.isFocusable = true
            t.setOnClickListener { if (!writing && Notice.scope() == accountScope) fn() }
            Ui.press(t)
            host.addView(t)
        }

        private fun bar(): LinearLayout {
            val b = LinearLayout(a)
            b.orientation = LinearLayout.HORIZONTAL
            b.setPadding(0, dp(18), 0, dp(4))
            val scroll = HorizontalScrollView(a)
            scroll.isHorizontalScrollBarEnabled = false
            scroll.addView(b)
            body.addView(scroll)
            return b
        }

        private fun backButton() {
            val t = TextView(a)
            t.text = s(R.string.ga_back)
            t.textSize = 13f
            t.setTypeface(t.typeface, Typeface.BOLD)
            t.setTextColor(col(R.color.text))
            t.setBackgroundColor(col(R.color.card))
            t.setPadding(dp(13), dp(7), dp(13), dp(7))
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT
            )
            lp.topMargin = dp(6)
            lp.bottomMargin = dp(6)
            t.layoutParams = lp
            t.setOnClickListener { paint() }
            body.addView(t)
        }

        // ------------------------------------------------------------ network

        private fun enc(v: String): String = URLEncoder.encode(v, "UTF-8")

        private fun bg(work: () -> JSONObject, done: (JSONObject) -> Unit) {
            if (Notice.scope() != accountScope) { dialog?.dismiss(); return }
            val generation = renderGeneration
            Thread {
                try {
                    val r = work()
                    a.runOnUiThread {
                        if (!a.isFinishing && Notice.scope() == accountScope && dialog?.isShowing == true && generation == renderGeneration) done(r)
                    }
                } catch (e: Exception) {
                    a.runOnUiThread { if (dialog?.isShowing == true && generation == renderGeneration) toast(s(R.string.nui_load_error)) }
                }
            }.start()
        }

        private fun mutate(work: () -> JSONObject, done: (JSONObject) -> Unit) {
            if (writing || Notice.scope() != accountScope) return
            writing = true
            bg({
                try { work() } finally { a.runOnUiThread { writing = false } }
            }, done)
        }

        private fun reload(then: () -> Unit) {
            bg({
                val r = Api.members(chatId)
                // /members on the LAN backend omits slowMode; chatFull supplies it.
                val detail = r.optJSONObject("chat") ?: try { Api.chatFull(chatId).optJSONObject("chat") } catch (_: Exception) { null }
                if (detail != null) for (key in listOf("slowMode", "myRights", "perms", "type", "creatorId")) {
                    if (detail.has(key) && !detail.isNull(key)) r.put(key, detail.opt(key))
                }
                r.put("type", chatType)
                r
            }) { r ->
                info = r
                val meId = me()
                val isCreator = isOwner() || Store.superAdmin
                val adminIds = ids("admins")
                val isAdm = isCreator || adminIds.contains(meId) || can("changeInfo")
                if (!isAdm) {
                    toast(a.getString(R.string.only_admins))
                    dialog?.dismiss()
                    return@bg
                }
                then()
            }
        }

        /** Refresh, repaint, and tell the user in one step. */
        private fun after(msg: String) {
            toast(msg)
            reload { paint() }
        }

        // -------------------------------------------------------------- model

        private fun me(): String = Store.userId ?: ""

        private fun isOwner(): Boolean = info.optString("creatorId") == me()

        private fun myRights(): JSONObject {
            if (isOwner() || Store.superAdmin) return JSONObject().apply {
                for (r in ADMIN_RIGHTS) put(r.key, true)
            }
            val direct = info.optJSONObject("myRights")
            if (direct != null) return direct
            return JSONObject().apply {
                for (r in ADMIN_RIGHTS) put(r.key, Rights.adminMay(info, me(), r.key))
            }
        }

        private fun can(right: String): Boolean = myRights().optBoolean(right, false)

        private fun canModerate(id: String): Boolean = id.isNotBlank() && id != me() &&
            id != info.optString("creatorId") && can("banUsers") &&
            (!ids("admins").contains(id) || isOwner() || Store.superAdmin)

        private fun canEditAdmin(id: String): Boolean {
            if (id.isBlank() || id == me() || id == info.optString("creatorId")) return false
            if (isOwner() || Store.superAdmin) return true
            if (!can("addAdmins")) return false
            val held = info.optJSONObject("rights")?.optJSONObject(id) ?: return true
            val by = held.optString("by")
            return (by.isBlank() || by == me()) && ADMIN_RIGHTS.none { held.optBoolean(it.key) && !can(it.key) }
        }

        private fun dismissAdmin(id: String, name: String) {
            if (!canEditAdmin(id)) return
            Ui.AccentBuilder(a).setMessage(a.getString(R.string.nui_group_demote_confirm, name))
                .setNegativeButton(R.string.cancel, null)
                .setPositiveButton(R.string.confirm) { _, _ ->
                    mutate({ Api.call("admins", JSONObject().put("chatId", chatId).put("userId", id).put("promote", false)) }) {
                        after(s(R.string.ga_done))
                    }
                }.show()
        }

        private fun ids(name: String): List<String> {
            val out = ArrayList<String>()
            val arr = info.optJSONArray(name) ?: return out
            for (i in 0 until arr.length()) out.add(arr.optString(i))
            return out
        }

        private fun time(ts: Long): String = if (ts <= 0L) "" else stamp.format(Date(ts))

        private fun roleOf(id: String): String {
            if (info.optString("creatorId") == id) return s(R.string.ga_owner)
            if (ids("admins").contains(id)) {
                val t = info.optJSONObject("titles")?.optString(id) ?: ""
                return if (t.isNotEmpty()) t else s(R.string.ga_admin)
            }
            if (Rights.restrictionOf(info, id) != null) return s(R.string.ga_restricted)
            return s(R.string.ga_member)
        }

        // --------------------------------------------------------------- tabs

        private fun paint() {
            renderGeneration++
            tabRow.removeAllViews()

            val tabs = ArrayList<Triple<String, String, Int>>()
            tabs.add(Triple("members", s(R.string.ga_tab_members), 0))
            tabs.add(Triple("admins", s(R.string.ga_tab_admins), 0))
            if (can("banUsers")) {
                tabs.add(Triple("removed", s(R.string.ga_tab_removed), info.optInt("removedCount")))
            }
            if (can("inviteUsers")) {
                tabs.add(Triple("requests", s(R.string.ga_tab_requests), info.optInt("requestCount")))
                tabs.add(Triple("links", s(R.string.ga_tab_links), 0))
            }
            if (can("changeInfo")) tabs.add(Triple("perms", s(R.string.ga_tab_perms), 0))
            tabs.add(Triple("log", s(R.string.ga_tab_log), 0))

            if (tabs.none { it.first == tab }) tab = "members"
            for (t in tabs) {
                tabRow.addView(chip(t.second, tab == t.first, t.third) {
                    tab = t.first
                    paint()
                })
            }

            body.removeAllViews()
            when (tab) {
                "admins" -> viewAdmins()
                "removed" -> viewRemoved()
                "requests" -> viewRequests()
                "links" -> viewLinks()
                "perms" -> viewPerms()
                "log" -> viewLog()
                else -> viewMembers()
            }
            Ui.paintAccent(body)
            Ui.readable(body)
            Ui.reglass(body)
        }

        private fun viewMembers() {
            if (info.optBoolean("membersHidden")) {
                empty(s(R.string.ga_members_private))
                return
            }
            val arr = info.optJSONArray("members") ?: JSONArray()
            section(s(R.string.ga_tab_members) + "  " + info.optInt("count", arr.length()))
            if (arr.length() == 0) {
                empty(s(R.string.ga_no_members))
                return
            }
            val admins = ids("admins")
            val owner = info.optString("creatorId")
            val order = (0 until arr.length()).map { arr.optJSONObject(it) ?: JSONObject() }
                .sortedBy {
                    val id = it.optString("id")
                    if (id == owner) 0 else if (admins.contains(id)) 1 else 2
                }

            val isEn = Ui.locale(a).language == "en"
            val searchWrap = LinearLayout(a).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                val padH = dp(14)
                val padV = dp(6)
                setPadding(padH, padV, padH, padV)
                background = ContextCompat.getDrawable(a, R.drawable.composer_bg)
                val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(42)).apply {
                    topMargin = dp(4)
                    bottomMargin = dp(10)
                }
                layoutParams = lp
            }
            val searchIcon = android.widget.ImageView(a).apply {
                setImageResource(R.drawable.ic_search)
                setColorFilter(col(R.color.sub))
                val lp = LinearLayout.LayoutParams(dp(18), dp(18)).apply {
                    marginEnd = dp(8)
                }
                layoutParams = lp
            }
            searchWrap.addView(searchIcon)
            val searchInput = EditText(a).apply {
                hint = if (isEn) "Search members..." else "جستجوی اعضا..."
                setHintTextColor(col(R.color.sub))
                setTextColor(col(R.color.text))
                textSize = 14f
                background = null
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            }
            searchWrap.addView(searchInput)
            body.addView(searchWrap)

            val memberListBox = LinearLayout(a).apply {
                orientation = LinearLayout.VERTICAL
            }
            body.addView(memberListBox)

            fun renderRows(q: String) {
                memberListBox.removeAllViews()
                val needle = q.trim().lowercase(Locale.ROOT)
                val filtered = if (needle.isBlank()) order else order.filter {
                    val name = it.optString("name", "").lowercase(Locale.ROOT)
                    val uname = it.optString("username", "").lowercase(Locale.ROOT)
                    name.contains(needle) || uname.contains(needle)
                }
                if (filtered.isEmpty()) {
                    val noMatch = TextView(a).apply {
                        text = if (isEn) "No matching members found" else "کاربری پیدا نشد"
                        textSize = 13.5f
                        setTextColor(col(R.color.sub))
                        gravity = Gravity.CENTER
                        setPadding(0, dp(24), 0, dp(24))
                    }
                    memberListBox.addView(noMatch)
                    return
                }
                for (u in filtered) {
                    val id = u.optString("id")
                    val uname = u.optString("username")
                    val sub = roleOf(id) + (if (uname.isNotEmpty()) "  @$uname" else "")
                    val row = person(u.optString("name", id), sub, memberListBox)
                    val acts = row.tag as LinearLayout
                    if (id == me() || id == owner) continue
                    if (canEditAdmin(id)) {
                        val label = if (admins.contains(id)) R.string.ga_edit_rights else R.string.ga_promote
                        act(acts, s(label), false) { editAdmin(u) }
                    }
                    if (canModerate(id)) {
                        if (!admins.contains(id)) act(acts, s(R.string.ga_restrict), false) { editRestriction(u) }
                        act(acts, s(R.string.ga_remove), true) { removeMember(u) }
                    }
                }
            }

            searchInput.addTextChangedListener(object : android.text.TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, b: Int, c: Int, d: Int) {}
                override fun onTextChanged(s: CharSequence?, b: Int, c: Int, d: Int) {}
                override fun afterTextChanged(s: android.text.Editable?) {
                    renderRows(s?.toString() ?: "")
                }
            })

            renderRows("")
        }

        private fun viewAdmins() {
            val byId = HashMap<String, JSONObject>()
            val arr = info.optJSONArray("members") ?: JSONArray()
            for (i in 0 until arr.length()) {
                val u = arr.optJSONObject(i) ?: continue
                byId[u.optString("id")] = u
            }
            section(s(R.string.ga_tab_admins))
            val owner = info.optString("creatorId")
            if (owner.isNotEmpty()) {
                val u = byId[owner]
                person(u?.optString("name", owner) ?: owner,
                    s(R.string.ga_owner) + "  " + s(R.string.ga_all_rights))
            }
            val admins = ids("admins").filter { it != owner }
            if (admins.isEmpty()) note(s(R.string.ga_no_admins))
            for (id in admins) {
                val u = byId[id] ?: JSONObject().put("id", id).put("name", id)
                val held = info.optJSONObject("rights")?.optJSONObject(id)
                var n = ADMIN_RIGHTS.size - 2
                if (held != null) n = ADMIN_RIGHTS.count { held.optBoolean(it.key, false) }
                val title = info.optJSONObject("titles")?.optString(id) ?: ""
                val sub = (if (title.isNotEmpty()) "$title  " else "") + n + " " + s(R.string.ga_rights_n)
                val row = person(u.optString("name", id), sub)
                val acts = row.tag as LinearLayout
                if (!canEditAdmin(id)) continue
                act(acts, s(R.string.ga_edit_rights), false) { editAdmin(u) }
                act(acts, s(R.string.ga_dismiss), true) { dismissAdmin(id, u.optString("name", id)) }
            }
            note(s(R.string.ga_admin_hint))
        }

        private fun editAdmin(u: JSONObject) {
            val id = u.optString("id")
            if (!canEditAdmin(id)) return
            renderGeneration++
            val held = info.optJSONObject("rights")?.optJSONObject(id)
            val already = ids("admins").contains(id)
            body.removeAllViews()
            backButton()
            person(u.optString("name", id), u.optString("username"))
            section(s(R.string.ga_rights))

            val boxes = LinkedHashMap<String, CheckBox>()
            for (r in ADMIN_RIGHTS) {
                if (r.only != null && r.only != chatType) continue
                val on = if (held != null) held.optBoolean(r.key, false)
                else r.key != "addAdmins" && r.key != "anonymous"
                boxes[r.key] = check(s(r.label), on, !can(r.key))
            }

            section(s(R.string.ga_custom_title))
            val title = input(s(R.string.ga_custom_title_hint),
                info.optJSONObject("titles")?.optString(id) ?: "", false)
            title.filters = arrayOf(android.text.InputFilter.LengthFilter(16))
            note(s(R.string.ga_custom_title_note) + " " + s(R.string.nui_group_title_limit))

            val b = bar()
            act(b, s(if (already) R.string.ga_save_rights else R.string.ga_promote), false) {
                val want = JSONObject()
                var any = false
                for ((k, v) in boxes) {
                    want.put(k, v.isChecked)
                    if (v.isChecked) any = true
                }
                if (!any) {
                    toast(s(R.string.ga_pick_right))
                } else {
                    mutate({
                        Api.call("admins", JSONObject()
                            .put("chatId", chatId).put("userId", id)
                            .put("rights", want)
                            .put("title", title.text.toString().trim()))
                    }) { after(s(R.string.ga_done)) }
                }
            }
            if (already) {
                act(b, s(R.string.ga_dismiss), true) { dismissAdmin(id, u.optString("name", id)) }
            }
        }

        private fun editRestriction(u: JSONObject) {
            val id = u.optString("id")
            if (!canModerate(id) || ids("admins").contains(id)) return
            renderGeneration++
            val res = Rights.restrictionOf(info, id)
            body.removeAllViews()
            backButton()
            person(u.optString("name", id), u.optString("username"))
            section(s(R.string.ga_can_do))

            val boxes = LinkedHashMap<String, CheckBox>()
            for (r in MEMBER_RIGHTS) {
                val on = if (res == null) true else res.optBoolean(r.key, true)
                boxes[r.key] = check(s(r.label), on, false)
            }

            val spans = mutableListOf(0L, 3600L, 86400L, 604800L, 2592000L)
            val labels = mutableListOf(
                s(R.string.ga_forever), s(R.string.ga_1h), s(R.string.ga_1d),
                s(R.string.ga_1w), s(R.string.ga_1m)
            )
            section(s(R.string.ga_duration))
            var currentUntil = res?.optLong("until", 0L) ?: 0L
            if (currentUntil in 1..9_999_999_999L) currentUntil *= 1000L
            if (currentUntil > System.currentTimeMillis()) {
                spans.add(0, -1L)
                labels.add(0, s(R.string.nui_group_keep_until) + " · " + time(currentUntil))
            }
            val sp = spinner(s(R.string.ga_duration_note), labels, 0)
            note(s(R.string.nui_group_restrict_defaults))

            val b = bar()
            act(b, s(R.string.ga_apply), false) {
                val want = JSONObject()
                for ((k, v) in boxes) want.put(k, v.isChecked)
                val secs = spans[sp.selectedItemPosition.coerceIn(0, spans.size - 1)]
                mutate({
                    Api.call("restrict", JSONObject()
                        .put("chatId", chatId).put("userId", id)
                        .put("rights", want)
                        .put("until", if (secs == -1L) currentUntil else if (secs > 0L) System.currentTimeMillis() + secs * 1000L else 0L))
                }) { after(s(R.string.ga_done)) }
            }
            if (res != null) {
                act(b, s(R.string.ga_lift), false) {
                    mutate({
                        Api.call("restrict", JSONObject()
                            .put("chatId", chatId).put("userId", id).put("clear", true))
                    }) { after(s(R.string.ga_done)) }
                }
            }
        }

        private fun removeMember(u: JSONObject) {
            val id = u.optString("id")
            if (!canModerate(id)) return
            renderGeneration++
            body.removeAllViews()
            backButton()
            person(u.optString("name", id), u.optString("username"))
            section(s(R.string.ga_remove_title))
            val why = input(s(R.string.ga_reason), "", false)
            val b = bar()
            act(b, s(R.string.ga_remove_ban), true) {
                mutate({
                    Api.call("kick", JSONObject()
                        .put("chatId", chatId).put("userId", id)
                        .put("ban", true).put("reason", why.text.toString().trim()))
                }) { after(s(R.string.ga_done)) }
            }
            act(b, s(R.string.ga_remove_only), false) {
                mutate({
                    Api.call("kick", JSONObject()
                        .put("chatId", chatId).put("userId", id)
                        .put("ban", false).put("reason", why.text.toString().trim()))
                }) { after(s(R.string.ga_done)) }
            }
            note(s(R.string.ga_remove_note))
        }

        private fun viewRemoved() {
            note(s(R.string.ga_loading))
            bg({ Api.call("banned?chatId=" + enc(chatId)) }) { r ->
                body.removeAllViews()
                val arr = r.optJSONArray("removed") ?: JSONArray()
                section(s(R.string.ga_tab_removed) + "  " + arr.length())
                if (arr.length() == 0) {
                    empty(s(R.string.ga_no_removed))
                    return@bg
                }
                for (i in 0 until arr.length()) {
                    val row = arr.optJSONObject(i) ?: continue
                    val user = row.optJSONObject("user") ?: JSONObject()
                    val uid = user.optString("id")
                    val parts = ArrayList<String>()
                    val byName = row.optString("byName")
                    if (byName.isNotEmpty()) parts.add(s(R.string.ga_by) + " " + byName)
                    val at = time(row.optLong("at"))
                    if (at.isNotEmpty()) parts.add(at)
                    val reason = row.optString("reason")
                    if (reason.isNotEmpty()) parts.add(reason)
                    val p = person(user.optString("name", uid), parts.joinToString("  "))
                    val acts = p.tag as LinearLayout
                    act(acts, s(R.string.ga_unban), false) {
                        mutate({
                            Api.call("unban", JSONObject().put("chatId", chatId).put("userId", uid))
                        }) { after(s(R.string.ga_done)) }
                    }
                    act(acts, s(R.string.ga_bring_back), false) {
                        mutate({
                            Api.call("unban", JSONObject()
                                .put("chatId", chatId).put("userId", uid).put("invite", true))
                        }) { after(s(R.string.ga_done)) }
                    }
                }
                note(s(R.string.ga_removed_note))
                Ui.paintAccent(body)
            Ui.readable(body)
            Ui.reglass(body)
            }
        }

        private fun viewRequests() {
            note(s(R.string.ga_loading))
            bg({ Api.call("requests?chatId=" + enc(chatId)) }) { r ->
                body.removeAllViews()
                val arr = r.optJSONArray("requests") ?: JSONArray()
                section(s(R.string.ga_requests_title) + "  " + arr.length())
                if (arr.length() == 0) {
                    empty(s(R.string.ga_no_requests))
                    note(s(R.string.ga_requests_note))
                    return@bg
                }
                for (i in 0 until arr.length()) {
                    val row = arr.optJSONObject(i) ?: continue
                    val user = row.optJSONObject("user") ?: JSONObject()
                    val uid = user.optString("id")
                    val p = person(user.optString("name", uid), time(row.optLong("at")))
                    val acts = p.tag as LinearLayout
                    act(acts, s(R.string.ga_approve), false) {
                        mutate({
                            Api.call("requests", JSONObject()
                                .put("chatId", chatId).put("userId", uid).put("approve", true))
                        }) { after(s(R.string.ga_done)) }
                    }
                    act(acts, s(R.string.ga_decline), true) {
                        mutate({
                            Api.call("requests", JSONObject()
                                .put("chatId", chatId).put("userId", uid).put("approve", false))
                        }) { after(s(R.string.ga_done)) }
                    }
                }
                Ui.paintAccent(body)
            Ui.readable(body)
            Ui.reglass(body)
            }
        }

        private fun viewLinks() {
            note(s(R.string.ga_loading))
            bg({ Api.call("links?chatId=" + enc(chatId)) }) { r ->
                body.removeAllViews()
                section(s(R.string.ga_new_link))
                val name = input(s(R.string.ga_link_name), "", false)
                val caps = listOf(0, 1, 10, 50, 100)
                val capLabels = listOf(
                    s(R.string.ga_unlimited), "1", "10", "50", "100"
                )
                val cap = spinner(s(R.string.ga_limit), capLabels, 0)
                val lives = listOf(0L, 3600L, 86400L, 604800L)
                val liveLabels = listOf(
                    s(R.string.ga_never), s(R.string.ga_1h), s(R.string.ga_1d), s(R.string.ga_1w)
                )
                val life = spinner(s(R.string.ga_expires), liveLabels, 0)
                val ask = check(s(R.string.ga_approval), false, false)
                val b = bar()
                act(b, s(R.string.ga_create), false) {
                    val secs = lives[life.selectedItemPosition.coerceIn(0, lives.size - 1)]
                    mutate({
                        Api.call("links", JSONObject()
                            .put("chatId", chatId).put("action", "create")
                            .put("name", name.text.toString().trim())
                            .put("limit", caps[cap.selectedItemPosition.coerceIn(0, caps.size - 1)])
                            .put("expires", if (secs > 0L) System.currentTimeMillis() + secs * 1000L else 0L)
                            .put("approval", ask.isChecked))
                    }) {
                        toast(s(R.string.ga_done))
                        paint()
                    }
                }

                val arr = r.optJSONArray("links") ?: JSONArray()
                section(s(R.string.ga_tab_links) + "  " + arr.length())
                for (i in 0 until arr.length()) {
                    val l = arr.optJSONObject(i) ?: continue
                    val code = l.optString("code")
                    val flags = ArrayList<String>()
                    if (l.optBoolean("primary")) flags.add(s(R.string.ga_primary))
                    if (l.optBoolean("revoked")) flags.add(s(R.string.ga_revoked))
                    else if (!l.optBoolean("usable", true)) flags.add(s(R.string.ga_expired))
                    if (l.optBoolean("approval")) flags.add(s(R.string.ga_needs_approval))

                    val head = l.optString("name").ifEmpty {
                        if (l.optBoolean("primary")) s(R.string.ga_primary_link) else s(R.string.ga_invite_link)
                    }
                    val meta = ArrayList<String>()
                    val limit = l.optInt("limit")
                    meta.add(l.optInt("used").toString() + (if (limit > 0) " / $limit" else ""))
                    val exp = time(l.optLong("expires"))
                    if (exp.isNotEmpty()) meta.add(s(R.string.ga_until) + " " + exp)
                    val byName = l.optString("byName")
                    if (byName.isNotEmpty()) meta.add(s(R.string.ga_by) + " " + byName)

                    val p = person(
                        head + (if (flags.isEmpty()) "" else "  \u00b7 " + flags.joinToString(" \u00b7 ")),
                        (Api.abs(l.optString("link")) ?: "") + "\n" + meta.joinToString("  \u00b7  ")
                    )
                    val acts = p.tag as LinearLayout
                    act(acts, s(R.string.ga_copy), false) {
                        val cm = a.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        cm.setPrimaryClip(ClipData.newPlainText("link", Api.abs(l.optString("link")) ?: ""))
                        toast(s(R.string.ga_copied))
                    }
                    if (!l.optBoolean("revoked")) {
                        act(acts, s(R.string.ga_revoke), true) {
                            mutate({
                                Api.call("links", JSONObject()
                                    .put("chatId", chatId).put("action", "revoke").put("code", code))
                            }) {
                                toast(s(R.string.ga_done))
                                paint()
                            }
                        }
                    }
                    if (!l.optBoolean("primary")) {
                        act(acts, s(R.string.ga_delete_link), true) {
                            mutate({
                                Api.call("links", JSONObject()
                                    .put("chatId", chatId).put("action", "delete").put("code", code))
                            }) {
                                toast(s(R.string.ga_done))
                                paint()
                            }
                        }
                    }
                }
                Ui.paintAccent(body)
            Ui.readable(body)
            Ui.reglass(body)
            }
        }

        private fun viewPerms() {
            val perms = info.optJSONObject("perms") ?: JSONObject()
            section(s(R.string.ga_default_perms))
            val boxes = LinkedHashMap<String, CheckBox>()
            for (r in MEMBER_RIGHTS) {
                val on = if (r.key == "changeInfo" || r.key == "pinMessages") {
                    perms.optBoolean(r.key, true)
                } else {
                    perms.optBoolean(r.key, true)
                }
                boxes[r.key] = check(s(r.label), on, false)
            }
            val slows = mutableListOf(0, 10, 30, 60, 300, 900, 3600)
            val slowLabels = mutableListOf(
                s(R.string.ga_slow_off), s(R.string.ga_10s), s(R.string.ga_30s),
                s(R.string.ga_1min), s(R.string.ga_5min), s(R.string.ga_15min), s(R.string.ga_1h)
            )
            section(s(R.string.ga_slow_mode))
            val currentSlow = info.optInt("slowMode", 0).coerceIn(0, 3600)
            if (!slows.contains(currentSlow)) {
                slows.add(currentSlow)
                slowLabels.add(a.getString(R.string.nui_group_slow_custom, Ui.number(currentSlow.toString())))
            }
            val sp = spinner(s(R.string.ga_slow_note), slowLabels, slows.indexOf(currentSlow))
            val b = bar()
            act(b, s(R.string.ga_save), false) {
                val want = JSONObject()
                for ((k, v) in boxes) want.put(k, v.isChecked)
                mutate({
                    Api.call("chatSettings", JSONObject()
                        .put("chatId", chatId).put("perms", want)
                        .put("slowMode", slows[sp.selectedItemPosition.coerceIn(0, slows.size - 1)]))
                }) { after(s(R.string.ga_done)) }
            }
            note(s(R.string.ga_perms_note))
        }

        private fun viewLog() {
            note(s(R.string.ga_loading))
            bg({ Api.call("actions?chatId=" + enc(chatId) + "&limit=150") }) { r ->
                body.removeAllViews()
                val arr = r.optJSONArray("actions") ?: JSONArray()
                section(s(R.string.ga_tab_log) + "  " + r.optInt("count", arr.length()))
                if (arr.length() == 0) {
                    empty(s(R.string.ga_no_actions))
                    return@bg
                }
                for (i in 0 until arr.length()) {
                    val e = arr.optJSONObject(i) ?: continue
                    val kind = e.optString("kind")
                    val what = ACTION_LABELS[kind]?.let { s(it) } ?: kind
                    val who = e.optString("targetName")
                    val parts = ArrayList<String>()
                    val byName = e.optString("byName")
                    if (byName.isNotEmpty()) parts.add(s(R.string.ga_by) + " " + byName)
                    val at = time(e.optLong("at"))
                    if (at.isNotEmpty()) parts.add(at)
                    person(
                        (if (who.isNotEmpty()) "$who \u2014 " else "") + what,
                        parts.joinToString("  \u00b7  ")
                    )
                }
                Ui.paintAccent(body)
            Ui.readable(body)
            Ui.reglass(body)
            }
        }
    }
}
