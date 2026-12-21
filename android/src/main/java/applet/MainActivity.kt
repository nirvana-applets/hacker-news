package applet

import android.os.Bundle
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.enableEdgeToEdge
import androidx.activity.SystemBarStyle
import androidx.activity.OnBackPressedCallback
import androidx.compose.runtime.*
import androidx.compose.ui.platform.ComposeView
import computer.nirvana.moksha.contracts.Bounds
import computer.nirvana.moksha.contracts.Query
import computer.nirvana.moksha.runtime.DebugControls
import computer.nirvana.moksha.sdk.*
import kotlinx.coroutines.*
import org.json.JSONObject

class MainActivity : ComponentActivity() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var session: Session? = null
    private val reader = Reader()
    private var started = false
    private var foreground: Job? = null

    override fun onCreate(saved: Bundle?) {
        super.onCreate(saved)
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.light(0, 0))
        DebugControls.install(this)
        val root = FrameLayout(this)
        setContentView(root)
        val view = ComposeView(this).apply { setContent { News(reader) } }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (!reader.back()) finish()
            }
        })
        scope.launch {
            try {
                val opened = Session.open(this@MainActivity, Bindings.CONFIG, Bindings.MODULE)
                session = opened
                opened.mount("primary", root, view, 0xfff8f6f2.toInt()) {
                    reader.failure = "Couldn’t read the website"
                }
                resumeReader()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                if (view.parent == null) root.addView(view)
                reader.failure = "Couldn’t start Hacker News"
            }
        }
    }

    private fun resumeReader() {
        val client = session ?: return
        if (!started || foreground != null) return
        foreground = scope.launch {
            reader.attach(client, this)
            awaitCancellation()
        }
    }

    override fun onStart() {
        super.onStart()
        started = true
        resumeReader()
    }

    override fun onStop() {
        started = false
        foreground?.cancel()
        foreground = null
        reader.detach()
        super.onStop()
    }

    override fun onDestroy() {
        scope.cancel()
        session?.close()
        super.onDestroy()
    }
}

data class Feed(val label: String, val title: String, val path: String)
val feeds = listOf(
    Feed("Top", "Top stories", "/"), Feed("New", "New stories", "/newest"),
    Feed("Best", "Best stories", "/best"), Feed("Ask", "Ask HN", "/ask"),
    Feed("Show", "Show HN", "/show"), Feed("Jobs", "Jobs", "/jobs"),
    Feed("Past", "Past stories", "/front"), Feed("Comments", "Comments", "/newcomments")
)

fun JSONObject.text(name: String): String = if (isNull(name)) "" else optString(name)

class Reader {
    private lateinit var session: Session
    private var active: CoroutineScope? = null
    private var watch: Job? = null
    private val history = mutableStateListOf<String>()
    var path by mutableStateOf("/")
        private set
    var options by mutableStateOf(false)
    var rows by mutableStateOf<List<JSONObject>?>(null)
    var more by mutableStateOf("")
    var failure by mutableStateOf("")
    val chosen get() = feeds.firstOrNull { it.path == path.substringBefore('?') }
    val pushed get() = history.isNotEmpty()

    fun attach(client: Session, scope: CoroutineScope) {
        session = client
        active = scope
        read(false)
    }

    fun detach() {
        active = null
        rows = null
        more = ""
    }

    fun back(): Boolean {
        if (options) options = false
        else if (pushed) open(history.removeAt(history.lastIndex), false)
        else return false
        return true
    }

    fun open(next: String, push: Boolean = true) {
        if (push) history.add(path)
        path = next
        options = false
        read(true)
    }

    fun site(target: String? = null) {
        active?.launch {
            try {
                if (target == null || session.loadPath("primary", target)) session.showWebsite("primary")
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { failure = "Website unavailable" }
        }
    }

    private suspend fun observe(name: String, key: String, limit: Int, update: (List<JSONObject>) -> Unit) {
        val query = Query("primary", name, mapOf("feedKey" to key), "memory", emptyList(), "memory")
        session.observe(query, Bounds(0, limit)) { JSONObject(it) }.use { sub ->
            sub.states.collect { state ->
                when (state) {
                    is FeedState.Rows -> {
                        currentCoroutineContext().ensureActive()
                        if (key == path) update(state.items.map { it.value })
                    }
                    is FeedState.Failed -> failure = "Couldn’t read this page"
                    else -> Unit
                }
            }
        }
    }

    private fun read(load: Boolean) {
        watch?.cancel()
        val key = path
        rows = null
        more = ""
        failure = ""
        watch = active?.launch {
            try {
                if (load && !session.loadPath("primary", key)) {
                    failure = "This page can’t be opened"
                    return@launch
                }
                coroutineScope {
                    launch {
                        delay(15000)
                        if (rows == null) failure = "Hacker News is taking longer than usual"
                    }
                    launch {
                        observe("list_paging", key, 1) { values ->
                            val link = values.firstOrNull()?.optJSONObject("value")?.optJSONObject("more")?.text("url")
                            more = nextPage(key, link)
                        }
                    }
                    val feed = if (key.substringBefore('?') == "/newcomments") "list_comments" else "list_stories"
                    observe(feed, key, 60) { rows = it; failure = "" }
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { failure = "Couldn’t open this feed" }
        }
    }

    private fun nextPage(key: String, url: String?): String {
        val page = runCatching { java.net.URI(url ?: return "") }.getOrNull() ?: return ""
        if (page.scheme != "https" || page.rawAuthority != "news.ycombinator.com" ||
            page.rawPath !in setOf(key.substringBefore('?'), "/news".takeIf { key == "/" })) return ""
        val query = page.rawQuery ?: return ""
        if (query.split('&').any { it.substringBefore('=') !in setOf("p", "next", "n", "day", "id", "site") }) return ""
        return page.rawPath + "?" + query
    }
}
