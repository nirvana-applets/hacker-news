package applet

import android.net.Uri
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.*
import kotlinx.coroutines.*
import org.json.JSONObject

// Account names cannot contain "!". A guest draft never becomes a signed-in draft.
internal const val GUEST_AUTHOR = "!guest"

@Composable
fun Composer(reader: Reader) {
    val post = reader.path == "/submit" || reader.path == "@post"
    val parent = reader.path.substringAfter(":", "")
    val guest = reader.path == "@post" && reader.signedOut && reader.account.isEmpty()
    val owner = if (guest) GUEST_AUTHOR else reader.account
    val target = if (post) "post" else "reply:$parent"
    val actions = reader.actions
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (reader.failure.isNotEmpty()) {
            Label(reader.failure)
            Control("Retry") { reader.open(reader.path, false) }
            return@Column
        }
        if (reader.path == "/submit" && reader.form?.optBoolean("rejected") == true) {
            Label("Hacker News returned the form. Check its message before trying again. Your draft is still saved.")
            Control("Read Hacker News message ↗") { reader.site() }
            Control("Return to draft") { reader.open("@post", false) }
            return@Column
        }
        if (reader.path == "/submit" && reader.form?.optBoolean("unidentified") == true) {
            Label("Hacker News doesn’t show the account on this form. Your draft is saved. Check the account and post on the website.")
            Control("Open Hacker News ↗") { reader.site() }
            Control("Return to Home") { reader.tab("/") }
            return@Column
        }
        if (owner.isEmpty()) {
            Label(if (reader.signedOut) "Sign in to continue" else "Waiting for Hacker News to verify your account.")
            Control("Sign in") { reader.site("/login?goto=" + Uri.encode(if (post) "submit" else "item?id=$parent")) }
            Control("View website ↗") { reader.site() }
            return@Column
        }
        key(owner, target) {
            val address = actions.draftKey(owner, target)
            val editor = remember(address) { reader.draft(address) }
            LaunchedEffect(editor) { editor.load() }
            if (editor.failure.isNotEmpty()) {
                Label(editor.failure, color = accent)
                if (editor.conflict) {
                    for ((label, draft) in listOf("Your edits" to editor.value, "Stored draft" to editor.alternative)) {
                        Label(label, color = muted)
                        val text = listOf("title", "url", "text").mapNotNull { draft?.text(it) }
                            .filter(String::isNotBlank).joinToString("\n")
                        Label(text.ifBlank { "Empty draft" }, Modifier.fillMaxWidth().background(surface).padding(12.dp))
                    }
                    Control("Keep my edits") { editor.resolve(false) }
                    Control("Use stored draft") { editor.resolve(true) }
                } else if (editor.ready) Control("Retry saving") { editor.save() }
            }
            if (editor.ready && !editor.conflict) {
                val title = editor.value.text("title")
                val url = editor.value.text("url")
                val text = editor.value.text("text")
                val encoded = editor.value.toString()
                val saved = editor.saved
                if (guest) Label("Guest draft on this device. Each signed-in account has its own draft.", color = muted)
                else Label("Writing as $owner", color = muted)
                if (post) {
                    Input(title, "Title", Modifier.fillMaxWidth()) { editor.edit("title", it.take(80)) }
                    Label("${title.trim().length} of 80", color = muted)
                    Input(url, "URL", Modifier.fillMaxWidth()) { editor.edit("url", it.take(2048)) }
                }
                if (!post) ReplyContext(reader.detail?.optJSONObject("head"), parent)
                Label(if (post) "Text" else "Reply")
                DraftBody(text, !post) { editor.edit("text", it) }
                if (post) Label("Leave the URL blank to ask a question. With a URL, the text becomes the first comment.", color = muted)
                if (saved == encoded) Label("Draft saved", color = muted)
                val validUrl = url.isBlank() || runCatching {
                    val uri = java.net.URI(url.trim())
                    uri.scheme in listOf("https", "http") && uri.host != null && uri.userInfo == null
                }.getOrDefault(false)
                if (!validUrl) Label("Enter an http or https URL.", color = accent)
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
                if (!guest && post && title.isBlank()) Label("Enter a title to check the form.", color = muted)
                if (guest) {
                    if (saved == encoded) Control("Sign in · guest draft stays here") { reader.site("/login?goto=submit") }
                } else if (reviewed) {
                    Label("This draft may have been opened on Hacker News. Check whether you posted it before using it again.")
                    Control("Keep editing") { checkPrevious = true; editor.resumeEditing() }
                } else if (post && live == null) {
                    if (saved == encoded && title.isNotBlank() && validUrl)
                        Control("Check Hacker News form") { reader.open("/submit", false) }
                } else if (post && identical || !post && actions.matchesReply(target, text)) {
                    Label("Review the copy on Hacker News. Your local draft is still here.")
                    Control("Review on Hacker News") {
                        handoff { if (post) reader.site() else reader.showCommentForm() }
                    }
                    if (post && saved == encoded) Control("Submit post") {
                        actions.ask("Submit post", "submit", "submit", JSONObject(encoded))
                    }
                } else if (post && occupied || !post && (checkPrevious || actions.prepared == target || actions.failedReply == target)) {
                    Label("The website may hold an earlier copy. Review it before replacing the form.")
                    var reset by remember { mutableStateOf(false) }
                    if (!reset) Control("Reload blank form") { reset = true }
                    else {
                        Label("Discard changes on the website? Your local draft will stay here.")
                        Control("Keep website changes") { reset = false }
                        Control("Discard website changes") { reset = false; checkPrevious = false; reader.open(reader.path, false) }
                    }
                } else if (saved == encoded && if (post) live != null && title.isNotBlank() && validUrl else text.isNotBlank()) {
                    Control("Prepare for review") {
                        actions.ask("Copy to Hacker News", if (post) "preparePost" else "prepareReply", target,
                            if (post) JSONObject(encoded) else JSONObject().put("parent", parent).put("text", text))
                    }
                }
                if (!post && text.isNotBlank() && !actions.busy &&
                    !reviewed && (actions.failedReply == target ||
                        actions.review?.target == target && actions.review?.command == "prepareReply")) {
                    val context = androidx.compose.ui.platform.LocalContext.current
                    Label("Check the account and the form before pasting. Copying puts your draft on the device clipboard.")
                    Control("Copy and open on Hacker News") {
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
                if (post && reader.path == "@post") Control("Read the guidelines") { reader.open("/newsguidelines.html") }
                Label("*text* for italics · Blank line for a paragraph · Indent code by two spaces · URLs become links", color = muted)
                Control("Open website") {
                    val copied = actions.prepared == target || actions.failedReply == target ||
                        actions.review?.target == target && actions.review?.command == "prepareReply"
                    if (marking) return@Control
                    if (post || reviewed || !copied) reader.site() else handoff { reader.site() }
                }
                if (title.isNotEmpty() || text.isNotEmpty() || url.isNotEmpty()) {
                    var discard by remember { mutableStateOf(false) }
                    if (!discard) Control("Discard local draft") { discard = true }
                    else {
                        Label("Delete this draft from the applet?")
                        Control("Keep draft") { discard = false }
                        Control("Delete draft") { editor.discard(); discard = false }
                    }
                }
            }
        }
    }
}

@Composable
private fun ReplyContext(head: JSONObject?, parent: String) {
    val comment = head?.optJSONObject("comment")?.takeIf { it.text("id") == parent }
    val story = head?.optJSONObject("story")?.takeIf { it.text("id") == parent }
        ?: comment?.optJSONObject("onStory")
    story?.text("title")?.takeIf { it.isNotBlank() }?.let { Label(it, color = muted) }
    if (comment != null) {
        Label("Replying to " + comment.text("author"), color = accent)
        val parts = comment.optJSONArray("parts") ?: return
        val quote = buildString {
            for (i in 0 until parts.length()) {
                append(parts.optJSONObject(i)?.text("text").orEmpty())
                if (length > 320) break
            }
        }
        Label(if (quote.length > 320 || comment.optBoolean("tooLong")) quote.take(320) + "…" else quote,
            Modifier.fillMaxWidth().background(surface).padding(12.dp), color = muted)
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
    if (reply) {
        FlowRow {
            Control("Italic") { update(formatDraft(current, "*", "*")) }
            Control("Code") { update(formatDraft(current, "\n\n  ")) }
            Control("Link") { update(formatDraft(current, "https://")) }
            Control("Paragraph") { update(formatDraft(current, "\n\n")) }
        }
    }
    BasicTextField(current, ::update, Modifier.fillMaxWidth().heightIn(min = 160.dp)
        .background(surface).padding(12.dp).semantics { contentDescription = "Draft text" },
        textStyle = TextStyle(color = ink, fontSize = 16.sp), cursorBrush = SolidColor(accent))
}
