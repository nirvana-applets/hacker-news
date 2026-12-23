package applet

import android.net.Uri
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.*
import kotlinx.coroutines.*
import org.json.JSONObject

// Account names cannot contain "!". A guest draft never becomes a signed-in draft.
internal const val GUEST_AUTHOR = "!guest"

@Composable
fun Composer(reader: Reader, end: Dp) {
    val post = reader.path == "/submit" || reader.path == "@post"
    val parent = reader.path.substringAfter(":", "")
    val guest = reader.path == "@post" && reader.signedOut && reader.account.isEmpty()
    val owner = if (guest) GUEST_AUTHOR else reader.account
    val target = if (post) "post" else "reply:$parent"
    val actions = reader.actions
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())
        .padding(start = Gutter, end = Gutter, top = 12.dp, bottom = 24.dp + end), Arrangement.spacedBy(16.dp)) {
        if (reader.failure.isNotEmpty()) {
            Empty("Info", reader.failure) { Action("Retry", tone = Tone.MAIN) { reader.open(reader.path, false) } }
            return@Column
        }
        if (reader.path == "/submit" && reader.form?.optBoolean("rejected") == true) {
            Label("Hacker News returned the form. Check its message before trying again. Your draft is still saved.")
            Wide("Read Hacker News message", Tone.MAIN) { reader.site() }
            Wide("Return to draft") { reader.open("@post", false) }
            return@Column
        }
        if (reader.path == "/submit" && reader.form?.optBoolean("unidentified") == true) {
            Label("Hacker News doesn’t show the account on this form. Your draft is saved. Check the account and post on the website.")
            Wide("Open Hacker News", Tone.MAIN) { reader.site() }
            Wide("Return to Home") { reader.tab("/") }
            return@Column
        }
        if (owner.isEmpty()) {
            if (reader.signedOut || reader.accountUnavailable) Empty("Me", "Sign in to continue", "Your account stays on the Hacker News website.") {
                Action("View website") { reader.site() }
                Action("Sign in", tone = Tone.MAIN) { reader.site("/login?goto=" + Uri.encode(if (post) "submit" else "item?id=$parent")) }
            } else ComposerBones(post)
            return@Column
        }
        key(owner, target) {
            val address = actions.draftKey(owner, target)
            val editor = remember(address) { reader.draft(address) }
            LaunchedEffect(editor) { editor.load() }
            if (!editor.ready && editor.failure.isEmpty()) ComposerBones(post)
            if (editor.failure.isNotEmpty()) {
                if (editor.conflict) {
                    Note(editor.failure)
                    for ((label, draft) in listOf("Your edits" to editor.value, "Stored draft" to editor.alternative)) {
                        val text = listOf("title", "url", "text").mapNotNull { draft?.text(it) }
                            .filter(String::isNotBlank).joinToString("\n")
                        Group(label) { Label(text.ifBlank { "Empty draft" }, Modifier.padding(Gutter)) }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Action("Use stored draft", Modifier.weight(1f)) { editor.resolve(true) }
                        Action("Keep my edits", Modifier.weight(1f), Tone.MAIN) { editor.resolve(false) }
                    }
                } else Note(editor.failure) {
                    if (editor.ready) Action("Retry saving", tone = Tone.PLAIN) { editor.save() }
                }
            }
            if (editor.ready && !editor.conflict) {
                val title = editor.value.text("title")
                val url = editor.value.text("url")
                val text = editor.value.text("text")
                val encoded = editor.value.toString()
                val saved = editor.saved
                if (!post) ReplyContext(reader.detail?.optJSONObject("head"), parent)
                Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp)) {
                    Label(if (guest) "Guest draft on this device" else "Writing as $owner", Modifier.weight(1f), 13, muted)
                    if (listOf(title, url, text).any { it.isNotBlank() }) Label(if (saved == encoded) "Draft saved" else "Saving…", size = 13, color = muted)
                }
                if (post) {
                    Column {
                        Row(Modifier.padding(end = 4.dp)) {
                            Heading("Title", Modifier.weight(1f))
                            Label("${title.trim().length} of 80", size = 13, color = muted)
                        }
                        Input(title, "Say what it is about", Modifier.fillMaxWidth()) { editor.edit("title", it.take(80)) }
                    }
                    Column { Heading("Link"); Input(url, "https://", Modifier.fillMaxWidth()) { editor.edit("url", it.take(2048)) } }
                }
                Column {
                    Heading(if (post) "Text" else "Reply")
                    DraftBody(text, !post) { editor.edit("text", it) }
                    Label(if (post) "Leave the link blank to ask a question. With a link, the text becomes the first comment."
                        else "*text* for italics. Leave a blank line between paragraphs. Indent code by two spaces.",
                        Modifier.padding(start = 4.dp, end = 4.dp, top = 8.dp), 13, muted)
                }
                val validUrl = url.isBlank() || runCatching {
                    val uri = java.net.URI(url.trim())
                    uri.scheme in listOf("https", "http") && uri.host != null && uri.userInfo == null
                }.getOrDefault(false)
                if (!validUrl) Label("Enter an http or https URL.", size = 14, color = accent)
                val live = reader.form?.takeIf { it.text("owner") == owner }
                val identical = live != null && title.isNotBlank() && live.text("title") == title &&
                    live.text("url") == url && live.text("text") == text
                val occupied = live != null && listOf("title", "url", "text").any { live.text(it).isNotEmpty() }
                val scope = rememberCoroutineScope()
                var checkPrevious by remember { mutableStateOf(false) }
                val reviewed = !post && editor.value.optBoolean("reviewed")
                var marking by remember { mutableStateOf(false) }
                fun handoff(show: () -> Unit) {
                    if (marking) return
                    if (post) return show()
                    marking = true
                    scope.launch {
                        try {
                            val marked = editor.markReviewed()
                            if (reader.account != owner || reader.path != "@reply:$parent") return@launch
                            if (marked && editor.value.text("text") == text) show()
                            else reader.notice = "Wait for your draft to save before opening Hacker News."
                        } finally {
                            marking = false
                        }
                    }
                }
                if (!guest && post && title.isBlank()) Label("Enter a title to check the form.", size = 14, color = muted)
                if (guest) {
                    if (saved == encoded) Wide("Sign in", Tone.MAIN) { reader.site("/login?goto=submit") }
                } else if (reviewed) {
                    Note("This draft may have been opened on Hacker News. Check whether you posted it before using it again.") {
                        Action("Keep editing", tone = Tone.PLAIN) { checkPrevious = true; editor.resumeEditing() }
                    }
                } else if (post && live == null) {
                    if (saved == encoded && title.isNotBlank() && validUrl)
                        Wide("Check Hacker News form", Tone.MAIN) { reader.open("/submit", false) }
                } else if (post && identical || !post && actions.matchesReply(target, text)) {
                    Label("Review the copy on Hacker News. Your local draft is still here.", size = 14, color = muted)
                    Wide("Review on Hacker News", if (post) Tone.SOFT else Tone.MAIN) {
                        handoff { if (post) reader.site() else reader.showCommentForm() }
                    }
                    if (post && saved == encoded) Wide("Submit post", Tone.MAIN) {
                        actions.ask("Submit post", "submit", "submit", JSONObject(encoded))
                    }
                } else if (post && occupied || !post && (checkPrevious || actions.prepared == target || actions.failedReply == target)) {
                    var reset by remember { mutableStateOf(false) }
                    Note(if (reset) "Discard changes on the website? Your local draft will stay here."
                        else "The website may hold an earlier copy. Review it before replacing the form.") {
                        if (!reset) Action("Reload blank form", tone = Tone.PLAIN) { reset = true }
                        else {
                            Action("Keep website changes", tone = Tone.PLAIN) { reset = false }
                            Action("Discard website changes", tone = Tone.PLAIN) { reset = false; checkPrevious = false; reader.open(reader.path, false) }
                        }
                    }
                } else if (saved == encoded && if (post) live != null && title.isNotBlank() && validUrl else text.isNotBlank()) {
                    Wide("Prepare for review", Tone.MAIN) {
                        actions.ask("Copy to Hacker News", if (post) "preparePost" else "prepareReply", target,
                            if (post) JSONObject(encoded) else JSONObject().put("parent", parent).put("text", text))
                    }
                }
                if (!post && text.isNotBlank() && !actions.busy &&
                    !reviewed && (actions.failedReply == target ||
                        actions.review?.target == target && actions.review?.command == "prepareReply")) {
                    val context = androidx.compose.ui.platform.LocalContext.current
                    Label("Check the account and the form before pasting. Copying puts your draft on the device clipboard.", size = 14, color = muted)
                    Wide("Copy and open on Hacker News") {
                        handoff {
                            val clip = android.content.ClipData.newPlainText("Reply", text)
                            clip.description.extras = android.os.PersistableBundle().apply {
                                putBoolean("android.content.extra.IS_SENSITIVE", true)
                            }
                            context.getSystemService(android.content.ClipboardManager::class.java)
                                ?.setPrimaryClip(clip)
                            reader.site()
                        }
                    }
                }
                var discard by remember { mutableStateOf(false) }
                Group {
                    if (post && reader.path == "@post") Entry("Read the guidelines", symbol = "Guide", arrow = true) { reader.open("/newsguidelines.html") }
                    Entry("Open website", symbol = "Website") {
                        val copied = actions.prepared == target || actions.failedReply == target ||
                            actions.review?.target == target && actions.review?.command == "prepareReply"
                        if (marking) return@Entry
                        if (post || reviewed || !copied) reader.site() else handoff { reader.site() }
                    }
                    if (title.isNotEmpty() || text.isNotEmpty() || url.isNotEmpty())
                        Entry("Discard local draft", symbol = "Delete", tint = accent) { discard = true }
                }
                Sheet(if (discard) editor else null, { discard = false }) {
                    SheetTitle("Delete this draft?", "It is only stored in this applet.")
                    Row(Modifier.fillMaxWidth().padding(horizontal = Gutter, vertical = 8.dp), Arrangement.spacedBy(12.dp)) {
                        Action("Keep draft", Modifier.weight(1f)) { discard = false }
                        Action("Delete draft", Modifier.weight(1f), Tone.MAIN) { editor.discard(); discard = false }
                    }
                }
            }
        }
    }
}

@Composable
private fun Wide(text: String, tone: Tone = Tone.SOFT, action: () -> Unit) = Action(text, Modifier.fillMaxWidth(), tone, action = action)

@Composable
private fun ComposerBones(post: Boolean) = Loading {
    Bone(.4f, size = 13)
    repeat(if (post) 2 else 0) {
        Spacer(Modifier.height(16.dp))
        Bone(.2f, size = 13)
        Spacer(Modifier.padding(top = 8.dp).fillMaxWidth().height(48.dp).background(line, RoundedCornerShape(14.dp)))
    }
    Spacer(Modifier.height(16.dp))
    Bone(.2f, size = 13)
    Spacer(Modifier.padding(top = 8.dp).fillMaxWidth().height(160.dp).background(line, RoundedCornerShape(14.dp)))
}

@Composable
private fun ReplyContext(head: JSONObject?, parent: String) {
    val comment = head?.optJSONObject("comment")?.takeIf { it.text("id") == parent }
    val story = head?.optJSONObject("story")?.takeIf { it.text("id") == parent }
        ?: comment?.optJSONObject("onStory")
    val title = story?.text("title").orEmpty()
    if (title.isBlank() && comment == null) return
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(surface).padding(Gutter), Arrangement.spacedBy(6.dp)) {
        if (title.isNotBlank()) Label(title, weight = FontWeight.Medium)
        if (comment == null) return@Column
        Label("Replying to " + comment.text("author"), size = 13, color = accent, weight = FontWeight.Bold)
        val parts = comment.optJSONArray("parts") ?: return@Column
        val quote = buildString {
            for (i in 0 until parts.length()) {
                append(parts.optJSONObject(i)?.text("text").orEmpty())
                if (length > 320) break
            }
        }
        Label(if (quote.length > 320 || comment.optBoolean("tooLong")) quote.take(320) + "…" else quote, size = 14, color = muted)
    }
}

internal fun formatDraft(value: TextFieldValue, prefix: String, suffix: String = ""): TextFieldValue {
    val start = value.selection.min
    val end = value.selection.max
    if (value.text.length + prefix.length + suffix.length > 10000) return value
    val next = value.text.substring(0, start) + prefix + value.text.substring(start, end) +
        suffix + value.text.substring(end)
    return TextFieldValue(next, TextRange(start + prefix.length, end + prefix.length))
}

internal fun limitPaste(current: TextFieldValue, next: TextFieldValue): TextFieldValue {
    if (next.text.length <= 10000) return next
    val before = current.text.take(current.selection.min)
    val after = current.text.drop(current.selection.max)
    if (!next.text.startsWith(before) || !next.text.endsWith(after)) return current
    val end = 10000 - after.length
    if (end <= before.length) return current
    val boundary = if (next.text[end - 1].isHighSurrogate()) end - 1 else end
    if (boundary <= before.length) return current
    return TextFieldValue(next.text.take(boundary) + after, TextRange(boundary))
}

@Composable
private fun DraftBody(text: String, reply: Boolean, onEdit: (String) -> Unit) {
    var field by remember { mutableStateOf(TextFieldValue(text)) }
    val current = if (field.text == text) field else TextFieldValue(text)
    fun update(next: TextFieldValue) {
        val limited = limitPaste(current, next)
        field = limited
        if (limited.text != text) onEdit(limited.text)
    }
    var focused by remember { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    if (reply) LaunchedEffect(Unit) {
        // Someone who chose to reply came to write. The keyboard waits for the page to settle.
        if (text.isNotEmpty()) return@LaunchedEffect
        delay(350)
        focus.requestFocus()
    }
    val edge by animateColorAsState(if (focused) accent else line, Motion.quick())
    val shape = RoundedCornerShape(14.dp)
    Column(Modifier.fillMaxWidth().clip(shape).background(card).border(1.dp, edge, shape)) {
        BasicTextField(current, ::update, Modifier.fillMaxWidth().heightIn(min = 160.dp).focusRequester(focus).onFocusChanged { focused = it.isFocused }
            .padding(14.dp).semantics { contentDescription = "Draft text" },
            textStyle = TextStyle(color = ink, fontSize = 16.sp, lineHeight = 23.sp), cursorBrush = SolidColor(accent),
            decorationBox = { inner ->
                if (text.isEmpty()) Label(if (reply) "Write your reply" else "Add some context", color = muted)
                inner()
            })
        if (!reply) return@Column
        Divider()
        Row(Modifier.fillMaxWidth()) {
            for ((label, prefix, suffix) in listOf(Triple("Italic", "*", "*"), Triple("Code", "\n\n  ", ""),
                Triple("Link", "https://", ""), Triple("Paragraph", "\n\n", "")))
                Box(Modifier.weight(1f).heightIn(min = 48.dp).clickable(role = Role.Button) {
                    update(formatDraft(current, prefix, suffix))
                    focus.requestFocus()
                },
                    Alignment.Center) { Label(label, size = 14, color = muted, weight = FontWeight.Medium, lines = 1) }
        }
    }
}
