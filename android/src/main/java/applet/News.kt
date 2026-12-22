package applet

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import androidx.compose.ui.window.Dialog
import kotlinx.coroutines.delay
import org.json.JSONObject

@Composable
fun Label(text: String, modifier: Modifier = Modifier, size: Int = 15, color: Color = ink, weight: FontWeight = FontWeight.Normal) {
    BasicText(text, modifier, style = TextStyle(color = color, fontSize = size.sp,
        lineHeight = (size * 1.3f).sp, fontWeight = weight))
}

@Composable
fun Control(text: String, description: String = text, action: () -> Unit) {
    Box(Modifier.sizeIn(minWidth = 48.dp, minHeight = 48.dp)
        .clickable(role = Role.Button, onClick = action)
        .semantics { contentDescription = description }.padding(horizontal = 8.dp),
        contentAlignment = Alignment.Center) {
        Label(text, size = if (text == description) 15 else 23, color = ink, weight = FontWeight.Medium)
    }
}

@Composable
fun News(reader: Reader, settings: Appearance) {
    Column(Modifier.fillMaxSize().background(paper).safeDrawingPadding()) {
        Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(start = 16.dp, end = 60.dp),
            verticalAlignment = Alignment.CenterVertically) {
            if (reader.pushed || reader.reading) Control("‹", "Back") { reader.back() }
            else Box(Modifier.size(30.dp).background(Color(0xffc2410c), RoundedCornerShape(8.dp)),
                contentAlignment = Alignment.Center) { Label("Y", size = 18, color = Color.White, weight = FontWeight.Bold) }
            Label(if (reader.reading) "Reader" else reader.screenTitle(), size = 22, weight = FontWeight.Bold,
                modifier = Modifier.weight(1f).padding(start = 10.dp).semantics { heading() })
            if (!reader.path.startsWith("@") && reader.path != "/submit") HeaderAction("Post") { reader.open("@post") }
            if (!reader.reading && reader.path != "/submit" && (!reader.path.startsWith("@") || reader.searching)) HeaderAction("Feed options") { reader.options = true }
        }
        ActionStatus(reader)
        if (reader.accountUnavailable || reader.notice.isNotEmpty()) {
            FlowRow(Modifier.fillMaxWidth().background(surface).padding(horizontal = 16.dp)
                .semantics { liveRegion = LiveRegionMode.Polite }) {
                if (reader.accountUnavailable) {
                    Label("Couldn’t check your account.")
                    Control("Retry account") { reader.retryAccount() }
                }
                if (reader.notice.isNotEmpty()) {
                    Label(reader.notice)
                    if (reader.offerReload) Control("Refresh") { reader.refresh() }
                    Control("Dismiss") { reader.notice = "" }
                }
            }
        }
        if (reader.reading) {
            PostReader(reader, settings)
            return@Column
        }
        val savedAge = reader.previewAge
        if (savedAge != null) {
            val minutes = savedAge / 60000
            val age = if (minutes == 0L) "just now" else if (minutes < 60) "${minutes}m ago" else "${minutes / 60}h ago"
            val status = if (reader.failure.isEmpty()) " · Refreshing…" else ""
            Label("Saved $age$status", Modifier.padding(horizontal = 16.dp), 13, muted)
        } else if (reader.refreshing) {
            var show by remember { mutableStateOf(false) }
            LaunchedEffect(Unit) { delay(250); show = true }
            if (show) RefreshProgress()
        }
        if (reader.path in listOf("/submit", "@post") || reader.path.startsWith("@reply:")) {
            Composer(reader)
            return@Column
        }
        if (reader.path == "@me" || reader.path == "@settings") {
            Box(Modifier.weight(1f)) { Personal(reader, settings) }
            if (!reader.pushed) Tabs(reader)
            return@Column
        }
        if (reader.path in listOf("@save", "@saved", "@folders")) {
            Box(Modifier.weight(1f)) { LibraryScreen(reader) }
            if (!reader.pushed) Tabs(reader)
            return@Column
        }
        if (reader.library.removed != null) Control("Review removed bookmark and undo") { reader.open("@saved") }
        if (reader.searching) SearchHeader(reader)
        else if (!reader.pushed) LazyRow(contentPadding = PaddingValues(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(feeds, key = { it.path }) { feed ->
                val active = reader.chosen == feed
                Box(Modifier.heightIn(min = 48.dp).semantics { selected = active }
                    .clickable(role = Role.Tab) { if (!active) reader.open(feed.path, false) }
                    .padding(vertical = 6.dp).border(1.dp, if (active) ink else line, RoundedCornerShape(24.dp)).background(if (active) ink else card, RoundedCornerShape(24.dp))
                    .padding(horizontal = 15.dp, vertical = 8.dp), contentAlignment = Alignment.Center) {
                    Label(feed.label, size = 14, color = if (active) card else ink,
                        weight = if (active) FontWeight.Bold else FontWeight.Medium)
                }
            }
        }
        Divider()
        key(reader.path, reader.search) {
            val scroll = reader.scroll
            val displayRows by remember(reader) {
                derivedStateOf {
                    reader.rows?.let { visibleThread(it, reader.collapsed) }
                }
            }
            LazyColumn(Modifier.weight(1f).fillMaxWidth().background(card).pullReload { reader.refresh() },
                state = if (reader.rows == null) rememberLazyListState() else scroll) {
                if (reader.searching) reader.results?.let {
                    item { Label(it.text("total"), Modifier.padding(horizontal = 16.dp, vertical = 6.dp), 13, muted) }
                }
                reader.profile?.let { item { Profile(it, reader) } }
                reader.openingStory?.let { item { PreviewStory(it) } }
                reader.detail?.let { item { Detail(it, reader) } }
                val rows = displayRows
                if (reader.failure.isNotEmpty()) item {
                    Column(Modifier.padding(16.dp)) {
                        Label(reader.failure, Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                        Control("Try again") { reader.refresh() }
                        Control("View website ↗") { reader.site() }
                    }
                }
                if (rows == null) {
                    if (reader.searching && reader.previousResults.isNotEmpty()) {
                        item {
                            Label(if (reader.failure.isEmpty()) "Updating… Showing previous results" else "Previous results",
                                Modifier.padding(16.dp).semantics { liveRegion = LiveRegionMode.Polite }, color = muted)
                        }
                        items(reader.previousResults) { Label(it, Modifier.padding(16.dp), color = muted) }
                    } else if (reader.failure.isEmpty()) item { Loading() }
                }
                else if (rows.isEmpty()) {
                    val empty = when (reader.route) {
                        "/item" -> if (reader.detail?.optJSONObject("head") == null) "No such item" else "No comments yet"
                        "/user" -> "No such user"
                        "@search" -> "No results"
                        else -> if (reader.detail == null) "Nothing here yet" else ""
                    }
                    if (empty.isNotEmpty()) item { Label(empty, modifier = Modifier.padding(20.dp)) }
                    if (reader.searching && reader.search.type !in setOf("comment", "all") && reader.search.query.isNotBlank()) item {
                        Control("Search comments") { reader.searchFor(reader.search.copy(type = "comment", page = 0)) }
                    }
                } else items(rows, key = { it.getString("id") }) {
                    if (savedAge != null) PreviewStory(it) { reader.item(it.text("id")) }
                    else if (it.has("parts")) Comment(it, reader) else Story(it, reader)
                }
                if (reader.searching && rows != null) item { SearchPages(reader) }
                if (reader.route == "/item") item { ThreadFooter(reader) }
                if (reader.more.isNotEmpty()) item { Control(if (reader.route == "/item") "Next page of comments" else "More") { reader.open(reader.more) } }
            }
        }
        if (reader.route == "/item") {
            val scrolled by remember(reader.scroll) { derivedStateOf { reader.scroll.firstVisibleItemIndex > 0 } }
            if (scrolled && reader.rows.orEmpty().count { it.optInt("depth") == 0 } > 1)
                Control("Next top-level comment") { reader.nextRoot() }
        }
        if (!reader.pushed) Tabs(reader)
    }
    reader.storyMenu?.let { StoryMenu(it, reader) }
    if (reader.options) Dialog({ reader.options = false }) {
        Column(Modifier.fillMaxWidth().background(card, RoundedCornerShape(18.dp)).padding(16.dp)) {
            Label("Feed options", size = 18, weight = FontWeight.Bold)
            Control("Refresh") { reader.refresh() }
            Control("Settings") { reader.open("@settings") }
            Control("View website ↗") { reader.options = false; reader.site() }
        }
    }
}

@Composable
internal fun Divider() = Spacer(Modifier.fillMaxWidth().height(with(androidx.compose.ui.platform.LocalDensity.current) { 1.toDp() }).background(line))

@Composable
private fun RefreshProgress() {
    val progress = remember { Animatable(0f) }
    LaunchedEffect(Unit) { progress.animateTo(.94f, tween(10000)) }
    val color = accent
    androidx.compose.foundation.Canvas(Modifier.fillMaxWidth().height(3.dp).background(surface)
        .semantics { contentDescription = "Refreshing" }) {
        drawRect(color, size = size.copy(width = size.width * (.12f + .88f * progress.value)))
    }
}

@Composable
private fun Loading() {
    val opacity = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        delay(120)
        opacity.animateTo(1f, tween(160))
        opacity.animateTo(.6f, tween(450))
        opacity.animateTo(1f, tween(450))
    }
    Column(Modifier.fillMaxWidth().graphicsLayer { alpha = opacity.value }
        .padding(16.dp).semantics { contentDescription = "Loading" }) {
        repeat(9) {
            Spacer(Modifier.fillMaxWidth(.86f).height(16.dp).background(surface))
            Spacer(Modifier.height(9.dp))
            Spacer(Modifier.fillMaxWidth(.6f).height(12.dp).background(surface))
            Spacer(Modifier.height(32.dp))
        }
    }
}

@Composable
private fun PreviewStory(row: JSONObject, open: (() -> Unit)? = null) {
    val target = if (open == null) Modifier else Modifier.clickable(role = Role.Button, onClick = open)
    Row(target.fillMaxWidth().padding(vertical = 10.dp)) {
        Box(Modifier.width(48.dp).padding(end = 10.dp), contentAlignment = Alignment.TopEnd) {
            Label(row.text("rank"), size = 13, color = muted)
        }
        Column(Modifier.weight(1f).padding(end = 10.dp)) {
            Label(row.text("title"), weight = FontWeight.Medium)
            val meta = listOf("domain", "score", "submitter", "age", "comments")
                .map(row::text).filter(String::isNotBlank).joinToString("  ")
            if (meta.isNotEmpty()) Label(meta, Modifier.padding(top = 9.dp), 13, muted)
        }
    }
    Divider()
}

@Composable
internal fun Story(row: JSONObject, reader: Reader) {
    val id = row.text("id")
    val open = { reader.item(id) }
    Row(Modifier.fillMaxWidth().storyGestures(reader, row).combinedClickable(role = Role.Button, onClick = open,
        onLongClick = { reader.storyMenu = row }).height(IntrinsicSize.Min)) {
        Box(Modifier.width(48.dp).fillMaxHeight().clickable(role = Role.Button, onClickLabel = "Story actions") {
            reader.storyMenu = row
        }.semantics { contentDescription = "Story actions" }.padding(top = 10.dp, end = 10.dp), contentAlignment = Alignment.TopEnd) {
            Label(row.text("rank"), size = 13, color = muted)
        }
        Column(Modifier.weight(1f).padding(top = 10.dp, end = 10.dp, bottom = 6.dp)) {
            StoryTitle(row, reader)
            if (reader.searching && row.text("excerpt").isNotBlank())
                SearchMatch(row.text("excerpt"), reader.search.query, Modifier.padding(top = 6.dp), excerpt = true)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.padding(top = 9.dp, bottom = 8.dp)) {
                val domain = row.text("domain")
                if (domain.isNotBlank()) Label(domain, Modifier.clickable {
                    if (domain.matches(Regex("[a-zA-Z0-9.-]{1,253}"))) reader.open("/from?site=" + domain)
                }, 13, muted)
                if (id in reader.library.ids) Label("Saved", Modifier.clickable { reader.save(row) }, 13, accent)
                Vote(row, reader)
                val score = row.text("score").substringBefore(' ')
                if (score.isNotBlank()) Label("▲ " + score, size = 13, color = muted, weight = FontWeight.Bold)
                val author = row.text("submitter")
                if (author.isNotBlank()) Label(author, Modifier.clickable { reader.user(author) }, 13, muted)
                Label(compactAge(row.text("age")), size = 13, color = muted)
            }
        }
        if (row.text("comments").isNotBlank()) {
            Spacer(Modifier.padding(vertical = 9.dp).fillMaxHeight().width(1.dp).background(line))
            Column(Modifier.width(54.dp).fillMaxHeight().clickable(role = Role.Button, onClick = open)
                .semantics { contentDescription = row.text("comments") },
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                Symbol("Discussion", muted, 18)
                Label(row.text("comments").substringBefore(" ").toIntOrNull()?.toString() ?: "0", size = 12, color = muted)
            }
        }
    }
    Divider()
}

@Composable
fun Recovery(reason: String, retry: () -> Unit) {
    Column(Modifier.fillMaxSize().background(paper).safeDrawingPadding().padding(20.dp),
        verticalArrangement = Arrangement.Center) {
        Label("Connection interrupted", size = 20, weight = FontWeight.Bold)
        Label("Couldn’t keep the page open ($reason).", color = muted)
        Control("Reopen Hacker News", action = retry)
    }
}
