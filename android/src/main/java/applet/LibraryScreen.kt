package applet

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import kotlinx.coroutines.*
import org.json.JSONObject

@Composable
fun StoryMenu(row: JSONObject, reader: Reader) {
    val context = LocalContext.current
    val id = row.text("id")
    val link = "https://news.ycombinator.com/item?id=$id"
    fun close() { reader.storyMenu = null }
    Dialog(::close) {
        Column(Modifier.fillMaxWidth().background(card, RoundedCornerShape(18.dp))
            .verticalScroll(rememberScrollState()).padding(16.dp)) {
            Label(row.text("title"), weight = FontWeight.Bold)
            Control(if (id in reader.library.ids) "Edit bookmark" else "Save story") { reader.save(row) }
            if (reader.account.isNotEmpty() && !reader.path.startsWith("@")) {
                Vote(row, reader)
                if (row.optBoolean("canHide")) Control("Hide") {
                    reader.actions.ask("Hide", "setHidden", "hide:$id", JSONObject().put("id", id).put("undo", false))
                }
                if (row.optBoolean("canUnhide")) Control("Unhide") {
                    reader.actions.ask("Unhide", "setHidden", "unhide:$id", JSONObject().put("id", id).put("undo", true))
                }
                if (row.optBoolean("canFlag")) Control("Flag") {
                    reader.actions.ask("Flag", "setFlagged", "flag:$id", JSONObject().put("id", id).put("undo", false))
                }
            }
            Control("Discussion") { close(); reader.item(id) }
            val links = linkedMapOf("discussion" to link)
            val article = row.text("articleUrl")
            if (article.startsWith("https://") || article.startsWith("http://")) links["article"] = article
            for ((kind, url) in links) {
                Control("Copy $kind link") {
                    context.getSystemService(ClipboardManager::class.java)?.setPrimaryClip(ClipData.newPlainText(kind, url))
                    close()
                }
                Control("Share $kind") {
                    close()
                    context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND)
                        .setType("text/plain").putExtra(Intent.EXTRA_TEXT, url), null))
                }
            }
            Control("Cancel", action = ::close)
        }
    }
}

@Composable
fun LibraryScreen(reader: Reader) = key(reader.path) {
    val library = reader.library
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var listing by remember { mutableStateOf(true) }
    var loaded by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var retry by remember { mutableIntStateOf(0) }
    var entry by remember { mutableStateOf<JSONObject?>(null) }
    var note by remember { mutableStateOf("") }
    var selected by remember { mutableStateOf(emptySet<String>()) }
    var folder by remember { mutableStateOf<JSONObject?>(null) }
    var name by remember { mutableStateOf("") }
    var deleting by remember { mutableStateOf(false) }
    val editing = reader.path == "@save"
    val saved = reader.path == "@saved"
    val story = reader.editing
    suspend fun runAction(action: suspend () -> Unit) {
        error = ""
        try {
            action()
        } catch (e: CancellationException) {
            throw e
        } catch (e: LibraryError) {
            error = e.message.orEmpty()
        } catch (_: Exception) {
            error = "Couldn’t access bookmarks. Try again."
        }
    }
    fun change(action: suspend () -> Unit) {
        if (busy) return
        busy = true
        scope.launch {
            try { runAction(action) } finally { busy = false }
        }
    }
    LaunchedEffect(retry) {
        runAction {
            library.load()
            if (editing) {
                entry = library.find(requireNotNull(story).getString("id"))
                note = entry?.text("note").orEmpty()
                selected = entry?.folderIds().orEmpty()
            }
            loaded = true
        }
    }
    LaunchedEffect(loaded, library.query, library.filter, retry) {
        if (loaded && saved) {
            listing = true
            library.entries = emptyList()
            library.after = ""
            runAction {
                if (library.query.isNotEmpty()) delay(250)
                library.list()
                val anchor = reader.scroll.firstVisibleItemIndex
                while (library.entries.size <= anchor && library.after.isNotEmpty()) {
                    val last = library.after
                    library.list(true)
                    if (library.after == last) break
                }
            }
            listing = false
        }
    }
    Column(Modifier.fillMaxSize().background(card).padding(horizontal = 16.dp)) {
        if (error.isNotEmpty()) {
            Label(error, color = accent)
            Control("Reload") { retry++ }
        }
        if (busy || !loaded && error.isEmpty()) Label("Working…", color = muted)
        if (!loaded) return@Column
        if (editing && story != null) {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                Label(story.text("title"), Modifier.padding(vertical = 12.dp), 18, weight = FontWeight.Bold)
                Input(note, "Note", Modifier.fillMaxWidth()) { note = it }
                Label("Folders", Modifier.padding(top = 16.dp), color = muted)
                for (f in library.folders) {
                    val id = f.text("id")
                    Control((if (id in selected) "✓ " else "○ ") + f.text("name")) {
                        selected = if (id in selected) selected - id else selected + id
                    }
                }
                Input(name, "New folder", Modifier.fillMaxWidth()) { name = it }
                if (name.isNotBlank()) Control("Create folder") {
                    change {
                        val title = name.trim()
                        library.folder(null, title)
                        selected += library.folders.first { it.text("name") == title }.getString("id")
                        name = ""
                    }
                }
                Divider()
                FlowRow {
                    Control("Save") { change { library.save(story, entry, note, selected); reader.back() } }
                    if (entry != null) Control("Remove") { change { library.remove(requireNotNull(entry)); reader.back() } }
                    Control("Cancel") { reader.back() }
                }
            }
        } else if (saved) {
            Input(library.query, "Search saved stories", Modifier.fillMaxWidth()) { library.query = it }
            LazyRow {
                item { Control("Folders") { reader.open("@folders") } }
                item { Control("Refresh") { retry++ } }
                val choices = listOf("all" to "All", "unfiled" to "Unfiled") +
                    library.folders.map { it.text("id") to it.text("name") }
                items(choices) { (id, title) ->
                    val count = library.counts.optInt(id, library.folders.find { it.text("id") == id }?.optInt("count") ?: 0)
                    Control((if (library.filter == id) "✓ " else "") + "$title ($count)") { library.filter = id }
                }
            }
            if (library.removed != null) Control("Undo removal") { change { library.undo(); library.list() } }
            LazyColumn(Modifier.pullReload { retry++ }, state = if (listing) rememberLazyListState() else reader.scroll) {
                if (listing) item { Label("Loading bookmarks…", color = muted) }
                else if (library.entries.isEmpty() && error.isEmpty()) item { Label("No saved stories here", color = muted) }
                items(library.entries, key = { it.getString("itemId") }) { record ->
                    val row = remember(record) { runCatching { record.story() }.getOrNull() }
                    if (row != null) {
                        val assigned = record.folderIds()
                        val names = library.folders.filter { it.text("id") in assigned }.map { it.text("name") }
                        Label(names.joinToString(" · ").ifEmpty { "Unfiled" },
                            Modifier.padding(start = 12.dp, top = 8.dp), 13, muted)
                        Story(row, reader)
                    } else Label("Unsupported bookmark")
                    val description = record.text("note")
                    if (description.isNotEmpty()) Label(description, Modifier.padding(12.dp), 14, muted)
                    Divider()
                }
                if (library.after.isNotEmpty()) item { Control("More") { change { library.list(true) } } }
            }
        } else {
            Input(name, "Folder name", Modifier.fillMaxWidth()) { name = it }
            FlowRow {
                if (name.isNotBlank()) Control(if (folder == null) "Create" else "Rename") {
                    change { library.folder(folder, name.trim()); folder = null; name = ""; deleting = false }
                }
                if (folder != null) {
                    Control(if (deleting) "Confirm delete" else "Delete") {
                        if (!deleting) deleting = true else change {
                            library.folder(folder, null); folder = null; name = ""; deleting = false
                        }
                    }
                    Control("Cancel") { folder = null; name = ""; deleting = false }
                }
            }
            if (deleting) Label("Stories will stay in Saved.", color = muted)
            LazyColumn {
                items(library.folders, key = { it.getString("id") }) { item ->
                    Control(item.text("name")) { folder = item; name = item.text("name"); deleting = false }
                }
            }
        }
    }
}
