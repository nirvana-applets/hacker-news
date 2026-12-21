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
                Label(if (post) "Text" else "Reply")
                BasicTextField(text, { editor.edit("text", it.take(10000)) }, Modifier.fillMaxWidth().heightIn(min = 160.dp)
                    .background(surface).padding(12.dp).semantics { contentDescription = "Draft text" },
                    textStyle = TextStyle(color = ink, fontSize = 16.sp), cursorBrush = SolidColor(accent))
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
                if (post && title.isBlank()) Label("Enter a title to check the form.", color = muted)
                if (guest) {
                    if (saved == encoded) Control("Sign in to post") { reader.site("/login?goto=submit") }
                } else if (post && live == null) {
                    if (saved == encoded && title.isNotBlank() && validUrl)
                        Control("Check Hacker News form") { reader.open("/submit", false) }
                } else if (post && identical || !post && actions.prepared == target) {
                    Label("Review the copy on Hacker News. Your local draft is still here.")
                    Control("Review on Hacker News") { reader.site() }
                    if (post && saved == encoded) Control("Submit post") {
                        actions.ask("Submit post", "submit", "submit", JSONObject(encoded))
                    }
                } else if (post && occupied) {
                    Label("The website has different text. Review it before replacing the form.")
                    var reset by remember { mutableStateOf(false) }
                    if (!reset) Control("Reload blank form") { reset = true }
                    else {
                        Label("Discard changes on the website? Your local draft will stay here.")
                        Control("Keep website changes") { reset = false }
                        Control("Discard website changes") { reader.open("/submit", false) }
                    }
                } else if (saved == encoded && if (post) live != null && title.isNotBlank() && validUrl else text.isNotBlank()) {
                    Control("Prepare for review") {
                        actions.ask("Copy to Hacker News", if (post) "preparePost" else "prepareReply", target,
                            if (post) JSONObject(encoded) else JSONObject().put("parent", parent).put("text", text))
                    }
                }
                if (post) Control("Read the guidelines") { reader.open("/newsguidelines.html") }
                Control("Formatting help") { reader.open("/formatdoc") }
                Control("Open website") { reader.site() }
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
