package applet

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.*
import androidx.compose.ui.text.font.*
import androidx.compose.ui.unit.*
import org.json.JSONArray
import org.json.JSONObject

fun Reader.screenTitle() = chosen?.title ?: when {
    path == "/submit" || path == "@post" -> "Post"
    path.startsWith("@reply:") -> "Reply"
    path == "@me" -> "Me"
    path == "@settings" -> "Settings"
    path == "@save" -> "Save story"
    path == "@saved" -> "Saved"
    path == "@folders" -> "Folders"
    searching -> "Search"
    profile != null || route == "/user" -> "Profile"
    route == "/item" -> "Discussion"
    route == "/from" -> path.substringAfter("site=")
    else -> detail?.text("title") ?: "Hacker News"
}

private fun Reader.link(context: Context, value: String) {
    if (value.length > 2048) return
    val url = runCatching { java.net.URI(value) }.getOrNull() ?: return
    if (url.scheme !in listOf("https", "http") || url.host == null || url.rawUserInfo != null) return
    if (url.rawAuthority == "news.ycombinator.com" && url.scheme == "https") {
        val id = Uri.parse(value).getQueryParameter("id").orEmpty()
        when {
            url.rawPath == "/item" && revealComment(url.rawFragment ?: id) -> return
            url.rawPath == "/item" && id.matches(Regex("[1-9][0-9]{0,19}")) -> item(id)
            url.rawPath == "/user" && id.matches(Regex("[A-Za-z0-9_-]{1,64}")) -> user(id)
            url.rawPath in listOf("/newsguidelines.html", "/newsfaq.html", "/formatdoc", "/lists", "/leaders") -> open(url.rawPath)
            url.rawPath in listOf("/vote", "/flag", "/hide", "/fave", "/logout", "/r", "/comment", "/submitlink") ->
                failure = "Use the corresponding Hacker News action instead."
            else -> site(url.rawPath.ifEmpty { "/" } + (url.rawQuery?.let { "?$it" } ?: ""))
        }
    } else {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(value)).addCategory(Intent.CATEGORY_BROWSABLE)
        try { context.startActivity(intent) }
        catch (_: android.content.ActivityNotFoundException) { failure = "No browser available" }
    }
}

@Composable
fun StoryTitle(row: JSONObject, reader: Reader) {
    val context = LocalContext.current
    val url = row.text("articleUrl")
    Label(row.text("title"), Modifier.clickable {
        if (url.isEmpty()) reader.item(row.text("id")) else reader.link(context, url)
    }, weight = FontWeight.Medium)
}

@Composable
private fun Rich(parts: JSONArray?, reader: Reader) {
    if (parts == null || parts.length() == 0) return
    val context = LocalContext.current
    val foreground = ink
    val link = accent
    val scale = readingScale.current
    val content = remember(parts, context, foreground, link) {
        buildAnnotatedString {
            for (i in 0 until parts.length()) {
                val part = parts.getJSONObject(i)
                val url = part.text("href")
                if (url.isNotEmpty()) pushLink(LinkAnnotation.Clickable(url) { reader.link(context, url) })
                withStyle(SpanStyle(
                    color = if (url.isEmpty()) foreground else link,
                    fontFamily = if (part.optBoolean("code")) FontFamily.Monospace else FontFamily.Default,
                    fontWeight = if (part.optBoolean("strong")) FontWeight.Bold else FontWeight.Normal,
                    fontStyle = if (part.optBoolean("em")) FontStyle.Italic else FontStyle.Normal
                )) { append(part.text("text")) }
                if (url.isNotEmpty()) pop()
            }
        }
    }
    SelectionContainer {
        BasicText(content, Modifier.padding(vertical = 8.dp), style = TextStyle(fontSize = (16 * scale).sp, lineHeight = (24 * scale).sp))
    }
}

internal fun visibleThread(rows: List<JSONObject>, collapsed: Map<String, Boolean>): List<JSONObject> {
    if (collapsed.isEmpty()) return rows
    var skipBelow = Int.MAX_VALUE
    return rows.filter { row ->
        val depth = row.optInt("depth")
        if (depth > skipBelow) false else {
            skipBelow = if (collapsed.containsKey(row.text("id"))) depth else Int.MAX_VALUE
            true
        }
    }
}

@Composable
fun Comment(row: JSONObject, reader: Reader) {
    val author = row.text("author")
    val depth = row.optInt("depth").coerceIn(0, 7)
    val id = row.text("id")
    val rails = listOf(accent, Color(0xff194dff), Color(0xff087e76), Color(0xff99670d))
    Column(Modifier.fillMaxWidth().padding(start = (16 + depth * 14).dp, end = 16.dp, top = 8.dp)
        .drawBehind {
            if (depth > 0) {
                val x = -10.dp.toPx()
                drawLine(rails[(depth - 1) % rails.size], Offset(x, 0f), Offset(x, size.height), 2.dp.toPx())
            }
        }) {
        if (reader.collapsed.containsKey(id)) {
            val hidden = remember(reader.rows, id) {
                val rows = reader.rows.orEmpty()
                val index = rows.indexOfFirst { it.text("id") == id }
                var end = index + 1
                while (index >= 0 && end < rows.size && rows[end].optInt("depth") > row.optInt("depth")) end++
                end - index
            }
            Control("[+$hidden] " + author + " · Comment collapsed") { reader.collapsed.remove(id) }
            return@Column
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Label(author.ifEmpty { "Deleted" }, Modifier.clickable(enabled = author.isNotBlank()) {
                reader.user(author)
            }, 14, accent, FontWeight.Bold)
            if (author.isNotEmpty() && author == reader.detail?.optJSONObject("head")?.optJSONObject("story")?.text("submitter"))
                Label("OP", size = 13, color = accent, weight = FontWeight.Bold)
            Label(compactAge(row.text("age")), Modifier.clickable { reader.item(row.text("id")) }, 14, muted)
        }
        Rich(row.optJSONArray("parts"), reader)
        FlowRow {
            Vote(row, reader)
            if (row.text("parent").isNotBlank()) Control("Parent") {
                val parent = row.text("parent")
                if (!reader.revealComment(parent)) reader.item(parent)
            }
            Control("Thread") { reader.item(id) }
            if (reader.route == "/item") Control("Collapse") { reader.collapsed[id] = true }
            if (row.optBoolean("canReply")) Control("Reply") { reader.open("@reply:$id") }
        }
    }
    Divider()
}

@Composable
fun Profile(user: JSONObject, reader: Reader) {
    val name = user.text("name")
    Column(Modifier.fillMaxWidth().background(paper).padding(16.dp)) {
        Label(name, size = 22, weight = FontWeight.Bold)
        Label(user.text("karma") + " karma  ·  " + user.text("created"), color = muted)
        Rich(user.optJSONArray("about"), reader)
        FlowRow {
            for ((route, title) in listOf("/submitted" to "Posts", "/threads" to "Comments", "/favorites" to "Favorites")) {
                Control(if (reader.route == route) "• $title" else title) { reader.open("$route?id=$name", false) }
            }
        }
    }
}

@Composable
fun Detail(value: JSONObject, reader: Reader) {
    val head = value.optJSONObject("head")
    if (head != null) {
        head.optJSONObject("story")?.let { Story(it, reader) }
        head.optJSONObject("comment")?.let { Comment(it, reader) }
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
            val text = head.optJSONArray("text")
            head.optJSONObject("story")?.let { story ->
                ReadingActions(reader, story, (text?.length() ?: 0) > 0)
            }
            Rich(text, reader)
            Control(if (reader.account.isNotBlank() && head.optBoolean("canComment")) "Add a comment ↗" else "Sign in to comment ↗") {
                if (reader.account.isNotBlank() && head.optBoolean("canComment")) {
                    reader.open("@reply:" + reader.path.substringAfter("id=").substringBefore('&'))
                } else reader.site("/login?goto=" + Uri.encode(reader.path.drop(1)))
            }
            val count = head.optJSONObject("story")?.text("comments").orEmpty()
            val heading = when {
                head.has("comment") && !head.isNull("comment") -> "Replies"
                count.firstOrNull()?.isDigit() == true -> "$count · Top"
                else -> "Comments"
            }
            Label(heading, color = muted, weight = FontWeight.Medium)
            Spacer(Modifier.height(12.dp))
        }
        Divider()
    } else Column(Modifier.padding(16.dp)) { Rich(value.optJSONArray("parts"), reader) }
}

@Composable
fun ThreadFooter(reader: Reader) {
    val detail = reader.detail ?: return
    if (reader.parts < detail.optInt("parts").coerceAtMost(12)) {
        Control("Load more comments") { reader.parts++ }
    } else detail.optJSONObject("rest")?.let { rest ->
        Control("Open the other " + rest.optInt("count") + " comments on the website ↗") { reader.site() }
    }
}
@Composable
private fun ReadingActions(reader: Reader, story: JSONObject, textPost: Boolean) {
    val context = LocalContext.current
    val id = story.text("id")
    val article = story.text("articleUrl")
    FlowRow {
        if (reader.signedOut) Control("Upvote ↗") { reader.site("/login?goto=" + Uri.encode("item?id=$id")) }
        else if (reader.reading) Vote(story, reader)
        Control(if (id in reader.library.ids) "Saved" else "Save") { reader.save(story) }
        Control("Share") {
            val send = Intent(Intent.ACTION_SEND).setType("text/plain")
                .putExtra(Intent.EXTRA_TEXT, "https://news.ycombinator.com/item?id=$id")
            context.startActivity(Intent.createChooser(send, null))
        }
        if (reader.reading) Control("View on HN ↗") { reader.site() }
        else if (textPost) Control("Read") { reader.reading = true }
        else if (article.isNotBlank()) Control("Read ↗") { reader.link(context, article) }
    }
}

@Composable
fun PostReader(reader: Reader, settings: Appearance) {
    val head = reader.detail?.optJSONObject("head")
    val story = head?.optJSONObject("story")
    val text = head?.optJSONArray("text")
    if (reader.failure.isNotEmpty()) Label(reader.failure, Modifier.padding(16.dp))
    if (story == null || text == null || text.length() == 0) {
        if (reader.failure.isEmpty()) Label(if (head == null && reader.rows == null) "Loading…"
            else "Post text unavailable. Return to the discussion and refresh the post.", Modifier.padding(16.dp))
        Control("Back to discussion") { reader.reading = false }
        return
    }
    Column(Modifier.fillMaxSize().background(card)) {
        Column(Modifier.weight(1f).verticalScroll(reader.articleScroll).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Label("news.ycombinator.com", size = 13, color = accent)
            Label(story.text("title"), size = 24, weight = FontWeight.Bold)
            val author = story.text("submitter")
            if (author.isNotEmpty()) Label(author, Modifier.clickable { reader.user(author) }, color = accent)
            Label(story.text("age"), size = 13, color = muted)
            Rich(text, reader)
        }
        Divider()
        Row(Modifier.horizontalScroll(rememberScrollState())) {
            Control(story.text("comments").ifBlank { "Comments" }) { reader.reading = false }
            ReadingActions(reader, story, true)
            Control("Text · " + settings.size) {
                settings.size = when (settings.size) { "Small" -> "Default"; "Default" -> "Large"; else -> "Small" }
                settings.persist()
            }
        }
    }
}
