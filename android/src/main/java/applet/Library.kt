package applet

import android.net.Uri
import androidx.compose.runtime.*
import computer.nirvana.moksha.client.Codec
import computer.nirvana.moksha.sdk.Session
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

internal object Json : Codec<JSONObject> {
    override fun encode(value: JSONObject) = value.toString()
    override fun decode(json: String) = JSONObject(json)
}

private const val BASE = "/v1/namespaces/hn"
private fun JSONArray.objects() = List(length()) { getJSONObject(it) }
private fun JSONArray.strings() = List(length()) { getString(it) }

class Library {
    lateinit var session: Session
    private val gate = Mutex()
    private var ready = false
    private var indexed = false
    var folders by mutableStateOf<List<JSONObject>>(emptyList())
    var ids by mutableStateOf<Set<String>>(emptySet())
    var entries by mutableStateOf<List<JSONObject>>(emptyList())
    var after by mutableStateOf("")
    var filter by mutableStateOf("all")
    var query by mutableStateOf("")
    var removed by mutableStateOf<JSONObject?>(null)
    var counts by mutableStateOf(JSONObject())

    private suspend fun request(method: String, path: String, body: JSONObject? = null, optional: Boolean = false): JSONObject? {
        val args = JSONObject().put("method", method).put("path", BASE + path).put("body", body)
        val reply = session.call("library", "request", args, Json, Json, 30000)
        val status = reply.getInt("status")
        if (optional && status == 404) return null
        if (status !in 200..299) throw LibraryError(when (status) {
            400 -> "Check the name, folders or note."
            409 -> "This entry changed or the name is taken. Reload before editing."
            else -> "Couldn’t open this record. Try again."
        })
        return reply.optJSONObject("body")
    }

    private suspend fun refresh() {
        if (!ready) {
            request("PUT", "", JSONObject().put("label", "Hacker News"))
            ready = true
        }
        val result = requireNotNull(request("GET", ""))
        folders = result.getJSONArray("folders").objects()
        counts = result.getJSONObject("counts")
        if (filter !in listOf("all", "unfiled") && folders.none { it.text("id") == filter }) filter = "all"
    }

    suspend fun load() = gate.withLock {
        refresh()
        // This install is the sole writer. Save and remove update ids under the same lock.
        if (indexed && counts.getInt("all") == ids.size) return@withLock
        val seen = mutableSetOf<String>()
        var cursor = ""
        do {
            val page = requireNotNull(request("GET", "/bookmark-ids?limit=500" +
                if (cursor.isEmpty()) "" else "&after=" + Uri.encode(cursor)))
            seen.addAll(page.getJSONArray("itemIds").strings())
            val next = page.text("next")
            check(next.isEmpty() || next > cursor)
            cursor = next
        } while (cursor.isNotEmpty() && seen.size < 50000)
        ids = seen
        indexed = true
    }

    suspend fun list(append: Boolean = false) = gate.withLock {
        val selected = filter
        val text = query
        val url = Uri.Builder().appendQueryParameter("limit", "10")
        if (selected != "all") url.appendQueryParameter("folder", selected)
        if (text.isNotBlank()) url.appendQueryParameter("q", text.trim())
        if (append && after.isNotEmpty()) url.appendQueryParameter("after", after)
        val page = requireNotNull(request("GET", "/bookmarks?" + url.build().encodedQuery))
        if (filter != selected || query != text) return@withLock
        val rows = page.getJSONArray("bookmarks").objects()
        entries = if (append) (entries + rows).distinctBy { it.text("itemId") } else rows
        after = page.text("next")
    }

    suspend fun find(id: String) = gate.withLock {
        request("GET", "/bookmarks/" + Uri.encode(id), optional = true)
    }

    suspend fun folder(old: JSONObject?, name: String?) = gate.withLock {
        val path = "/folders"
        when {
            old == null -> request("POST", path, JSONObject().put("name", name).put("id", UUID.randomUUID().toString()))
            name == null -> request("DELETE", path + "/" + Uri.encode(old.getString("id")) + "?revision=" + old.getLong("revision"))
            else -> request("PUT", path + "/" + Uri.encode(old.getString("id")), JSONObject()
                .put("name", name).put("color", old.text("color")).put("revision", old.getLong("revision")))
        }
        refresh()
    }

    suspend fun remove(entry: JSONObject) = gate.withLock {
        val id = entry.getString("itemId")
        request("DELETE", "/bookmarks/" + Uri.encode(id) + "?revision=" + entry.getLong("revision"))
        ids = ids - id
        removed = entry
        refresh()
    }

    suspend fun save(story: JSONObject, previous: JSONObject?, note: String, folderIds: Set<String>,
                     restore: JSONObject? = null) = gate.withLock {
        val id = story.getString("id")
        require(id.matches(Regex("[1-9][0-9]{0,19}")))
        val discussion = "https://news.ycombinator.com/item?id=" + id
        val snapshot = restore?.getJSONObject("snapshot") ?: previous?.getJSONObject("snapshot") ?: JSONObject()
            .put("kind", "hn.story").put("v", 1).put("itemId", id).put("discussionUrl", discussion)
            .put("articleUrl", story.opt("articleUrl") ?: JSONObject.NULL).put("submitter", story.opt("submitter") ?: JSONObject.NULL)
            .put("title", story.getString("title")).put("truncated", false).put("capturedAtMs", System.currentTimeMillis())
        val body = JSONObject().put("url", discussion).put("snapshot", snapshot)
            .put("searchText", snapshot.text("title") + " " + snapshot.text("submitter") + " " + snapshot.text("articleUrl"))
            .put("folderIds", JSONArray(folderIds.toList())).put("note", note)
            .put("revision", previous?.getLong("revision") ?: JSONObject.NULL)
        if (restore != null) body.put("savedAtMs", restore.getLong("savedAtMs"))
        request("PUT", "/bookmarks/" + id, body)
        ids = ids + id
        removed = null
        refresh()
    }

    suspend fun undo() {
        val old = removed ?: return
        val valid = folders.map { it.text("id") }.toSet()
        save(old.story(), null, old.text("note"), old.folderIds().intersect(valid), old)
    }
}

fun JSONObject.folderIds() = optJSONArray("folderIds")?.strings()?.toSet().orEmpty()
fun JSONObject.story(): JSONObject {
    val snapshot = getJSONObject("snapshot")
    require(snapshot.text("kind") == "hn.story" && snapshot.optInt("v") == 1 && snapshot.text("itemId") == text("itemId"))
    val story = JSONObject(snapshot.toString()).put("id", getString("itemId"))
    // Snapshots keep the link but not its domain.
    if (story.text("domain").isEmpty()) runCatching { java.net.URI(story.text("articleUrl")).host }.getOrNull()
        ?.let { story.put("domain", it.removePrefix("www.")) }
    return story
}

class LibraryError(message: String) : Exception(message)
