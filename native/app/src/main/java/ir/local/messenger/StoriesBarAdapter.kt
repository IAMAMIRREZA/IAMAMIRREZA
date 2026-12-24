package ir.local.messenger

import android.app.Activity
import android.content.Intent
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.TextView
import android.widget.Toast
import androidx.recyclerview.widget.RecyclerView
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class StoriesBarAdapter(
    private val activity: Activity,
    private val scope: CoroutineScope
) : RecyclerView.Adapter<StoriesBarAdapter.VH>() {

    val myStories = ArrayList<StoryItem>()
    val userGroups = ArrayList<UserStoryGroup>()

    inner class VH(v: View) : RecyclerView.ViewHolder(v) {
        val ring: StoryRingView = v.findViewById(R.id.story_ring)
        val avatar: TextView = v.findViewById(R.id.story_avatar)
        val avatarImg: ImageView = v.findViewById(R.id.story_avatar_img)
        val addBadge: TextView = v.findViewById(R.id.story_add_badge)
        val name: TextView = v.findViewById(R.id.story_user_name)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
        val v = LayoutInflater.from(parent.context).inflate(R.layout.item_story_thumb, parent, false)
        return VH(v)
    }

    override fun getItemCount(): Int = 1 + userGroups.size

    override fun onBindViewHolder(holder: VH, position: Int) {
        val isEn = Ui.locale(activity).language == "en"

        if (position == 0) {
            // My Story
            holder.ring.isMyStory = true
            holder.ring.hasStory = myStories.isNotEmpty()
            holder.ring.hasUnread = false
            holder.addBadge.visibility = View.VISIBLE
            holder.addBadge.setOnClickListener {
                activity.startActivity(Intent(activity, CreateStoryActivity::class.java))
            }
            holder.name.text = if (isEn) "My Story" else "استوری شما"

            val meName = Store.userName ?: "Me"
            val initial = meName.trim().take(1).uppercase()
            holder.avatar.text = initial
            Ui.avatarPaint(holder.avatar, Store.userId ?: "")
            val avatarUrl = Store.userAvatar
            if (!avatarUrl.isNullOrBlank()) {
                Media.avatarInto(holder.avatar, avatarUrl, initial)
            }

            holder.itemView.setOnClickListener {
                if (myStories.isNotEmpty()) {
                    val myGroup = UserStoryGroup(
                        userId = Store.userId ?: "",
                        userName = meName,
                        userAvatar = Store.userAvatar ?: "",
                        stories = myStories,
                        hasUnread = false
                    )
                    StoryViewerActivity.activeGroups = listOf(myGroup) + userGroups
                    StoryViewerActivity.launch(activity, 0, 0, holder.ring)
                } else {
                    activity.startActivity(Intent(activity, CreateStoryActivity::class.java))
                }
            }
            holder.itemView.setOnLongClickListener {
                activity.startActivity(Intent(activity, CreateStoryActivity::class.java))
                true
            }
        } else {
            // Contact Story
            val group = userGroups[position - 1]
            holder.ring.isMyStory = false
            holder.ring.hasStory = true
            holder.ring.hasUnread = group.hasUnread
            holder.addBadge.visibility = View.GONE
            holder.name.text = group.userName

            val initial = group.userName.trim().take(1).uppercase()
            holder.avatar.text = initial
            Ui.avatarPaint(holder.avatar, group.userId)
            if (group.userAvatar.isNotBlank()) {
                Media.avatarInto(holder.avatar, group.userAvatar, initial)
            }

            holder.itemView.setOnClickListener {
                val list = ArrayList<UserStoryGroup>()
                if (myStories.isNotEmpty()) {
                    val myGroup = UserStoryGroup(
                        userId = Store.userId ?: "",
                        userName = Store.userName ?: "Me",
                        userAvatar = Store.userAvatar ?: "",
                        stories = myStories,
                        hasUnread = false
                    )
                    list.add(myGroup)
                }
                list.addAll(userGroups)
                val targetIdx = if (myStories.isNotEmpty()) position else (position - 1)
                StoryViewerActivity.activeGroups = list
                StoryViewerActivity.launch(activity, targetIdx, 0, holder.ring)
            }

            holder.itemView.setOnLongClickListener {
                val items = arrayOf(if (isEn) "Hide stories from this contact" else "پنهان‌کردن استوری‌های این مخاطب")
                Ui.AccentBuilder(activity, R.style.AppDialog)
                    .setItems(items) { _, _ ->
                        scope.launch(Dispatchers.IO) {
                            try {
                                Api.hideStory(group.userId, true)
                                withContext(Dispatchers.Main) {
                                    Toast.makeText(activity, if (isEn) "Stories hidden" else "استوری‌های کاربر پنهان شد", Toast.LENGTH_SHORT).show()
                                    userGroups.removeAt(position - 1)
                                    notifyDataSetChanged()
                                }
                            } catch (_: Exception) {}
                        }
                    }
                    .show()
                true
            }
        }
    }
}
