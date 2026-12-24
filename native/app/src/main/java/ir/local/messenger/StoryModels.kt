package ir.local.messenger

import org.json.JSONArray
import org.json.JSONObject

data class StoryItem(
    val id: String,
    val userId: String,
    val userName: String,
    val userAvatar: String,
    val mediaUrl: String,
    val mediaKind: String,
    val caption: String,
    val duration: Int,
    val createdAt: Long,
    val expiresAt: Long,
    var isViewed: Boolean,
    var isLiked: Boolean,
    var likesCount: Int,
    var viewsCount: Int = 0
) {
    companion object {
        fun fromJson(o: JSONObject): StoryItem {
            val md = o.optJSONObject("media")
            return StoryItem(
                id = o.optString("id", ""),
                userId = o.optString("userId", ""),
                userName = o.optString("userName", ""),
                userAvatar = o.optString("userAvatar", ""),
                mediaUrl = md?.optString("url", "") ?: o.optString("url", ""),
                mediaKind = md?.optString("kind", "image") ?: "image",
                caption = o.optString("caption", ""),
                duration = o.optInt("duration", 5),
                createdAt = o.optLong("createdAt", 0L),
                expiresAt = o.optLong("expiresAt", 0L),
                isViewed = o.optBoolean("isViewed", false),
                isLiked = o.optBoolean("isLiked", false),
                likesCount = o.optInt("likesCount", 0),
                viewsCount = o.optInt("viewsCount", 0)
            )
        }
    }
}

data class UserStoryGroup(
    val userId: String,
    val userName: String,
    val userAvatar: String,
    val stories: MutableList<StoryItem>,
    var hasUnread: Boolean
)
