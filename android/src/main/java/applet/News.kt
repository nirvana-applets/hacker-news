package applet

import android.net.Uri
import androidx.compose.animation.*
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.*
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalViewConfiguration
import androidx.compose.ui.platform.ViewConfiguration
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import org.json.JSONObject

@Composable
fun News(reader: Reader, settings: Appearance) {
    val density = LocalDensity.current
    val keyboard = WindowInsets.ime
    val bars = WindowInsets.navigationBars
    val typing by remember(density) { derivedStateOf { keyboard.getBottom(density) > bars.getBottom(density) } }
    val tabs = !reader.pushed && !reader.reading
    Column(Modifier.fillMaxSize().background(paper)
        .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Top)).imePadding()) {
        Header(reader)
        // Filters under the header belong to it, so the line comes after them.
        val filters = !reader.reading && (reader.path == "@saved" || reader.searching || !reader.pushed && !reader.path.startsWith("@"))
        Working(reader.refreshing || reader.previewAge != null && reader.failure.isEmpty(), rail = !filters)
        ActionStatus(reader)
        Notice(reader.accountUnavailable, "Couldn’t check your account.") {
            Action("Retry account", tone = Tone.PLAIN) { reader.retryAccount() }
        }
        Notice(reader.notice.isNotEmpty(), reader.notice) {
            Action("Dismiss", tone = Tone.PLAIN) { reader.notice = "" }
            if (reader.offerReload) Action("Refresh", tone = Tone.PLAIN) { reader.refresh() }
        }
        // Without the tab bar, each page keeps its own end clear of the system's navigation bar.
        val end = if (tabs || typing) 0.dp else bars.asPaddingValues().calculateBottomPadding()
        Box(Modifier.weight(1f)) {
            when {
                reader.reading -> PostReader(reader, settings, end)
                reader.path in listOf("/submit", "@post") || reader.path.startsWith("@reply:") -> Composer(reader, end)
                reader.path == "@me" || reader.path == "@settings" -> Personal(reader, settings, end)
                reader.path in listOf("@save", "@saved", "@folders") -> LibraryScreen(reader, end)
                else -> Listing(reader, end)
            }
            Passing(reader.kept, "Saved", { reader.kept = null }, "Add note or folder", Modifier.align(Alignment.BottomCenter)
                .padding(start = Gutter, end = Gutter, bottom = end + 12.dp)) { reader.save(it) }
        }
        if (tabs && !typing) Tabs(reader)
    }
    StoryMenu(reader)
    Sheet(if (reader.options) reader else null, { reader.options = false }) {
        SheetTitle(reader.screenTitle())
        Entry("Refresh", symbol = "Refresh") { reader.refresh() }
        Entry("View website", symbol = "Website") { reader.options = false; reader.site() }
        Entry("Settings", symbol = "Settings") { reader.open("@settings") }
    }
}

@Composable
private fun Header(reader: Reader) {
    // Only the old floating launcher needs space above the toolbar.
    Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(end = if (shortcutMenu == null) 60.dp else 0.dp), verticalAlignment = Alignment.CenterVertically) {
        if (reader.pushed || reader.reading) {
            Spacer(Modifier.width(4.dp))
            IconAction("Back") { reader.back() }
            Spacer(Modifier.width(4.dp))
        } else Box(Modifier.padding(start = Gutter, end = 12.dp).size(30.dp).background(Color(0xffc2410c), RoundedCornerShape(9.dp)),
            contentAlignment = Alignment.Center) { Label("Y", size = 18, color = Color.White, weight = FontWeight.Bold) }
        Column(Modifier.weight(1f)) {
            Label(if (reader.reading) "Reader" else reader.screenTitle(), Modifier.semantics { heading() },
                20, weight = FontWeight.Bold, lines = 1)
            val minutes = (reader.previewAge ?: 0) / 60000
            if (minutes > 0) Label("Saved " + (if (minutes < 60) "${minutes}m" else "${minutes / 60}h") + " ago", size = 12, color = muted)
        }
        if (!reader.pushed && !reader.path.startsWith("@") && !reader.reading) IconAction("Post") { reader.open("@post") }
        if (!reader.reading && reader.path != "/submit" && (!reader.path.startsWith("@") || reader.searching))
            IconAction("Options", if (reader.route == "/item") "Page options" else "Feed options") { reader.options = true }
    }
}

@Composable
private fun Feeds(reader: Reader) {
    val state = rememberLazyListState(feeds.indexOf(reader.chosen).coerceAtLeast(0).let { if (it > 2) it - 1 else 0 })
    LazyRow(Modifier.fillMaxWidth().padding(vertical = 4.dp), state, PaddingValues(horizontal = Gutter),
        horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        items(feeds, key = { it.path }) { feed ->
            val active = reader.chosen == feed
            Chip(feed.label, active) { if (!active) reader.open(feed.path, false) }
        }
    }
}

/** Fades loaded content in where its placeholders were. Content that was there from the start does not fade. */
@Composable
private fun arrival(waiting: Boolean): Animatable<Float, *> {
    val shown = remember { Animatable(1f) }
    val before = remember { booleanArrayOf(waiting) }
    LaunchedEffect(waiting) {
        if (before[0] && !waiting) { shown.snapTo(0f); shown.animateTo(1f, tween(220)) }
        before[0] = waiting
    }
    return shown
}

@Composable
private fun Listing(reader: Reader, end: Dp) = Column(Modifier.fillMaxSize()) {
    if (reader.searching) SearchHeader(reader)
    else if (!reader.pushed) Feeds(reader)
    Notice(reader.library.removed != null && !reader.searching, "Removed from Saved.") {
        Action("Open Saved to undo", tone = Tone.PLAIN) { reader.open("@saved") }
    }
    if (reader.searching || !reader.pushed) Divider()
    key(reader.path, reader.search) {
        val scroll = reader.scroll
        val rows by remember(reader) {
            derivedStateOf { reader.rows?.let { visibleThread(it, reader.collapsed) } }
        }
        val waiting = rows == null
        // A list follows the row at its top by key. At the very top, new stories should show instead.
        val first = rows?.firstOrNull()?.text("id")
        val leading = remember { arrayOf(first) }
        SideEffect {
            if (first != leading[0] && scroll.firstVisibleItemIndex == 0 && scroll.firstVisibleItemScrollOffset == 0) scroll.requestScrollToItem(0)
            leading[0] = first
        }
        val stale = waiting && reader.searching && reader.previousResults.isNotEmpty()
        val arrived = arrival(waiting && !stale)
        Box(Modifier.weight(1f).fillMaxWidth().background(card)) {
            Pull(reader.refreshing, Modifier.fillMaxSize(), { reader.refresh() }) {
                LazyColumn(Modifier.fillMaxSize(), if (waiting) rememberLazyListState() else scroll,
                    PaddingValues(bottom = end + if (reader.route == "/item") 72.dp else 0.dp)) {
                    if (reader.searching) reader.results?.let { found ->
                        item(key = "total") { Label(found.text("total"), Modifier.padding(horizontal = Gutter, vertical = 12.dp), 13, muted) }
                    }
                    reader.profile?.let { item(key = "profile") { Profile(it, reader) } }
                    if (reader.detail == null) reader.openingStory?.let { item(key = "opening") { Head(it, null, reader) } }
                    reader.detail?.let { item(key = "detail") { Detail(it, reader) } }
                    if (reader.failure.isNotEmpty()) item(key = "failure") { Failure(reader) }
                    val list = rows
                    if (list == null) {
                        if (stale) items(reader.previousResults) {
                            // Results of the search before this one. They show where the new ones will be, nothing more.
                            Box(Modifier.graphicsLayer { alpha = .45f }.clearAndSetSemantics { }.pointerInput(Unit) {
                                awaitPointerEventScope {
                                    while (true) awaitPointerEvent(PointerEventPass.Initial).changes.forEach { it.consume() }
                                }
                            }) { CompositionLocalProvider(LocalInert provides true) { Record(it, reader) } }
                        }
                        else if (reader.failure.isEmpty()) item(key = "loading") { Waiting(reader) }
                    } else if (list.isEmpty()) item(key = "empty") { Nothing(reader) }
                    else items(list, key = { it.getString("id") }, contentType = { it.has("parts") }) {
                        Box(Modifier.animateItem(fadeInSpec = tween(180), placementSpec = tween(220, easing = Motion.ease), fadeOutSpec = tween(90))
                            .graphicsLayer { alpha = arrived.value }) { Record(it, reader) }
                    }
                    if (reader.searching && list != null) item(key = "pages") { SearchPages(reader) }
                    if (reader.route == "/item") item(key = "rest") { ThreadFooter(reader) }
                    if (reader.more.isNotEmpty()) item(key = "more") {
                        Action(if (reader.route == "/item") "Next page of comments" else "More",
                            Modifier.fillMaxWidth().padding(Gutter)) { reader.open(reader.more) }
                    }
                }
            }
            NextComment(reader, Modifier.align(Alignment.BottomEnd).padding(end = Gutter, bottom = end + Gutter))
        }
    }
}

@Composable
private fun NextComment(reader: Reader, modifier: Modifier) {
    val scroll = reader.scroll
    val useful by remember(scroll) {
        derivedStateOf {
            reader.route == "/item" && scroll.firstVisibleItemIndex > 0 &&
                reader.rows.orEmpty().count { it.optInt("depth") == 0 } > 1
        }
    }
    AnimatedVisibility(useful, modifier, enter = fadeIn(Motion.quick()) + scaleIn(Motion.quick(), .7f),
        exit = fadeOut(Motion.quick()) + scaleOut(Motion.quick(), .7f)) {
        Box(Modifier.size(52.dp).clip(CircleShape).background(ink).clickable(role = Role.Button) { reader.nextRoot() }
            .semantics { contentDescription = "Next top-level comment" }, contentAlignment = Alignment.Center) {
            Symbol("Down", card, 24)
        }
    }
}

@Composable
private fun Record(row: JSONObject, reader: Reader) {
    if (row.has("parts")) Comment(row, reader) else Story(row, reader)
}

@Composable
private fun Failure(reader: Reader) {
    if (reader.rows.isNullOrEmpty()) Empty("Info", reader.failure, "Check your connection, or see the page itself.") {
        Action("View website") { reader.site() }
        Action("Try again", tone = Tone.MAIN) { reader.refresh() }
    } else Row(Modifier.fillMaxWidth().padding(start = Gutter, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Label(reader.failure, Modifier.weight(1f).padding(vertical = 12.dp).semantics { liveRegion = LiveRegionMode.Polite }, 14, muted)
        Action("Try again", tone = Tone.PLAIN) { reader.refresh() }
    }
}

@Composable
private fun Nothing(reader: Reader) {
    when {
        reader.route == "/item" -> if (reader.detail?.optJSONObject("head") == null) Empty("Info", "No such item")
            else Empty("Discussion", "No comments yet")
        reader.route == "/user" -> Empty("Me", "No such user")
        reader.searching -> Empty("Search", "No results", "Try other words or a wider filter.") {
            if (reader.search.type !in setOf("comment", "all") && reader.search.query.isNotBlank())
                Action("Search comments") { reader.searchFor(reader.search.copy(type = "comment", page = 0)) }
        }
        reader.route == "/submitted" -> Empty("Post", "No posts yet")
        reader.route == "/threads" -> Empty("Discussion", "No comments yet")
        reader.route == "/favorites" -> Empty("Favorite", "No favorites yet", "Stories marked as favorite on Hacker News appear here.")
        reader.route == "/upvoted" -> Empty("Vote", "No upvoted stories yet")
        reader.route == "/hidden" -> Empty("Hide", "No hidden stories")
        reader.detail == null -> Empty("Guide", "Nothing here yet")
    }
}

// ---- Loading shapes -------------------------------------------------------

@Composable
private fun Waiting(reader: Reader) {
    val route = reader.route
    when {
        route == "/item" -> Loading {
            if (reader.detail == null) HeadBones(reader.openingStory == null)
            repeat(6) { CommentBones(intArrayOf(0, 1, 2, 0, 1, 0)[it]) }
        }
        route == "/user" -> Loading { ProfileBones(); repeat(6) { StoryBones(it) } }
        route in listOf("/newcomments", "/threads") -> Loading { repeat(6) { CommentBones(0) } }
        route in listOf("/newsguidelines.html", "/newsfaq.html", "/formatdoc", "/lists", "/leaders") -> Loading {
            Column(Modifier.padding(Gutter)) {
                repeat(4) { block ->
                    Bone(.5f, size = 18)
                    Spacer(Modifier.height(8.dp))
                    repeat(4) { Bone(if (it == 3) .6f - block * .08f else 1f, size = 17) }
                    Spacer(Modifier.height(20.dp))
                }
            }
        }
        reader.searching && reader.search.type == "comment" -> Loading { repeat(6) { CommentBones(0) } }
        else -> Loading { repeat(9) { StoryBones(it) } }
    }
}

@Composable
internal fun StoryBones(index: Int) {
    Column(Modifier.fillMaxWidth()) {
        Row(Modifier.height(IntrinsicSize.Min)) {
            Column(Modifier.weight(1f).padding(start = Gutter, top = 10.dp)) {
                Bone(.6f, size = 13)
                Bone(.96f, Modifier.padding(top = 1.dp), 16)
                if (index % 3 != 1) Bone(.55f + index % 4 * .1f, size = 16)
            }
            Box(Modifier.width(64.dp).padding(top = 6.dp), Alignment.TopCenter) {
                BoneShape(36.dp, 36.dp, shape = RoundedCornerShape(11.dp))
            }
        }
        Row(Modifier.fillMaxWidth().height(38.dp).padding(start = Gutter, end = 5.dp), verticalAlignment = Alignment.CenterVertically) {
            repeat(4) { Box(Modifier.weight(1f)) { BoneShape(if (it < 2) 44.dp else 18.dp, 18.dp, shape = RoundedCornerShape(6.dp)) } }
            Box(Modifier.width(36.dp)) { BoneShape(18.dp, 18.dp, shape = RoundedCornerShape(6.dp)) }
        }
    }
    Divider(Modifier.padding(start = Gutter))
}

@Composable
private fun CommentBones(depth: Int) {
    Column(Modifier.padding(start = Gutter + (depth * 12).dp, end = Gutter, top = 14.dp, bottom = 14.dp)) {
        Bone(.35f, size = 14)
        Spacer(Modifier.height(8.dp))
        Bone(1f, size = 16)
        Bone(.94f, size = 16)
        Bone(.6f, size = 16)
    }
    Divider(Modifier.padding(start = Gutter + (depth * 12).dp))
}

@Composable
private fun HeadBones(title: Boolean) {
    Column(Modifier.padding(start = Gutter, end = Gutter, top = if (title) Gutter else 10.dp, bottom = Gutter)) {
        if (title) {
            Bone(.4f, size = 13)
            Bone(1f, Modifier.padding(top = 4.dp), 21)
            Bone(.7f, size = 21)
            Bone(.55f, Modifier.padding(top = 8.dp), 14)
            Spacer(Modifier.height(14.dp))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Spacer(Modifier.weight(1f).height(48.dp).background(line, RoundedCornerShape(14.dp)))
            repeat(3) { BoneShape(48.dp, 48.dp, shape = RoundedCornerShape(14.dp)) }
        }
        Spacer(Modifier.fillMaxWidth().padding(top = 12.dp).height(48.dp).background(line, RoundedCornerShape(14.dp)))
    }
    Divider()
}

@Composable
private fun ProfileBones() {
    Column(Modifier.padding(Gutter)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            BoneShape(56.dp, 56.dp, shape = CircleShape)
            Column(Modifier.padding(start = 14.dp)) { Bone(.5f, size = 20); Bone(.7f, size = 14) }
        }
        Spacer(Modifier.fillMaxWidth().padding(top = 16.dp).height(48.dp).background(line, RoundedCornerShape(14.dp)))
    }
    Divider()
}

// ---- Stories --------------------------------------------------------------

private val duration = Regex("""^(\d+) (minute|hour|day|week|month|year)s? ago$""")
fun compactAge(age: String): String {
    val match = duration.matchEntire(age) ?: return age
    val period = match.groupValues[2]
    return match.groupValues[1] + if (period == "month") "mo" else period.take(1)
}

internal fun count(text: String) = text.substringBefore(' ').toIntOrNull()?.toString() ?: ""
internal fun facts(story: JSONObject): String {
    val comments = story.text("comments").replace('\u00a0', ' ')
    return listOf(story.text("score"), comments.takeIf { it.firstOrNull()?.isDigit() == true }.orEmpty())
        .filter { it.isNotBlank() }.joinToString(" · ").ifEmpty { "Hacker News" }
}

/** Score and vote in one place. It keeps its size when voting becomes available, so the row does not shift. */
@Composable
internal fun Points(row: JSONObject, reader: Reader) {
    val vote = voteOn(row, reader)
    val voted = row.optBoolean("voted")
    val score = count(row.text("score"))
    if (score.isEmpty() && vote == null) return
    val tint = if (voted) accent else muted
    Row(Modifier.clip(CircleShape).then(if (vote == null) Modifier else Modifier.clickable(role = Role.Button, onClick = vote)
        .semantics { contentDescription = (if (voted) "Unvote" else "Upvote") + if (score.isEmpty()) "" else ", $score points" })
        .height(30.dp), verticalAlignment = Alignment.CenterVertically) {
        Symbol("Vote", if (vote != null && !voted) ink else tint, 13, filled = voted)
        if (score.isNotEmpty()) Label(score, Modifier.padding(start = 5.dp), 13, tint, FontWeight.Bold)
    }
}

@Composable
internal fun Quiet(text: String, modifier: Modifier = Modifier, color: Color = muted, weight: FontWeight = FontWeight.Normal,
                   size: Int = 13, above: Dp = 0.dp, action: (() -> Unit)? = null) {
    Label(text, modifier.clip(RoundedCornerShape(6.dp))
        .then(if (action == null) Modifier else Modifier.clickable(role = Role.Button, onClick = action)).padding(top = above), size, color, weight, 1)
}

/** An icon in the tray under a story, with its number. Without an action it only shows the number. */
@Composable
private fun TrayItem(symbol: String, description: String, modifier: Modifier, number: String = "", tint: Color = muted,
                     filled: Boolean = false, action: (() -> Unit)?) {
    Row(modifier.height(38.dp).clip(RoundedCornerShape(12.dp))
        .then(if (action == null) Modifier else Modifier.clickable(role = Role.Button, onClick = action))
        .clearAndSetSemantics {
            contentDescription = description
            if (action != null) { role = Role.Button; onClick { action(); true } }
        }.padding(start = 12.dp), Arrangement.spacedBy(7.dp), Alignment.CenterVertically) {
        Box(Modifier.graphicsLayer { alpha = if (action == null) .5f else 1f }) { Symbol(symbol, tint, 18, filled) }
        // At the largest text sizes four digits do not fit beside the next icon.
        val value = number.toIntOrNull()?.takeIf { it >= 1000 && LocalDensity.current.fontScale > 1.5f }
        if (number.isNotEmpty()) Label(if (value == null) number else "${value / 1000}.${value / 100 % 10}k", size = 13, color = tint, weight = FontWeight.Medium, lines = 1)
    }
}

/** Everything to do with a story, in one line of evenly spaced icons. The first sits under the title and the last
 *  under the article button. The vote keeps its place while the account is still being checked. */
@Composable
private fun Tray(row: JSONObject, reader: Reader, remove: (() -> Unit)?) {
    val context = LocalContext.current
    val id = row.text("id")
    val score = count(row.text("score"))
    val voted = row.optBoolean("voted")
    val signIn: (() -> Unit)? = if (!reader.signedOut || reader.path.startsWith("@")) null
        else ({ reader.site("/login?goto=" + Uri.encode(reader.path.drop(1).ifEmpty { "news" })) })
    val vote = voteOn(row, reader) ?: signIn.takeIf { score.isNotEmpty() }
    val comments = row.text("comments")
    Row(Modifier.fillMaxWidth().padding(start = 4.dp, end = 5.dp), verticalAlignment = Alignment.CenterVertically) {
        if (score.isNotEmpty() || vote != null) TrayItem("Vote", (when { vote == null -> "Score"; vote == signIn -> "Sign in to upvote"; voted -> "Unvote"; else -> "Upvote" }) +
            if (score.isEmpty()) "" else ", $score points", Modifier.weight(1f), score, if (voted) accent else muted, voted, vote)
        // A job post has no discussion. A bookmark does not keep the number.
        if (comments.isNotBlank() || remove != null) TrayItem("Discussion", comments.replace('\u00a0', ' ').ifBlank { "Discussion" },
            Modifier.weight(1f), if (comments.isBlank()) "" else count(comments).ifEmpty { "0" }) { reader.item(id) }
        val saved = remove != null || id in reader.library.ids
        TrayItem("Saved", if (remove != null) "Remove bookmark" else if (saved) "Edit bookmark" else "Save", Modifier.weight(1f),
            tint = if (saved) accent else muted, filled = saved, action = remove ?: { reader.keep(row) })
        TrayItem("Share", "Share discussion", Modifier.weight(1f)) { share(context, "https://news.ycombinator.com/item?id=$id") }
        TrayItem("More", "Story actions", Modifier.width(48.dp)) { reader.storyMenu = row }
    }
}

/** Compose grows small touch targets to 48dp. Above a title that growth would take the title's own taps. */
@Composable
private fun ExactTouch(content: @Composable () -> Unit) {
    val base = LocalViewConfiguration.current
    val exact = remember(base) { object : ViewConfiguration by base { override val minimumTouchTargetSize = DpSize.Zero } }
    CompositionLocalProvider(LocalViewConfiguration provides exact, content = content)
}

/** The story opens its discussion. The button beside the title opens the article itself. */
@Composable
internal fun Story(row: JSONObject, reader: Reader, note: String = "", remove: (() -> Unit)? = null) {
    val id = row.text("id")
    val vote = voteOn(row, reader)?.takeIf { !row.optBoolean("voted") }
    Swipeable(right = vote?.let { Swipe("Vote", it) }, left = Swipe(if (remove == null) "Saved" else "Close", remove ?: { reader.keep(row) })) {
        Column(Modifier.fillMaxWidth().background(card).held("Story actions") { reader.storyMenu = row }
            .clickable(role = Role.Button) { reader.item(id) }) {
            Row {
                val linked = row.text("articleUrl").isNotBlank()
                Column(Modifier.weight(1f).padding(start = Gutter, end = if (linked) 0.dp else Gutter)) {
                    val domain = row.text("domain")
                    val rank = row.text("rank").trimEnd('.')
                    val author = row.text("submitter")
                    ExactTouch {
                        Row(verticalAlignment = Alignment.Bottom) {
                            if (rank.isNotEmpty()) Label("$rank  ", size = 13, color = muted, weight = FontWeight.Bold)
                            Quiet(domain.ifBlank { "Hacker News" }, Modifier.weight(1f, false), above = 10.dp,
                                action = if (!domain.matches(Regex("[a-zA-Z0-9.-]{1,253}"))) null else ({ reader.open("/from?site=$domain") }))
                            if (author.isNotBlank()) {
                                Label(" · ", Modifier.clearAndSetSemantics { }, 13, muted)
                                Quiet(author, Modifier.widthIn(max = 120.dp), above = 10.dp) { reader.user(author) }
                            }
                            val age = row.text("age")
                            if (age.isNotBlank()) Label(" · " + compactAge(age), Modifier.clearAndSetSemantics { contentDescription = age }, 13, muted, lines = 1)
                        }
                    }
                    StoryTitle(row, reader, Modifier.padding(top = 1.dp))
                    if (reader.searching && row.text("excerpt").isNotBlank())
                        SearchMatch(row.text("excerpt"), reader.search.query, Modifier.padding(top = 4.dp), excerpt = true)
                    if (note.isNotEmpty()) Label(note, Modifier.padding(top = 4.dp), 14, muted, lines = 3)
                }
                // The touch target reaches past the visible button.
                if (linked) Box(Modifier.width(64.dp).height(42.dp).clickable(remember { MutableInteractionSource() }, null, role = Role.Button) { reader.article(row) }
                    .semantics { contentDescription = "Open article" }.padding(top = 6.dp), Alignment.Center) {
                    Box(Modifier.size(36.dp).background(surface, RoundedCornerShape(11.dp)), Alignment.Center) { Symbol("Website", accent, 18) }
                }
            }
            Tray(row, reader, remove)
        }
    }
    Divider(Modifier.background(card).padding(start = Gutter))
}

@Composable
fun Recovery(reason: String, retry: () -> Unit) {
    Column(Modifier.fillMaxSize().background(paper).safeDrawingPadding(), Arrangement.Center) {
        Empty("Refresh", "Connection interrupted", "Couldn’t keep the page open ($reason).") {
            Action("Reopen Hacker News", tone = Tone.MAIN, action = retry)
        }
    }
}
