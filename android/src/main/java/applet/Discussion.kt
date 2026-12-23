package applet

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.animation.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.semantics.*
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

internal fun nativeList(url: java.net.URI): String? {
    if (url.scheme != "https" || url.rawAuthority != "news.ycombinator.com") return null
    val path = url.rawPath
    val query = url.rawQuery
    if (path == "/news" && query == "account=1") return "@me"
    if (path == "/news" && query == null) return "/"
    if (path in listOf("/submitted", "/threads", "/favorites")) {
        return if (query?.matches(Regex("id=[A-Za-z0-9_-]{1,64}")) == true) "$path?$query" else null
    }
    if (path == "/from") return if (query?.matches(Regex("site=[A-Za-z0-9.-]{1,253}")) == true) "$path?$query" else null
    if (feeds.none { it.path == path } && path !in listOf("/news", "/shownew", "/asknew", "/active")) return null
    if (query == null) return path
    if (!query.split('&').all { it.matches(Regex("(p|next|n)=[0-9]{1,20}|day=[0-9]{4}-[0-9]{2}-[0-9]{2}")) }) return null
    return "$path?$query"
}

private fun Reader.link(value: String, title: String = "", detail: String = "") {
    if (value.length > 2048) return
    val url = runCatching { java.net.URI(value) }.getOrNull() ?: return
    if (url.scheme !in listOf("https", "http") || url.host == null || url.rawUserInfo != null) return
    if (url.rawAuthority == "news.ycombinator.com" && url.scheme == "https") {
        nativeList(url)?.let { open(it); return }
        val id = Uri.parse(value).getQueryParameter("id").orEmpty()
        when {
            url.rawPath == "/item" && revealComment(url.rawFragment ?: id) -> return
            url.rawPath == "/item" && id.matches(Regex("[1-9][0-9]{0,19}")) -> item(id)
            url.rawPath == "/user" && id.matches(Regex("[A-Za-z0-9_-]{1,64}")) -> user(id)
            url.rawPath in listOf("/newsguidelines.html", "/newsfaq.html", "/formatdoc", "/lists", "/leaders") -> open(url.rawPath)
            url.rawPath in listOf("/vote", "/flag", "/hide", "/fave", "/logout", "/r", "/comment", "/submitlink") ->
                notice = "Use the corresponding Hacker News action instead."
            else -> site(url.rawPath.ifEmpty { "/" } + (url.rawQuery?.let { "?$it" } ?: ""))
        }
    } else visit(value, title, detail)
}

@Composable
fun StoryTitle(row: JSONObject, reader: Reader, modifier: Modifier = Modifier) {
    val click = modifier.clip(RoundedCornerShape(6.dp)).clickable { reader.article(row) }
    if (reader.searching) SearchMatch(row.text("title"), reader.search.query, click)
    else Label(row.text("title"), click, 16, weight = FontWeight.Medium)
}

internal fun Reader.article(story: JSONObject) {
    val url = story.text("articleUrl")
    if (url.isNotEmpty()) link(url, story.text("title"), facts(story))
    else if (route != "/item") item(story.text("id"))
}

internal fun share(context: Context, text: String) = context.startActivity(Intent.createChooser(
    Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null))

internal fun AnnotatedString.Builder.highlightMatches(query: String, color: Color) {
    if (query.isBlank()) return
    val terms = query.split(Regex("[\\s\"“”]+")).filter { it.isNotBlank() }.distinctBy { it.lowercase() }
    val source = toAnnotatedString().text
    for (term in terms) {
        var offset = 0
        while (offset < source.length) {
            val index = source.indexOf(term, offset, ignoreCase = true)
            if (index < 0) break
            offset = index + term.length
            addStyle(SpanStyle(background = color.copy(alpha = 0.18f), fontWeight = FontWeight.Bold), index, offset)
        }
    }
}

@Composable
internal fun SearchMatch(text: String, query: String, modifier: Modifier, excerpt: Boolean = false) {
    val color = accent
    val value = remember(text, query, color) {
        buildAnnotatedString { append(text); highlightMatches(query, color) }
    }
    BasicText(value, modifier, maxLines = if (excerpt) 2 else Int.MAX_VALUE,
        overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
        style = if (excerpt) TextStyle(color = muted, fontSize = 14.sp, lineHeight = 18.sp)
        else TextStyle(color = ink, fontSize = 16.sp, lineHeight = 21.6.sp, fontWeight = FontWeight.Medium))
}

@Composable
private fun Rich(parts: JSONArray?, reader: Reader, modifier: Modifier = Modifier) {
    if (parts == null || parts.length() == 0) return
    val foreground = ink
    val link = accent
    val scale = readingScale.current
    val query = if (reader.searching) reader.search.query else ""
    val content = remember(parts, foreground, link, query) {
        buildAnnotatedString {
            for (i in 0 until parts.length()) {
                val part = parts.getJSONObject(i)
                val url = part.text("href")
                if (url.isNotEmpty()) pushLink(LinkAnnotation.Clickable(url) { reader.link(url) })
                withStyle(SpanStyle(
                    color = if (url.isEmpty()) foreground else link,
                    fontFamily = if (part.optBoolean("code")) FontFamily.Monospace else FontFamily.Default,
                    fontWeight = if (part.optBoolean("strong")) FontWeight.Bold else FontWeight.Normal,
                    fontStyle = if (part.optBoolean("em")) FontStyle.Italic else FontStyle.Normal
                )) { append(part.text("text")) }
                if (url.isNotEmpty()) pop()
            }
            highlightMatches(query, link)
        }
    }
    SelectionContainer {
        BasicText(content, modifier, style = TextStyle(fontSize = (16 * scale).sp, lineHeight = (24 * scale).sp))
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
private fun Tag(text: String) = Label(text, Modifier.background(accent.copy(alpha = .14f), RoundedCornerShape(5.dp))
    .padding(horizontal = 5.dp, vertical = 1.dp), 11, accent, FontWeight.Bold)

/** A small action under a comment. The touch target is taller than the text. */
@Composable
private fun Small(text: String, symbol: String? = null, color: Color = muted, action: () -> Unit) {
    Row(Modifier.heightIn(min = 40.dp).clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = action)
        .padding(horizontal = 8.dp), Arrangement.spacedBy(5.dp), Alignment.CenterVertically) {
        if (symbol != null) Symbol(symbol, color, 14)
        Label(text, size = 13, color = color, weight = FontWeight.Medium)
    }
}

@Composable
fun Comment(row: JSONObject, reader: Reader) {
    val author = row.text("author")
    val depth = row.optInt("depth").coerceIn(0, 7)
    val id = row.text("id")
    val rails = listOf(accent, Color(0xff4d78ff), Color(0xff1aa396), Color(0xffb8842a))
    val inset = Gutter + (depth * 12).dp
    val closed = reader.collapsed.containsKey(id)
    val foldable = reader.route == "/item"
    Column(Modifier.fillMaxWidth().background(card).drawBehind {
        if (depth > 0) {
            val x = (inset - 9.dp).toPx()
            val gap = 8.dp.toPx()
            drawLine(rails[(depth - 1) % rails.size], Offset(x, gap), Offset(x, size.height - gap), 2.dp.toPx(), StrokeCap.Round)
        }
    }) {
        val fold = if (!foldable) Modifier else Modifier.clickable(role = Role.Button, onClickLabel = if (closed) "Expand" else "Collapse") {
            if (closed) reader.collapsed.remove(id) else reader.collapsed[id] = true
        }
        Row(fold.fillMaxWidth().heightIn(min = 44.dp).padding(start = inset, end = Gutter),
            Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
            Row(Modifier.weight(1f), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
            Quiet(author.ifEmpty { "Deleted" }, Modifier.weight(1f, false), if (author.isEmpty()) muted else ink, FontWeight.Bold, 14,
                if (author.isBlank()) null else ({ reader.user(author) }))
            if (author.isNotEmpty() && author == reader.detail?.optJSONObject("head")?.optJSONObject("story")?.text("submitter")) Tag("OP")
            if (reader.account.isNotEmpty()) {
                if (author == reader.account) Tag("You")
                else if (reader.path == "/threads?id=" + reader.account &&
                    reader.rows.orEmpty().any { it.text("id") == row.text("parent") && it.text("author") == reader.account }) Tag("Reply to you")
            }
            Label(compactAge(row.text("age")), size = 13, color = muted, lines = 1)
            }
            if (foldable) {
                if (closed) {
                    val hidden = remember(reader.rows, id) {
                        val rows = reader.rows.orEmpty()
                        val index = rows.indexOfFirst { it.text("id") == id }
                        var next = index + 1
                        while (index >= 0 && next < rows.size && rows[next].optInt("depth") > row.optInt("depth")) next++
                        next - index
                    }
                    Label("+$hidden", size = 13, color = accent, weight = FontWeight.Bold)
                }
                Symbol(if (closed) "Down" else "Up", muted, 16)
            }
        }
        AnimatedVisibility(!closed, enter = expandVertically(Motion.quick()) + fadeIn(Motion.quick()),
            exit = shrinkVertically(Motion.quick()) + fadeOut(Motion.quick())) {
            Column(Modifier.padding(start = inset, end = Gutter)) {
                row.optJSONObject("onStory")?.let { story ->
                    Row(Modifier.fillMaxWidth().padding(bottom = 8.dp).clip(RoundedCornerShape(10.dp)).background(surface)
                        .clickable(role = Role.Button) { reader.item(story.text("id")) }.padding(horizontal = 12.dp, vertical = 9.dp),
                        Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
                        Symbol("Discussion", muted, 15)
                        Label(story.text("title"), Modifier.weight(1f), 14, lines = 2)
                    }
                }
                Rich(row.optJSONArray("parts"), reader, Modifier.fillMaxWidth())
                if (row.optBoolean("tooLong")) Small("Read the full comment on Hacker News", "Website", accent) { reader.fullComment(id) }
                // The words line up with the text above. Their touch targets reach past them.
                FlowRow(Modifier.offset(x = (-8).dp)) {
                    voteOn(row, reader)?.let { vote ->
                        val voted = row.optBoolean("voted")
                        Small(if (voted) "Unvote" else "Upvote", "Vote", if (voted) accent else muted, vote)
                    }
                    if (row.optBoolean("canReply")) Small("Reply", "Reply") { reader.open("@reply:$id") }
                    val parent = row.text("parent")
                    // The parent of a top-level comment is the page itself.
                    if (parent.isNotBlank() && (!foldable || depth > 0 || reader.path == "/item?id=$id")) Small("Parent") { if (!reader.revealComment(parent)) reader.item(parent) }
                    if (reader.path != "/item?id=$id") Small("Thread") { reader.item(id) }
                }
            }
        }
    }
    Divider(Modifier.background(card).padding(start = inset))
}

@Composable
fun Profile(user: JSONObject, reader: Reader) {
    val name = user.text("name")
    val context = LocalContext.current
    Column(Modifier.fillMaxWidth().background(paper).padding(Gutter), Arrangement.spacedBy(16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Portrait(name)
            Column(Modifier.weight(1f).padding(start = 14.dp)) {
                Label(name, size = 20, weight = FontWeight.Bold, lines = 1)
                Label(user.text("karma") + " karma · joined " + user.text("created"), size = 14, color = muted)
            }
            IconAction("Share", "Share profile") { share(context, "https://news.ycombinator.com/user?id=" + Uri.encode(name)) }
        }
        Rich(user.optJSONArray("about"), reader)
        val sections = linkedMapOf("Posts" to "/submitted", "Comments" to "/threads", "Favorites" to "/favorites")
        Segments(sections.keys.toList(), sections.entries.firstOrNull { it.value == reader.route }?.key ?: "Posts") {
            if (sections[it] != reader.route) reader.open(sections[it] + "?id=" + name, false)
        }
    }
    Divider()
}

@Composable
internal fun Portrait(name: String) = Box(Modifier.size(56.dp).background(accent.copy(alpha = .16f), CircleShape), Alignment.Center) {
    Label(name.take(1).uppercase(), size = 24, color = accent, weight = FontWeight.Bold)
}

/** The story at the top of its discussion. [head] is null while only the title is known. */
@Composable
fun Head(story: JSONObject, head: JSONObject?, reader: Reader) {
    val context = LocalContext.current
    val id = story.text("id")
    val text = head?.optJSONArray("text")
    Column(Modifier.fillMaxWidth().background(card).padding(start = Gutter, end = Gutter, top = 14.dp, bottom = 4.dp)) {
        val domain = story.text("domain")
        Quiet(domain.ifBlank { "Hacker News" }, action = if (!domain.matches(Regex("[a-zA-Z0-9.-]{1,253}"))) null
            else ({ reader.open("/from?site=$domain") }))
        Label(story.text("title"), Modifier.padding(top = 3.dp).clip(RoundedCornerShape(6.dp))
            .clickable(enabled = story.text("articleUrl").isNotEmpty()) { reader.article(story) }.semantics { heading() }, 21, weight = FontWeight.Bold)
        Row(Modifier.padding(top = 6.dp).heightIn(min = 30.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
            Points(story, reader)
            val author = story.text("submitter")
            if (author.isNotBlank()) Quiet(author, Modifier.weight(1f, false), size = 14) { reader.user(author) }
            if (story.text("age").isNotBlank()) Label(compactAge(story.text("age")), size = 14, color = muted, lines = 1)
        }
        if (head == null) return@Column
        val textPost = (text?.length() ?: 0) > 0
        if (textPost) Rich(text, reader, Modifier.fillMaxWidth().padding(top = 8.dp))
        val saved = id in reader.library.ids
        Row(Modifier.fillMaxWidth().padding(top = 14.dp), Arrangement.spacedBy(8.dp)) {
            if (story.text("articleUrl").isNotBlank()) Action("Read article", Modifier.weight(1f), Tone.MAIN, "Website") { reader.article(story) }
            else if (textPost) Action("Reader view", Modifier.weight(1f), Tone.SOFT, "Text") { reader.openArticle() }
            else Spacer(Modifier.weight(1f))
            Tile("Saved", if (saved) "Edit bookmark" else "Save", if (saved) accent else ink, saved) { reader.keep(story) }
            Tile("Share", "Share") { share(context, "https://news.ycombinator.com/item?id=$id") }
            Tile("More", "Story actions") { reader.storyMenu = story }
        }
        CommentBox(head, reader)
    }
}

@Composable
private fun Tile(symbol: String, description: String, color: Color = ink, filled: Boolean = false, action: () -> Unit) {
    Box(Modifier.size(48.dp).clip(RoundedCornerShape(14.dp)).background(surface).clickable(role = Role.Button, onClick = action)
        .semantics { contentDescription = description }, Alignment.Center) { Symbol(symbol, color, 20, filled) }
}

/** Looks like the field it opens. Signed out, it leads to the website's own sign-in. */
@Composable
private fun CommentBox(head: JSONObject, reader: Reader) {
    // While the account is still being checked, the editor itself waits for it.
    val ready = !reader.signedOut && head.optBoolean("canComment")
    val signIn = reader.signedOut
    // A closed thread has no form to offer.
    if (!ready && !signIn) return Spacer(Modifier.height(12.dp))
    Row(Modifier.fillMaxWidth().padding(vertical = 12.dp).heightIn(min = 48.dp).clip(RoundedCornerShape(14.dp))
        .border(1.dp, line, RoundedCornerShape(14.dp)).clickable(role = Role.Button) {
            if (ready) reader.open("@reply:" + reader.path.substringAfter("id=").substringBefore('&'))
            else reader.site("/login?goto=" + Uri.encode(reader.path.drop(1)))
        }.padding(horizontal = 14.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
        Symbol(if (ready) "Reply" else "Enter", muted, 18)
        Label(if (ready) "Add a comment" else "Sign in to comment", color = muted)
    }
}

@Composable
fun Detail(value: JSONObject, reader: Reader) {
    val head = value.optJSONObject("head")
    if (head == null) {
        val parts = value.optJSONArray("parts") ?: return
        return Rich(parts, reader, Modifier.fillMaxWidth().padding(Gutter))
    }
    Column(Modifier.fillMaxWidth().background(card)) {
        val story = head.optJSONObject("story")
        val comment = head.optJSONObject("comment")
        story?.let { Head(it, head, reader) }
        comment?.let {
            Comment(it, reader)
            Column(Modifier.padding(horizontal = Gutter)) { CommentBox(head, reader) }
        }
        val count = story?.text("comments").orEmpty()
        Divider()
        Label(when {
            comment != null -> "Replies"
            count.firstOrNull()?.isDigit() == true -> count
            else -> "Comments"
        }, Modifier.fillMaxWidth().background(paper).padding(horizontal = Gutter, vertical = 10.dp).semantics { heading() },
            13, muted, FontWeight.Bold)
        Divider()
    }
}

@Composable
fun ThreadFooter(reader: Reader) {
    val detail = reader.detail ?: return
    if (reader.rows == null) return
    val total = detail.optInt("parts").coerceIn(1, 12)
    val wide = Modifier.fillMaxWidth().padding(Gutter)
    if (reader.partsLoaded < minOf(total, reader.parts)) {
        if (reader.failure.isNotEmpty()) Action("Retry comments", wide) { reader.refresh() }
        else if (reader.previewAge == null) Loading(Modifier.padding(Gutter)) {
            Bone(.35f, size = 14)
            Bone(1f, size = 16)
            Bone(.7f, size = 16)
        }
    } else if (reader.parts < total) {
        Action("Load more comments · " + reader.rows.orEmpty().size + " of " + detail.optInt("total"), wide) { reader.parts++ }
    } else detail.optJSONObject("rest")?.let { rest ->
        Action("Read " + rest.optInt("count") + " more on the website", wide, symbol = "Website") { reader.showRest(rest.text("after")) }
    }
}

@Composable
fun PostReader(reader: Reader, settings: Appearance, end: Dp) {
    val context = LocalContext.current
    val head = reader.detail?.optJSONObject("head")
    val story = head?.optJSONObject("story")
    val text = head?.optJSONArray("text")
    if (story == null || text == null || text.length() == 0) {
        if (reader.failure.isEmpty() && head == null && reader.rows == null) Loading(Modifier.background(card).padding(20.dp)) {
            Bone(1f, size = 24)
            Bone(.6f, size = 24)
            Bone(.4f, Modifier.padding(vertical = 12.dp), 14)
            repeat(9) { Bone(if (it % 4 == 3) .7f else 1f, size = 18) }
        } else Empty("Text", reader.failure.ifEmpty { "Post text unavailable" }, "Return to the discussion and refresh the post.") {
            Action("Back to discussion", tone = Tone.MAIN) { reader.closeArticle() }
        }
        return
    }
    val id = story.text("id")
    val saved = id in reader.library.ids
    Column(Modifier.fillMaxSize().background(card)) {
        Column(Modifier.weight(1f).verticalScroll(reader.articleScroll).padding(20.dp)) {
            Label(story.text("title"), Modifier.semantics { heading() }, 24, weight = FontWeight.Bold)
            Row(Modifier.padding(top = 8.dp, bottom = 16.dp), Arrangement.spacedBy(10.dp)) {
                val author = story.text("submitter")
                if (author.isNotEmpty()) Quiet(author, color = accent, weight = FontWeight.Medium, size = 14) { reader.user(author) }
                Label(story.text("age"), size = 14, color = muted)
            }
            Rich(text, reader)
        }
        Divider()
        Row(Modifier.fillMaxWidth().background(card).padding(start = 8.dp, end = 8.dp, top = 6.dp, bottom = 6.dp + end),
            Arrangement.SpaceBetween, Alignment.CenterVertically) {
            Action(count(story.text("comments")).ifEmpty { "0" }, tone = Tone.PLAIN, symbol = "Discussion",
                description = story.text("comments").ifBlank { "Comments" }) { reader.closeArticle() }
            voteOn(story, reader)?.let { vote ->
                val voted = story.optBoolean("voted")
                IconAction("Vote", if (voted) "Unvote" else "Upvote", if (voted) accent else ink, voted, action = vote)
            }
            IconAction("Text", "Text size, ${settings.size}") {
                settings.size = when (settings.size) { "Small" -> "Default"; "Default" -> "Large"; else -> "Small" }
                settings.persist()
            }
            IconAction("Saved", if (saved) "Edit bookmark" else "Save", if (saved) accent else ink, saved) { reader.keep(story) }
            IconAction("Share") { share(context, "https://news.ycombinator.com/item?id=$id") }
            IconAction("Website", "View on Hacker News") { reader.site() }
        }
    }
}
