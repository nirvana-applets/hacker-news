package applet

import android.content.ClipData
import android.content.ClipboardManager
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import kotlinx.coroutines.*
import org.json.JSONObject

@Composable
fun StoryMenu(reader: Reader) = Sheet(reader.storyMenu, { reader.storyMenu = null }) { row ->
    val context = LocalContext.current
    val id = row.text("id")
    fun close() { reader.storyMenu = null }
    fun act(label: String, command: String, undo: Boolean) = reader.actions.ask(label, command, label.lowercase() + ":$id",
        JSONObject().put("id", id).put("undo", undo))
    fun copy(kind: String, url: String) {
        context.getSystemService(ClipboardManager::class.java)?.setPrimaryClip(ClipData.newPlainText(kind, url))
        close()
    }
    val article = row.text("articleUrl").takeIf { it.startsWith("https://") || it.startsWith("http://") }
    val link = "https://news.ycombinator.com/item?id=$id"
    SheetTitle(row.text("title"), listOf(row.text("domain"), facts(row)).filter { it.isNotBlank() }.joinToString(" · "))
    if (article != null) Entry("Read article", symbol = "Website") { close(); reader.article(row) }
    if (reader.path != "/item?id=$id") Entry("Discussion", symbol = "Discussion") { close(); reader.item(id) }
    Entry(if (id in reader.library.ids) "Edit bookmark" else "Save story", symbol = "Saved") { reader.keep(row) }
    if (reader.account.isNotEmpty() && !reader.path.startsWith("@")) {
        voteOn(row, reader)?.let { Entry(if (row.optBoolean("voted")) "Unvote" else "Upvote", symbol = "Vote", action = it) }
        if (row.optBoolean("canHide")) Entry("Hide", symbol = "Hide") { act("Hide", "setHidden", false) }
        if (row.optBoolean("canUnhide")) Entry("Unhide", symbol = "Hide") { act("Unhide", "setHidden", true) }
        if (row.optBoolean("canFlag")) Entry("Flag", symbol = "Flag") { act("Flag", "setFlagged", false) }
    }
    Divider(Modifier.padding(horizontal = Gutter, vertical = 6.dp))
    if (article != null) {
        Entry("Share article", symbol = "Share") { close(); share(context, article) }
        Entry("Copy article link", symbol = "Copy") { copy("article", article) }
    }
    Entry("Share discussion", symbol = "Share") { close(); share(context, link) }
    Entry("Copy discussion link", symbol = "Copy") { copy("discussion", link) }
}

@Composable
fun LibraryScreen(reader: Reader, end: Dp) = key(reader.path) {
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
    Column(Modifier.fillMaxSize()) {
        Working(busy, rail = false)
        Notice(error.isNotEmpty(), error) { Action("Reload", tone = Tone.PLAIN) { retry++ } }
        when {
            editing && story != null -> Column(Modifier.weight(1f).verticalScroll(rememberScrollState())
                .padding(start = Gutter, end = Gutter, top = 12.dp, bottom = 24.dp + end), Arrangement.spacedBy(20.dp)) {
                Group {
                    Column(Modifier.padding(Gutter)) {
                        Label(story.text("domain").ifBlank { "Hacker News" }, size = 13, color = muted)
                        Label(story.text("title"), Modifier.padding(top = 2.dp), 17, weight = FontWeight.Bold)
                    }
                }
                if (!loaded) {
                    if (error.isEmpty()) Loading { BoneShape(400.dp, 48.dp, shape = RoundedCornerShape(14.dp)); repeat(3) { EntryBones() } }
                    return@Column
                }
                Column { Heading("Note"); Input(note, "Add a note", Modifier.fillMaxWidth(), "Edit") { note = it } }
                Column {
                    Heading("Folders")
                    if (library.folders.isNotEmpty()) Group(modifier = Modifier.padding(bottom = 12.dp)) {
                        for (f in library.folders) {
                            val id = f.text("id")
                            Row(Modifier.fillMaxWidth().heightIn(min = 54.dp).toggleable(id in selected, role = Role.Checkbox) {
                                selected = if (id in selected) selected - id else selected + id
                            }.padding(horizontal = Gutter), Arrangement.spacedBy(14.dp), Alignment.CenterVertically) {
                                Symbol("Folder", if (id in selected) accent else muted, 20, id in selected)
                                Label(f.text("name"), Modifier.weight(1f), 16)
                                if (id in selected) Symbol("Check", accent, 20)
                            }
                        }
                    }
                    NewFolder(name, { name = it }) {
                        change {
                            val title = name.trim()
                            library.folder(null, title)
                            selected += library.folders.first { it.text("name") == title }.getString("id")
                            name = ""
                        }
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Action("Save", Modifier.fillMaxWidth(), Tone.MAIN) { change { library.save(story, entry, note, selected); reader.back() } }
                    if (entry != null) Action("Remove bookmark", Modifier.fillMaxWidth(), Tone.DANGER) {
                        change { library.remove(requireNotNull(entry)); reader.back() }
                    }
                }
            }
            saved -> {
                Input(library.query, "Search saved stories", Modifier.fillMaxWidth().padding(start = Gutter, end = Gutter, top = 2.dp), "Search") { library.query = it }
                LazyRow(Modifier.fillMaxWidth().padding(vertical = 4.dp), contentPadding = PaddingValues(horizontal = Gutter),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    val choices = listOf("all" to "All", "unfiled" to "Unfiled") +
                        library.folders.map { it.text("id") to it.text("name") }
                    items(choices) { (id, title) ->
                        val count = library.counts.optInt(id, library.folders.find { it.text("id") == id }?.optInt("count") ?: 0)
                        Chip(if (count > 0) "$title  $count" else title, library.filter == id) { library.filter = id }
                    }
                    item { Chip("Edit folders", role = Role.Button) { reader.open("@folders") } }
                }
                Notice(library.removed != null, "Removed from Saved.") {
                    Action("Undo", tone = Tone.PLAIN) { change { library.undo(); library.list() } }
                }
                Divider()
                val waiting = !loaded || listing
                Pull(false, Modifier.weight(1f).fillMaxWidth().background(card), { retry++ }) {
                    LazyColumn(Modifier.fillMaxSize(), if (waiting) rememberLazyListState() else reader.scroll, PaddingValues(bottom = end)) {
                        if (waiting) { if (error.isEmpty()) item { Loading { repeat(6) { StoryBones(it) } } } }
                        else if (library.entries.isEmpty() && error.isEmpty()) item {
                            if (library.query.isEmpty()) Empty("Saved", "No saved stories here", "Swipe a story to the left, or use the bookmark in its discussion.")
                            else Empty("Search", "No matches", "Try other words.")
                        }
                        items(library.entries, key = { it.getString("itemId") }) { record ->
                            val row = remember(record) { runCatching { record.story() }.getOrNull() }
                            val names = record.folderIds().let { ids -> library.folders.filter { it.text("id") in ids }.map { it.text("name") } }
                            Box(Modifier.animateItem()) {
                                if (row != null) Story(row, reader, listOf(names.joinToString(", "), record.text("note"))
                                    .filter { it.isNotBlank() }.joinToString(" · ")) { change { library.remove(record); library.list() } }
                                else Label("Unsupported bookmark", Modifier.padding(Gutter), color = muted)
                            }
                        }
                        if (library.after.isNotEmpty()) item {
                            Action("More", Modifier.fillMaxWidth().padding(Gutter)) { change { library.list(true) } }
                        }
                    }
                }
            }
            else -> Column(Modifier.weight(1f).verticalScroll(rememberScrollState())
                .padding(start = Gutter, end = Gutter, top = 12.dp, bottom = 24.dp + end), Arrangement.spacedBy(20.dp)) {
                NewFolder(if (folder == null) name else "", { name = it }) { change { library.folder(null, name.trim()); name = "" } }
                if (!loaded) { if (error.isEmpty()) Group { Loading { repeat(3) { EntryBones() } } } }
                else if (library.folders.isEmpty()) Empty("Folder", "No folders yet", "Folders keep saved stories together on this device.")
                else Group {
                    for (item in library.folders) {
                        val count = library.counts.optInt(item.text("id"), item.optInt("count"))
                        Entry(item.text("name"), "$count " + if (count == 1) "story" else "stories", "Folder", arrow = true) {
                            folder = item; name = item.text("name"); deleting = false
                        }
                    }
                }
            }
        }
    }
    fun close() { folder = null; name = ""; deleting = false }
    Sheet(folder, ::close) { item ->
        SheetTitle(item.text("name"))
        Column(Modifier.padding(horizontal = Gutter), Arrangement.spacedBy(12.dp)) {
            if (deleting) Label("Delete this folder? Its stories stay in Saved.")
            else Input(name, "Folder name", Modifier.fillMaxWidth(), "Folder") { name = it }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                if (deleting) {
                    Action("Keep", Modifier.weight(1f)) { deleting = false }
                    Action("Confirm delete", Modifier.weight(1f), Tone.MAIN) { change { library.folder(item, null); close() } }
                } else {
                    Action("Delete", Modifier.weight(1f), Tone.DANGER) { deleting = true }
                    Action("Rename", Modifier.weight(1f), Tone.MAIN, enabled = name.isNotBlank() && name.trim() != item.text("name")) {
                        change { library.folder(item, name.trim()); close() }
                    }
                }
            }
        }
    }
}

@Composable
private fun NewFolder(name: String, edit: (String) -> Unit, create: () -> Unit) {
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
        Input(name, "New folder", Modifier.weight(1f), "Folder", change = edit)
        Action("Create", enabled = name.isNotBlank(), description = "Create folder", action = create)
    }
}

@Composable
private fun EntryBones() {
    Row(Modifier.fillMaxWidth().height(54.dp).padding(horizontal = Gutter), Arrangement.spacedBy(14.dp), Alignment.CenterVertically) {
        BoneShape(20.dp, 20.dp, shape = RoundedCornerShape(6.dp))
        Bone(.45f, size = 16)
    }
}
