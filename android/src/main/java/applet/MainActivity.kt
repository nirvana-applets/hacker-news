package applet

import android.os.Bundle
import android.content.Intent
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.ScrollState
import android.widget.FrameLayout
import android.view.View
import androidx.activity.ComponentActivity
import androidx.activity.enableEdgeToEdge
import androidx.activity.SystemBarStyle
import androidx.activity.OnBackPressedCallback
import androidx.compose.runtime.*
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.AndroidUiDispatcher
import computer.nirvana.moksha.client.PageMove
import computer.nirvana.moksha.client.Pages
import computer.nirvana.moksha.client.SessionSignal
import computer.nirvana.moksha.runtime.WebsiteSheet
import computer.nirvana.moksha.contracts.Bounds
import computer.nirvana.moksha.contracts.Query
import computer.nirvana.moksha.runtime.DebugControls
import computer.nirvana.moksha.runtime.DebugLayer
import computer.nirvana.moksha.runtime.DebugRuns
import computer.nirvana.moksha.runtime.DebugStage
import computer.nirvana.moksha.client.ClientFailure
import computer.nirvana.moksha.sdk.*
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.collectLatest
import org.json.JSONObject

// Treat incoming links as public navigation only. Never pass through unknown paths or query parameters.
internal fun publicDestination(intent: Intent): String? {
    if (intent.action != Intent.ACTION_VIEW) return null
    val value = intent.dataString ?: return null
    if (value.length > 256) return null
    val origin = "https://news.ycombinator.com"
    if (!value.startsWith(origin)) return null
    val path = value.removePrefix(origin)
    return when {
        path.matches(Regex("/item[?]id=[1-9][0-9]{0,19}(#[1-9][0-9]{0,19})?")) -> path.substringBefore('#')
        path.matches(Regex("/user[?]id=[A-Za-z0-9_-]{1,64}")) -> path
        else -> null
    }
}

open class MainActivity : ComponentActivity() {
    protected open val configurationHash: String get() = Bindings.CONFIG
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var session: Session? = null
    private val drafts by lazy { androidx.lifecycle.ViewModelProvider(this)[DraftStore::class.java] }
    internal val reader by lazy { Reader(drafts, packageName) }
    private var started = false
    private var foreground: Job? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val restored = savedInstanceState?.getBundle("reader")
        if (restored != null) reader.restore(restored)
        else publicDestination(intent)?.let { reader.startAt(it) }
        val settings = Appearance(getSharedPreferences("appearance", MODE_PRIVATE))
        val nightMode = resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK
        val palette = settings.palette(nightMode == android.content.res.Configuration.UI_MODE_NIGHT_YES)
        val background = palette.paper.toArgb()
        val bars = if (palette.dark) SystemBarStyle.dark(0) else SystemBarStyle.light(0, 0)
        enableEdgeToEdge(bars, bars)
        window.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(background))
        DebugControls.install(this)
        val root = Pages(this, 0x1f000000).apply { setBackgroundColor(background) }
        setContentView(root)
        val primary = FrameLayout(this)
        val search = FrameLayout(this).apply { visibility = View.INVISIBLE }
        root.addView(primary)
        root.addView(search)
        fun screen(searching: Boolean) = ComposeView(this).apply {
            setContent { if (searching == (reader.searching && !reader.lent)) ThemedNews(reader, settings) }
        }
        val view = screen(false)
        // Show the screen's shape while the session opens. Nothing in it reacts until then.
        startingUp = restored == null
        if (restored == null) {
            view.setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnViewTreeLifecycleDestroyed)
            view.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            primary.descendantFocusability = FrameLayout.FOCUS_BLOCK_DESCENDANTS
            primary.addView(view)
            primary.addView(View(this).apply { isClickable = true })
        }
        var results: View? = null
        reader.turn = { move -> root.turn(move, results?.takeIf { reader.searching && !reader.lent } ?: view) }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            private var closing = false
            override fun handleOnBackPressed() {
                if (closing || reader.back()) return
                closing = true
                scope.launch {
                    val progress = launch {
                        delay(250)
                        android.widget.Toast.makeText(this@MainActivity, "Saving draft…", android.widget.Toast.LENGTH_SHORT).show()
                    }
                    val saved = try { drafts.flush() } finally { progress.cancel() }
                    if (saved) finish()
                    else if (!isDestroyed && !isFinishing) {
                        android.app.AlertDialog.Builder(this@MainActivity)
                            .setMessage("A draft has unsaved changes. Leaving now will lose them.")
                            .setNegativeButton("Stay", null)
                            .setOnDismissListener { closing = false }
                            .setPositiveButton("Leave anyway") { _, _ -> finish() }
                            .show()
                    }
                }
            }
        })
        scope.launch {
            try {
                val opened = Session.open(this@MainActivity, configurationHash, Bindings.MODULE)
                session = opened
                drafts.bind(opened, scope)
                primary.removeAllViews()
                primary.descendantFocusability = FrameLayout.FOCUS_BEFORE_DESCENDANTS
                view.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
                opened.mount("primary", primary, view, background) {
                    if (!reader.searching) reader.failure = "Couldn’t read the website"
                }
                reader.raise = { searching ->
                    // Keep the covered primary browser eligible for account checks.
                    // The opaque search layer is above it and owns accessibility focus.
                    primary.importantForAccessibility = if (searching) View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
                        else View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
                    search.visibility = if (searching) View.VISIBLE else View.INVISIBLE
                }
                reader.surface = { searching ->
                    if (searching && search.childCount == 0) {
                        opened.mount("search", search, screen(true).also { results = it }, background) {
                            if (reader.searching) reader.failure = "Couldn’t read search results"
                        }
                    }
                    reader.raise(searching)
                }
                resumeReader()
                opened.failure.collect { error ->
                    if (error != null && !isDestroyed) {
                        reader.turn = {}
                        reader.detach()
                        foreground?.cancel()
                        root.post {
                            if (!isDestroyed && session === opened) {
                                root.removeAllViews()
                                view.disposeComposition()
                                root.addView(ComposeView(this@MainActivity).apply {
                                    setContent {
                                        Recovery(error.code.name) { recreate() }
                                    }
                                })
                            }
                        }
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                if (!isDestroyed) {
                    root.removeAllViews()
                    view.disposeComposition()
                    root.addView(ComposeView(this@MainActivity).apply {
                        setContent { Recovery("Startup failed") { recreate() } }
                    })
                }
            }
        }
    }

    private var incoming: Job? = null

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val destination = publicDestination(intent) ?: return
        incoming?.cancel()
        incoming = scope.launch {
            val source = reader.path
            if (reader.canFollowLink() && drafts.flush() && reader.path == source && reader.canFollowLink()) {
                if (source != destination) reader.followLink(destination)
            } else if (!isFinishing && !isDestroyed) {
                android.widget.Toast.makeText(this@MainActivity, "Finish the current edit or action before opening this link.",
                    android.widget.Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun resumeReader() {
        val client = session ?: return
        // A failed session shows Recovery. Attaching it again would let Back wait on a closed website.
        if (!started || foreground != null || client.failure.value != null) return
        foreground = scope.launch {
            reader.attach(client, this)
            awaitCancellation()
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putBundle("reader", reader.snapshot())
        super.onSaveInstanceState(outState)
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
        drafts.unbind()
        scope.cancel()
        reader.close()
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

class Reader(private val drafts: DraftStore = DraftStore(), private val debugOwner: String? = null) {
    private fun recordFailure(error: Exception) {
        val code = (error as? ClientFailure)?.code ?: return
        DebugRuns.current(debugOwner ?: return)?.event(DebugLayer.UI, DebugStage.ERROR, code = code)
    }

    fun draft(address: String): Draft = drafts.editor(address)

    private lateinit var session: Session
    private var active: CoroutineScope? = null
    private var watch: Job? = null
    /** Animates the change from the page on screen to the next one. Call it before the state changes. */
    var turn: (PageMove) -> Unit = {}
    private fun move(move: PageMove) { if (website == null) turn(move) }
    /** The colours and reading size now on screen, for the header that stays above a website. */
    internal var look: Palette? = null

    // What a page showed when the person left it, so Back has it at once. It lives in memory only, for this
    // account, without vote, reply or moderation controls. The live page replaces it.
    private class Kept(val path: String, val owner: String, val saved: Long, val rows: List<JSONObject>, val detail: JSONObject?,
                       val results: JSONObject?, val more: String, val parts: Int, val collapsed: Map<String, Boolean>)
    private class Destination(val path: String, val readerOffset: Int, var kept: Kept? = null)
    private var returning: Kept? = null
    /** The kept page on screen, until live rows replace it. */
    private var displayed: Kept? = null

    /** Runs for every field of a long discussion while the person waits for the next page. */
    private fun control(key: String) = key == "voted" || key == "publicView" ||
        key.length > 3 && key.startsWith("can") && key[3] in 'A'..'Z'

    private fun plain(value: Any?): Any? = when (value) {
        is JSONObject -> JSONObject().apply {
            for (key in value.keys()) if (!control(key)) put(key, plain(value.get(key)))
        }
        is org.json.JSONArray -> org.json.JSONArray().apply { for (i in 0 until value.length()) put(plain(value.get(i))) }
        else -> value
    }

    private fun keep(): Kept? {
        val source = rows?.takeIf { it.isNotEmpty() || detail != null } ?: return null
        if (route in listOf("/hidden", "/upvoted", "/submit") || path.startsWith("@") && !searching) return null
        // Repeated visits to a page that never became live must not make it look newer.
        val saved = android.os.SystemClock.elapsedRealtime() - (previewAge ?: 0)
        return Kept(path, known, saved, source.map { plain(it) as JSONObject }, detail?.let { plain(it) as JSONObject },
            results, more, parts, collapsed.toMap())
    }

    private fun restoreKept(): Boolean {
        val kept = returning ?: return false
        returning = null
        val age = android.os.SystemClock.elapsedRealtime() - kept.saved
        if (kept.path != path || age !in 0L..900_000L || known != kept.owner) return false
        currentRows = kept.rows
        detail = kept.detail
        more = kept.more
        parts = kept.parts
        collapsed.putAll(kept.collapsed)
        if (searching) results = kept.results
        previewAge = age
        displayed = kept
        return true
    }

    private fun forgetKept() {
        returning = null
        for (index in history.indices) history[index].kept = null
        pages.forEach { it.kept = null }
    }

    /** The last account this process saw. An unverified moment between two pages does not change it. */
    private var known = ""
        set(value) {
            if (field == value) return
            field = value
            forgetKept()
            // The page on screen was kept for someone else. The read in progress brings the live one.
            val old = displayed ?: return
            if (detail === old.detail) detail = null
            if (searching && results === old.results) results = null
            more = ""
            rows = null
            restorePublicFeed()
        }
    private val history = mutableStateListOf<Destination>()
    var path by mutableStateOf("/")
        private set
    var surface: suspend (Boolean) -> Unit = {}
    /** Puts search, or the main layer, in front at once. */
    var raise: (Boolean) -> Unit = {}
    val searching get() = path == "@search"
    var search by mutableStateOf(Search())
    var results by mutableStateOf<JSONObject?>(null)
    var account by mutableStateOf("")
        private set
    var signedOut by mutableStateOf(false)
        private set
    val actions = Actions(this)
    fun foreground() = active
    private var guard: java.io.Closeable? = null
    private var epoch = ""
    private var generation by mutableLongStateOf(0L)
    private fun revoke() {
        generation++
        account = ""
        actions.invalidate()
        form = null
        if (route in listOf("/hidden", "/upvoted")) {
            rows = null
            more = ""
            storyMenu = null
        }
    }
    val library = Library()
    var storyMenu by mutableStateOf<JSONObject?>(null)
    var editing by mutableStateOf<JSONObject?>(null)
    /** The story saved a moment ago, while its note and folder are still on offer. */
    var kept by mutableStateOf<JSONObject?>(null)
    /** Saves at once. A story that is already saved opens its bookmark instead. */
    fun keep(story: JSONObject) {
        if (story.text("id") in library.ids) return save(story)
        storyMenu = null
        active?.launch {
            try {
                library.load()
                if (story.text("id") !in library.ids) library.save(story, null, "", emptySet())
                kept = story
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                notice = "Couldn’t save this story. Try again."
            }
        }
    }
    fun save(story: JSONObject) {
        storyMenu = null
        kept = null
        editing = story
        open("@save")
    }
    var home = "/"
    private class Visit(val page: Int, val position: LazyListState, var kept: Kept? = null)
    private val pages = mutableListOf<Visit>()
    private var searchPosition by mutableStateOf(LazyListState())

    var previousResults by mutableStateOf<List<JSONObject>>(emptyList())
        private set

    fun searchFor(next: Search, push: Boolean = false) {
        if (!searching || next == search) return
        if (push) {
            if (pages.size == 24) pages.removeAt(0)
            pages.add(Visit(search.page, searchPosition, keep()))
            move(PageMove.FORWARD)
        } else {
            pages.clear()
        }
        storyMenu = null
        previousResults = rows?.take(60)?.map { plain(it) as JSONObject } ?: previousResults
        results = null
        searchPosition = LazyListState()
        search = next
        read(true)
    }

    val personalScroll = ScrollState(0)
    var focusSearch by mutableIntStateOf(0)
        private set

    fun tab(destination: String) {
        if (destination == path && !pushed) {
            when (destination) {
                "@search" -> focusSearch++
                // The session scope has no frame clock, which an animation needs.
                "@me" -> active?.launch(AndroidUiDispatcher.Main) { personalScroll.animateScrollTo(0) }
                else -> active?.launch(AndroidUiDispatcher.Main) { scroll.animateScrollToItem(0) }
            }
            return
        }
        go(destination, false, PageMove.SWAP) {
            history.clear()
            pages.clear()
        }
    }

    val route get() = path.substringBefore('?')
    var detail by mutableStateOf<JSONObject?>(null)
    private val profiles = linkedMapOf<String, JSONObject>()
    var profile by mutableStateOf<JSONObject?>(null)
    var reading by mutableStateOf(false)
        private set
    var articleScroll by mutableStateOf(ScrollState(0))
        private set
    private val readerOffset get() = if (reading && route == "/item") articleScroll.value else -1
    fun openArticle() {
        move(PageMove.FORWARD)
        resumeArticle(0)
    }
    fun closeArticle() {
        if (reading) move(PageMove.BACK)
        resumeArticle(-1)
    }

    private fun resumeArticle(offset: Int) {
        reading = offset >= 0 && route == "/item"
        articleScroll = ScrollState(offset.coerceAtLeast(0))
    }
    var parts by mutableIntStateOf(1)
    var partsLoaded by mutableIntStateOf(0)
    val collapsed = mutableStateMapOf<String, Boolean>()
    private val positions = linkedMapOf<String, LazyListState>()
    val scroll get() = if (searching) searchPosition else positions.getOrPut(path) {
        if (positions.size >= 24) positions.remove(positions.keys.first())
        LazyListState()
    }
    var options by mutableStateOf(false)
    var previewAge by mutableStateOf<Long?>(null)
        private set
    var openingStory by mutableStateOf<JSONObject?>(null)
        private set
    // Only the seven public story feeds can enter this short-lived preview.
    // Never retain a personalized order, action flags, forms or private routes.
    private data class Preview(val saved: Long, val stories: List<JSONObject>)
    private val recent = mutableMapOf<String, Preview>()

    private fun rememberPublicFeed() {
        val source = rows ?: return
        if (previewAge != null || chosen?.path != path || route == "/newcomments") return
        if (source.isEmpty() || source.any { !it.optBoolean("publicView") }) {
            recent.remove(path)
            return
        }
        val fields = listOf("id", "title", "domain", "articleUrl", "rank", "submitter", "age", "score", "comments")
        recent[path] = Preview(android.os.SystemClock.elapsedRealtime(), source.take(60).map { row ->
            JSONObject().apply { for (field in fields) put(field, row.text(field)) }
        })
    }

    private fun restorePublicFeed() {
        val saved = recent[path] ?: return
        val age = android.os.SystemClock.elapsedRealtime() - saved.saved
        if (age !in 0L..300_000L || account.isNotEmpty()) {
            recent.remove(path)
            return
        }
        currentRows = saved.stories
        previewAge = age
    }

    private var cachedRows = false
    private var currentRows by mutableStateOf<List<JSONObject>?>(null)
    var rows: List<JSONObject>?
        get() = currentRows
        set(value) {
            currentRows = value
            displayed = null
            previewAge = null
            cachedRows = false
            refreshing = false
        }
    var more by mutableStateOf("")
    private var noticeText by mutableStateOf("")
    var notice: String
        get() = noticeText
        set(value) {
            noticeText = value
            offerReload = false
        }
    var offerReload by mutableStateOf(false)
        private set
    private var refreshRead = false
    var accountUnavailable by mutableStateOf(false)
        private set
    private var problem by mutableStateOf("")
    var failure: String
        get() = problem
        set(value) {
            problem = if (refreshRead && value.isNotEmpty()) "Couldn’t refresh. $value" else value
            if (value.isNotEmpty()) refreshing = false
        }
    val chosen get() = feeds.firstOrNull { it.path == path.substringBefore('?') }
    val pushed get() = history.isNotEmpty()

    // Android may persist this bundle. Never include account names from private
    // lists, proof, form contents, drafts, page snapshots or pending operations.
    private var reloadAfterRestore = false
    private fun restorable(key: String) = when (key.substringBefore('?')) {
        "/hidden", "/upvoted" -> "@me"
        "/submit" -> "@post"
        "@save" -> "@saved"
        else -> key
    }

    fun snapshot() = Bundle().apply {
        putString("path", restorable(path))
        putString("home", home)
        putStringArrayList("history", ArrayList(history.map { restorable(it.path) }))
        putIntArray("articles", history.map { it.readerOffset }.toIntArray())
        putInt("readerOffset", readerOffset)
        // All visits share one query. Persist only page and anchor per visit.
        val visits = pages + Visit(search.page, searchPosition)
        putIntArray("visits", visits.flatMap {
            listOf(it.page, it.position.firstVisibleItemIndex, it.position.firstVisibleItemScrollOffset)
        }.toIntArray())
        putBundle("search", search.snapshot())
        putInt("parts", parts)
        for ((key, position) in positions) if (key == restorable(key)) {
            putIntArray("scroll:$key", intArrayOf(position.firstVisibleItemIndex, position.firstVisibleItemScrollOffset))
        }
    }

    internal fun canFollowLink() = !inWebsite && !actions.busy && actions.decision == null &&
        actions.review == null && actions.prepared.isEmpty() && actions.failedReply.isEmpty() &&
        path != "/submit" && !path.startsWith("@reply:")

    internal fun followLink(destination: String) {
        storyMenu = null
        if (active == null) reloadAfterRestore = true
        open(destination)
    }

    internal fun startAt(destination: String) {
        check(active == null && history.isEmpty())
        path = destination
        reloadAfterRestore = true
    }

    fun restore(state: Bundle) {
        path = state.getString("path", "/")
        home = state.getString("home", "/")
        history.clear()
        val offsets = state.getIntArray("articles")
        state.getStringArrayList("history").orEmpty().forEachIndexed { index, route ->
            history.add(Destination(route, offsets?.getOrNull(index) ?: -1))
        }
        resumeArticle(state.getInt("readerOffset", -1))
        pages.clear()
        state.getIntArray("visits")?.asList()?.chunked(3)?.forEach { (page, index, offset) ->
            pages.add(Visit(page, LazyListState(index, offset)))
        }
        if (pages.isNotEmpty()) searchPosition = pages.removeAt(pages.lastIndex).position
        search = state.getBundle("search")?.let { Search.restore(it) } ?: Search()
        parts = state.getInt("parts", 1)
        for (key in state.keySet().filter { it.startsWith("scroll:") }) {
            val anchor = state.getIntArray(key) ?: continue
            positions[key.removePrefix("scroll:")] = LazyListState(anchor[0], anchor[1])
        }
        reloadAfterRestore = path != "/"
    }

    fun attach(client: Session, scope: CoroutineScope) {
        session = client
        library.session = client
        actions.client = client
        // Keep listening while stopped. A renderer failure may cover the website
        // after the foreground subscriptions have already been cancelled.
        active = scope
        if (guard == null) guard = client.onSignal { signal ->
            if (signal is SessionSignal.Website) {
                if (signal.visible) website = signal.context
                else if (website == signal.context) website = null
            }
            if (signal is SessionSignal.Website && signal.context == "primary") {
                inWebsite = signal.visible
                if (signal.visible) {
                    if (searching) active?.launch(start = CoroutineStart.UNDISPATCHED) { lend(true) }
                    // The account can change on the website.
                    forgetKept()
                    accountWatch?.cancel()
                    revoke()
                } else {
                    active?.let { foreground ->
                        if (searching) foreground.launch { lend(false) }
                        observeAccount(foreground)
                        val elsewhere = strayed
                        strayed = false
                        if (path == "/submit" || route in listOf("/hidden", "/upvoted")) read(false)
                        // The website left the page this screen shows. Load it again behind the rows on screen.
                        else if (elsewhere && !path.startsWith("@")) refresh()
                    }
                }
            }
            if (signal is SessionSignal.Account && signal.context == "primary") {
                if (!signal.verified || account.isNotEmpty() && epoch.isNotEmpty() && signal.epoch != epoch) revoke()
                epoch = signal.epoch
            }
        }
        if (!inWebsite) observeAccount(scope)
        read(reloadAfterRestore)
        reloadAfterRestore = false
        scope.launch {
            snapshotFlow { rows != null }.first { it }
            startingUp = false
            try {
                library.load()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // Saved and the editor offer explicit retries. Keep the feed readable.
            }
        }
    }

    private var accountWatch: Job? = null
    private var pendingAccountRecovery = false
    private var verifyingAccount = false
    private var inWebsite = false
    /**
     * The main website's layer draws search from the moment a page there starts to open, so that its
     * progress, its failure and its cancel control are in view. The next search takes it back.
     */
    var lent by mutableStateOf(false)
        private set

    private suspend fun lend(on: Boolean) {
        if (lent != on) {
            lent = on
            Snapshot.sendApplyNotifications()
            // Both layers draw their new content in this frame, so search never blinks.
            withContext(AndroidUiDispatcher.Main) { withFrameNanos { raise(searching && !lent) } }
        }
        surface(searching && !lent)
    }
    private var strayed = false
    /** Only the page asked for last may open, whichever browser it is in. */
    private var leaving: Job? = null
    private var asked: String? = null

    /** A page still opening in the other browser, or retried there, must not come up over this one. */
    private suspend fun ask(context: String) {
        asked?.takeIf { it != context }?.let { session.showWebsite(it, false) }
        asked = context
    }
    /** The context whose website covers the applet's screens. */
    private var website: String? = null
    var form by mutableStateOf<JSONObject?>(null)
        private set

    private fun observeAccount(scope: CoroutineScope) {
        accountWatch?.cancel()
        accountUnavailable = false
        accountWatch = scope.launch {
            val query = Query("primary", "session", emptyMap(), "memory", emptyList(), "memory")
            try {
                session.observe(query, Bounds(0, 1)) { JSONObject(it) }.use { subscription ->
                    subscription.states.collect { state ->
                        signedOut = false
                        // A failed watch will never produce another account. Close it
                        // so the next explicit refresh can acquire a new subscription.
                        if (state is FeedState.Failed) throw state.failure
                        if (state is FeedState.Rows) {
                            val value = state.items.singleOrNull()?.value?.opt("value")
                            signedOut = value == false
                            if (signedOut) pendingAccountRecovery = false
                            val name = (value as? JSONObject)?.text("name").orEmpty()
                            if (account.isNotEmpty() && account != name) revoke()
                            if (!validUser(name)) {
                                revoke()
                                if (signedOut) {
                                    known = ""
                                    actions.signedOutObserved()
                                }
                                return@collect
                            }
                            // Switching users revokes the previous proof during verification.
                            // Discard that answer and challenge again only for the same publication.
                            repeat(2) {
                                val stamp = generation
                                verifyingAccount = true
                                val verified = try {
                                    session.verifyAccount("primary")
                                } finally {
                                    verifyingAccount = false
                                }
                                currentCoroutineContext().ensureActive()
                                if (subscription.states.value !== state) return@collect
                                if (stamp == generation) {
                                    pendingAccountRecovery = !verified
                                    if (!verified) revoke()
                                    else if (account != name) {
                                        // A public preview stays readable until the live page replaces it.
                                        recent.clear()
                                        known = name
                                        account = name
                                        actions.recover()
                                    }
                                    return@collect
                                }
                            }
                            revoke()
                        } else revoke()
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (error: Exception) {
                currentCoroutineContext().ensureActive()
                recordFailure(error)
                revoke()
                accountUnavailable = true
            }
        }
    }

    fun retryAccount() {
        val scope = active ?: return
        if (!inWebsite && accountUnavailable) observeAccount(scope)
    }

    fun close() {
        guard?.close()
        guard = null
        detach()
    }

    fun detach() {
        rememberPublicFeed()
        returning = keep()
        accountWatch?.cancel()
        accountWatch = null
        asked = null
        active = null
        previousResults = emptyList()
        revoke()
        signedOut = false
        rows = null
        more = ""
    }

    fun back(): Boolean {
        val showing = website
        val scope = active
        if (showing != null && scope != null) scope.launch {
            // Same as Return to applet. The applet's own history stays behind the website.
            try { session.showWebsite(showing, false) }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) { recordFailure(error) }
        }
        else if (actions.decision != null) actions.decision = null
        else if (storyMenu != null) storyMenu = null
        else if (options) options = false
        else if (reading) closeArticle()
        else if (searching && pages.isNotEmpty()) {
            val previous = pages.removeAt(pages.lastIndex)
            move(PageMove.BACK)
            returning = previous.kept
            searchPosition = previous.position
            search = search.copy(page = previous.page)
            read(true)
        } else if (pushed) {
            val previous = history.removeAt(history.lastIndex)
            go(previous.path, false, PageMove.BACK) { returning = previous.kept }
            resumeArticle(previous.readerOffset)
        } else if (path != home) tab(home)
        else return false
        return true
    }

    fun open(next: String, push: Boolean = true) =
        go(next, push, if (push) PageMove.FORWARD else if (next != path) PageMove.SWAP else null)

    private fun go(next: String, push: Boolean, change: PageMove?, prepare: () -> Unit = {}) {
        if (change != null) move(change)
        leaving?.cancel()
        if (next != path) {
            previousResults = emptyList()
            rememberPublicFeed()
        }
        returning = null
        if (push) {
            if (history.size == 48) history.removeAt(0)
            history.add(Destination(path, readerOffset, keep()))
            // Older pages load again. Only the nearest ones are worth the memory.
            history.getOrNull(history.size - 9)?.kept = null
        }
        prepare()
        resumeArticle(-1)
        if (next != path) {
            form = null
            collapsed.clear()
            parts = 1
        }
        profile?.let { profiles[it.text("name")] = it }
        if (profiles.size > 48) profiles.remove(profiles.keys.first())
        profile = if (next.substringBefore('?') in listOf("/submitted", "/threads", "/favorites"))
            profiles[next.substringAfter("id=", "").substringBefore('&')] else null
        if (!push && history.isEmpty() && feeds.any { it.path == next }) home = next
        val leftInfo = route in listOf("/newsfaq.html", "/newsguidelines.html", "/formatdoc")
        path = next
        options = false
        read(true, leftInfo = leftInfo)
    }

    fun fullComment(id: String) {
        if (!id.matches(Regex("[1-9][0-9]{0,19}"))) return
        revealOnSite("showComment", JSONObject().put("id", id), "/item?id=$id")
    }

    fun showCommentForm() {
        if (path.startsWith("@reply:")) revealOnSite("showCommentForm", JSONObject(), null)
    }

    fun showRest(after: String) {
        revealOnSite("showRest", JSONObject().put("after", after.ifEmpty { null }), null)
    }

    private fun revealOnSite(command: String, args: JSONObject, fallback: String?) {
        val stamp = generation
        val source = path
        if (account.isEmpty() || searching || actions.busy || actions.review != null) {
            site(fallback)
            return
        }
        leaving?.cancel()
        val request = Job().also { leaving = it }
        active?.launch {
            val scrolled = try {
                if (!session.verifyAccount("primary") || stamp != generation || source != path) return@launch
                val operation = computer.nirvana.moksha.runtime.Submission("primary", command, "scroll",
                    java.util.UUID.randomUUID().toString(), java.util.UUID.randomUUID().toString(), "0")
                val result = session.perform(operation, args, Json).await()
                if (result.status == "confirmed") session.markReviewed(operation)
                result.status == "confirmed"
            } catch (cancel: CancellationException) {
                throw cancel
            } catch (_: Exception) { false }
            if (request.isActive && stamp == generation && path == source) site(if (scrolled) null else fallback)
        }
    }

    /** Opens another website over the applet. It shares nothing with the Hacker News session. */
    fun visit(url: String, title: String = "", detail: String = "") {
        val source = path
        leaving?.cancel()
        leaving = active?.launch {
            // The browser itself explains a page that cannot be reached.
            try {
                if (searching) lend(false)
                val context = if (searching) "search" else "primary"
                ask(context)
                session.openLink(context, url, sheet(title, detail))
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) {
                recordFailure(error)
                if (path == source) notice = "Couldn’t open this link"
            }
        }
    }

    /** The site goes to the page in `goto` once the person has signed in, and then the applet comes back. */
    private fun signIn(target: String): WebsiteSheet? {
        if (!target.startsWith("/login?goto=")) return null
        return WebsiteSheet("Sign in", "Hacker News", look?.card?.toArgb(), look?.accent?.toArgb(),
            "/" + android.net.Uri.decode(target.substringAfter('=')))
    }

    private fun sheet(title: String, detail: String): WebsiteSheet {
        val story = detail.isEmpty() && title.isEmpty()
        val head = this.detail?.optJSONObject("head")?.optJSONObject("story").takeIf { story && route == "/item" }
        return WebsiteSheet(title.ifEmpty { head?.text("title") ?: screenTitle() },
            if (head != null) facts(head) else detail.ifEmpty { "Hacker News" },
            look?.card?.let { it.toArgb() }, look?.accent?.let { it.toArgb() })
    }

    fun site(target: String? = null) {
        val source = path
        leaving?.cancel()
        leaving = active?.launch {
            var loaded = false
            fun unavailable() {
                if (path != source) return
                notice = "Website unavailable"
                offerReload = loaded
            }
            try {
                val context = if (searching && target == null) "search" else "primary"
                ask(context)
                if (target != null && !session.loadPath("primary", target)) {
                    unavailable()
                    return@launch
                }
                loaded = target != null
                if (searching) lend(context == "primary")
                // False means the person cancelled it, or the browser already explains the failure.
                // A retry there can still bring the page up later, so the screen counts as left already.
                strayed = target != null
                session.showWebsite(context, target?.let(::signIn) ?: sheet("", ""))
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) { recordFailure(error); unavailable() }
        }
    }

    private suspend fun observe(name: String, key: String, limit: Int, update: (List<JSONObject>) -> Unit) {
        val context = if (name.startsWith("search_")) "search" else "primary"
        val policy = if (name == "front_stories") "public" else "memory"
        val query = Query(context, name, mapOf("feedKey" to key), policy, emptyList(), policy)
        session.observe(query, Bounds(0, limit)) { JSONObject(it) }.use { sub ->
            sub.states.collect { state ->
                when (state) {
                    is FeedState.Rows -> {
                        currentCoroutineContext().ensureActive()
                        val current = when {
                            context == "search" -> searching && key == search.key
                            name == "item_head" && path.startsWith("@reply:") ->
                                key == "/item?id=" + path.substringAfter(':')
                            else -> key.substringBefore('#') == path
                        }
                        if (current) {
                            if (state.cached && (rows != null || account.isNotEmpty())) return@collect
                            update(state.items.map { it.value })
                            if (state.cached) {
                                previewAge = state.ageMs
                                cachedRows = true
                            }
                        }
                    }
                    is FeedState.Failed -> {
                        if (name == "front_stories" && previewAge != null && cachedRows) {
                            rows = null
                            restorePublicFeed()
                        }
                        if (name == "item_head" && path.startsWith("@reply:")) detail = null
                        else failure = "Couldn’t read this page"
                    }
                    else -> Unit
                }
            }
        }
    }

    var refreshing by mutableStateOf(false)
        private set

    fun refresh() {
        retryAccount()
        if (refreshing) return
        options = false
        read(true, retain = route !in listOf("/hidden", "/upvoted") && rows != null)
    }

    private fun read(load: Boolean, retain: Boolean = false, leftInfo: Boolean = false) {
        watch?.cancel()
        val key = path
        openingStory = null
        notice = ""
        refreshRead = retain
        refreshing = retain
        if (!retain) {
            // Keep the Reader offset, but reload account-dependent vote controls.
            detail = null
            rows = null
            more = ""
            if (!restoreKept()) restorePublicFeed()
        }
        failure = ""
        watch = active?.launch {
            try {
                if (inWebsite) surface(searching && !lent) else lend(false)
                if (key.startsWith("@reply:") || key == "/submit") {
                    val target = if (key == "/submit") key else "/item?id=" + key.substringAfter(':')
                    if (load) {
                        revoke()
                        if (!session.loadPath("primary", target)) failure = "Couldn’t reach the form"
                    }
                    if (key.startsWith("@reply:") && failure.isEmpty()) {
                        observe("item_head", target, 1) { records ->
                            detail = records.firstOrNull()?.optJSONObject("value")
                        }
                    } else if (key == "/submit" && failure.isEmpty()) {
                        observe("submit_form", key, 1) { records ->
                            form = records.firstOrNull()?.optJSONObject("value")
                        }
                    }
                    return@launch
                }
                if (key.startsWith("@") && !searching) {
                    // Only replace documents known to lack a top bar. On resume the
                    // mounted page can contain an unsaved form or a rejection.
                    if (load && leftInfo && key in listOf("@me", "@post")) {
                        if (inWebsite || path != key) return@launch
                        // FAQ, guidelines and formatting help have no account bar.
                        // Do not let a late signal from the previous page skip the live read.
                        revoke()
                        signedOut = false
                        pendingAccountRecovery = true
                        if (!session.loadPath("primary", "/")) {
                            failure = "Couldn’t check the current account"
                            return@launch
                        }
                    }
                    if (load && (pendingAccountRecovery || accountUnavailable) &&
                        key in listOf("@me", "@post") && account.isEmpty() && !signedOut) {
                        // Restart the fallback on re-entry if navigating away cancelled it.
                        // A quiet page may never send a second update after a failed proof.
                        // Replace only the account subscription, never reload a form or retry a write.
                        delay(2500)
                        if (path == key && !inWebsite && !verifyingAccount && account.isEmpty() && !signedOut) {
                            pendingAccountRecovery = false
                            active?.let { observeAccount(it) }
                        }
                    }
                    return@launch
                }
                if (searching) {
                    val request = search
                    if (previewAge == null) results = null
                    if (!session.loadPath("search", request.path)) {
                        failure = "Couldn’t open search"
                        return@launch
                    }
                    // Restore against the final list shape, including the total and page controls.
                    var pendingHits: List<JSONObject>? = null
                    var metaReady = false
                    fun publishResults() {
                        val values = pendingHits ?: return
                        if (!metaReady) return
                        previousResults = emptyList()
                        rows = values
                        failure = ""
                    }
                    coroutineScope {
                        launch {
                            delay(15000)
                            if (rows == null || refreshing || previewAge != null) failure = "Search is taking longer than usual"
                        }
                        launch {
                            observe("search_meta", request.key, 1) {
                                results = it.firstOrNull()?.optJSONObject("value")
                                metaReady = true
                                publishResults()
                            }
                        }
                        observe("search_hits", request.key, 60) { hits ->
                            pendingHits = hits.mapNotNull { it.optJSONObject("story") ?: it.optJSONObject("comment") }
                            publishResults()
                        }
                    }
                    return@launch
                }
                val restricted = route in listOf("/hidden", "/upvoted")
                if (restricted && load) revoke()
                if (load && !session.loadPath("primary", key)) {
                    failure = "This page can’t be opened"
                    return@launch
                }
                coroutineScope {
                    launch {
                        delay(15000)
                        if (rows == null || refreshing || previewAge != null) failure = "Hacker News is taking longer than usual"
                    }
                    when (route) {
                        "/item" -> {
                            discussion(key)
                            return@coroutineScope
                        }
                        "/user" -> {
                            observe("user_profile", key, 1) { values ->
                                val user = values.firstOrNull()?.optJSONObject("value")
                                val name = user?.text("name")
                                if (name != null && name == key.substringAfter("id=") && validUser(name)) {
                                    profile = user
                                    go("/submitted?id=" + name, false, null)
                                } else rows = emptyList()
                            }
                            return@coroutineScope
                        }
                        "/newsguidelines.html", "/newsfaq.html", "/formatdoc", "/lists", "/leaders" -> {
                            observe("info_page", key, 1) {
                                detail = it.firstOrNull()?.optJSONObject("value")
                                rows = emptyList()
                            }
                            return@coroutineScope
                        }
                    }
                    if (restricted) {
                        val owner = android.net.Uri.parse(key).getQueryParameter("id")
                        if (owner == null || !validUser(owner)) {
                            failure = "Invalid account"
                            return@coroutineScope
                        }
                        snapshotFlow { account to generation }.collectLatest { (name, stamp) ->
                            rows = null
                            more = ""
                            if (name == owner) coroutineScope {
                                fun current() = account == owner && generation == stamp && key == path && !inWebsite
                                launch {
                                    observe("list_paging", key, 1) { values ->
                                        val link = values.firstOrNull()?.optJSONObject("value")?.optJSONObject("more")?.text("url")
                                        if (current()) more = nextPage(key, link)
                                    }
                                }
                                observe("list_stories", key, 60) {
                                    if (current()) {
                                        rows = it
                                        failure = ""
                                    }
                                }
                            } else if (name.isNotBlank()) failure = "This list belongs to another account."
                        }
                        return@coroutineScope
                    }
                    launch {
                        observe("list_paging", key, 1) { values ->
                            val link = values.firstOrNull()?.optJSONObject("value")?.optJSONObject("more")?.text("url")
                            more = nextPage(key, link)
                        }
                    }
                    val feed = when {
                        route in listOf("/newcomments", "/threads") -> "list_comments"
                        feeds.any { it.path == key } -> "front_stories"
                        else -> "list_stories"
                    }
                    observe(feed, key, 60) { rows = it; failure = "" }
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) { recordFailure(error); failure = "Couldn’t open this feed" }
        }
    }

    fun user(name: String) {
        if (validUser(name)) open("/user?id=" + name)
    }

    private fun validUser(name: String) = name.matches(Regex("[A-Za-z0-9_-]{1,64}"))

    fun nextRoot() {
        val comments = visibleThread(rows ?: return, collapsed)
        val roots = comments.indices.filter { comments[it].optInt("depth") == 0 }
        if (roots.isEmpty()) return
        val offset = (if (detail == null) 0 else 1) + (if (failure.isEmpty()) 0 else 1)
        val current = scroll.firstVisibleItemIndex - offset
        val next = if (scroll.canScrollForward) roots.firstOrNull { it > current } else null
        scroll.requestScrollToItem((next ?: roots.first()) + offset)
    }

    fun revealComment(id: String): Boolean {
        if (route != "/item" || id.isBlank()) return false
        val comments = rows ?: return false
        val target = comments.indexOfFirst { it.text("id") == id }
        if (target == -1) return false
        closeArticle()
        var depth = comments[target].optInt("depth")
        collapsed.remove(id)
        for (index in target - 1 downTo 0) {
            if (depth == 0) break
            val row = comments[index]
            if (row.optInt("depth") < depth) {
                depth = row.optInt("depth")
                collapsed.remove(row.text("id"))
            }
        }
        val index = visibleThread(comments, collapsed).indexOfFirst { it.text("id") == id }
        if (index < 0) return false
        val offset = (if (detail == null) 0 else 1) + (if (failure.isEmpty()) 0 else 1)
        scroll.requestScrollToItem(index + offset)
        return true
    }

    fun item(id: String) {
        if (!id.matches(Regex("[1-9][0-9]{0,19}"))) return
        val story = rows?.firstOrNull { it.text("id") == id && it.text("title").isNotBlank() }
        open("/item?id=" + id)
        if (detail == null && story != null) openingStory = JSONObject().apply {
            for (name in listOf("title", "domain", "score", "submitter", "age")) put(name, story.text(name))
        }
    }

    private suspend fun discussion(key: String) = coroutineScope {
        partsLoaded = 0
        val restoredParts = parts.coerceIn(1, 12)
        val loaded = mutableMapOf<Int, List<JSONObject>>()
        var requested = 0
        fun publishLoaded() {
            // Comments can arrive first. They belong under their own story, never under the kept copy of it.
            val head = detail?.takeIf { it !== displayed?.detail } ?: return
            val expected = minOf(restoredParts, head.optInt("parts", 1).coerceAtLeast(1))
            if ((0 until expected).any { it !in loaded }) return
            val contiguous = (0 until requested).takeWhile { it in loaded }
            partsLoaded = contiguous.size
            more = if (contiguous.size >= head.optInt("parts", 1)) nextPage(key, head.optJSONObject("more")?.text("url")) else ""
            rows = contiguous.flatMap { loaded.getValue(it) }.distinctBy { it.text("id") }
            failure = ""
        }
        launch {
            observe("item_head", key, 1) { values ->
                openingStory = null
                detail = values.firstOrNull()?.optJSONObject("value")
                more = ""
                publishLoaded()
            }
        }
        snapshotFlow { parts }.collect { count ->
            while (requested < count.coerceAtMost(12)) {
                val index = requested++
                launch {
                    delay(15000)
                    if (index !in loaded && index < (detail?.optInt("parts") ?: 0))
                        failure = "Comments are taking longer than usual"
                }
                launch {
                    observe("item_thread", if (index == 0) key else "$key#$index", 200) { comments ->
                        loaded[index] = comments
                        publishLoaded()
                    }
                }
            }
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
