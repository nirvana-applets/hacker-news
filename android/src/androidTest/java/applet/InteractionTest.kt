package applet

import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.platform.app.InstrumentationRegistry
import android.webkit.*
import androidx.test.core.app.ActivityScenario
import org.json.JSONObject
import org.junit.Test

class InteractionTest {
    companion object {
        @org.junit.BeforeClass @JvmStatic fun enrollDisposableLiteFixture() {
            val instrumentation = InstrumentationRegistry.getInstrumentation()
            val id = instrumentation.targetContext.packageName
            if (id == "app.moksha.a0c2ab77babcbf67947cc.fixture.dev") return
            check(id == "app.moksha.a0c2ab77babcbf67947cc.lite.fixture.dev")
            val ui = instrumentation.uiAutomation
            fun find(node: AccessibilityNodeInfo, predicate: (AccessibilityNodeInfo) -> Boolean): AccessibilityNodeInfo? {
                if (predicate(node)) return node
                return (0 until node.childCount).firstNotNullOfOrNull { index ->
                    node.getChild(index)?.let { find(it, predicate) }
                }
            }
            // Approval belongs to the disposable test identity. Never approve a different caller.
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                val limit = android.os.SystemClock.elapsedRealtime() + 30000
                var approved = false
                while (android.os.SystemClock.elapsedRealtime() < limit) {
                    val root = ui.rootInActiveWindow
                    if (root?.packageName?.toString() == "computer.nirvana.moksha.runtime.dev" &&
                        find(root) { it.text?.toString()?.substringBefore(' ') == id } != null) {
                        val button = find(root) { it.text?.toString().equals("Allow", true) && it.isClickable }
                        if (button?.performAction(AccessibilityNodeInfo.ACTION_CLICK) == true) {
                            approved = true
                            break
                        }
                    }
                    Thread.sleep(100)
                }
                check(approved) { "Expected consent for the Lite fixture" }
                var ready = false
                while (android.os.SystemClock.elapsedRealtime() < limit) {
                    scenario.onActivity { ready = it.hasWindowFocus() }
                    if (ready) break
                    Thread.sleep(100)
                }
                check(ready) { "Fixture did not regain focus after consent" }
                instrumentation.waitForIdleSync()
            }
        }
    }

    private fun pressControl(name: String) {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val ui = instrumentation.uiAutomation
        val app = instrumentation.targetContext.packageName
        fun find(node: AccessibilityNodeInfo?, match: (AccessibilityNodeInfo) -> Boolean): AccessibilityNodeInfo? {
            // The underlying website can also scroll. Only interact with the native composer.
            if (node == null || node.className?.toString() == "android.webkit.WebView") return null
            if (node.isVisibleToUser && match(node)) return node
            return (0 until node.childCount).firstNotNullOfOrNull { find(node.getChild(it), match) }
        }
        var forward = true
        repeat(60) { attempt ->
            if (android.os.Build.VERSION.SDK_INT >= 33) ui.clearCache()
            val root = ui.rootInActiveWindow?.takeIf { it.packageName?.toString() == app }
            val node = find(root) {
                it.contentDescription?.toString().equals(name, true) || it.text?.toString().equals(name, true)
            }
            var button = node
            while (button != null && !button.isClickable) button = button.parent
            if (button?.isEnabled == true && button.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
                instrumentation.waitForIdleSync()
                return
            }
            // A shorter replacement form can put the next button above the old viewport.
            if (attempt % 5 == 4) {
                val action = if (forward) AccessibilityNodeInfo.ACTION_SCROLL_FORWARD
                    else AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD
                val container = find(root) { it.isScrollable }
                if (container?.performAction(action) != true) forward = !forward
            }
            Thread.sleep(100)
        }
        error("Missing composer control $name")
    }

    private fun browser(view: View): WebView? = when (view) {
        is WebView -> view
        is ViewGroup -> (0 until view.childCount).firstNotNullOfOrNull { browser(view.getChildAt(it)) }
        else -> null
    }

    private val html = """
        <!doctype html><meta name="viewport" content="width=device-width">
        <table id="hnmain"><tr><td><span class="pagetop"><b class="hnname"><a href="news">Hacker News</a></b></span>
        <span class="pagetop"><a id="me" href="user?id=fixture">fixture</a></span></td></tr>
        <tr id="bigbox"><td><table>
        <tr class="athing submission" id="123"><td class="title"><span class="rank">1.</span></td>
        <td class="votelinks"><a id="up_123" href="vote?id=123&amp;how=up&amp;auth=fake"
        onclick="event.preventDefault();this.className='nosee';document.getElementById('un_123').className=''">vote</a></td>
        <td class="title"><span class="titleline"><a href="item?id=123">Fixture story</a></span></td></tr>
        <tr><td></td><td></td><td class="subtext"><span class="subline">
        <span class="score" id="score_123">3 points</span> by <a class="hnuser" href="user?id=test">test</a>
        <a href="hide?id=123&amp;auth=fake" onclick="event.preventDefault();document.getElementById('123').remove()">hide</a>
        <a href="flag?id=123&amp;auth=fake" onclick="event.preventDefault();this.href='unflag?id=123&amp;auth=fake';this.textContent='unflag'">flag</a>
        <a id="un_123" class="nosee" onclick="event.preventDefault()" href="vote?id=123&amp;how=un&amp;auth=fake">unvote</a>
        <a href="item?id=123">2 comments</a></span></td></tr></table></td></tr></table>
        <style>.nosee{display:none}a{display:inline-block;padding:16px}</style>
    """.trimIndent()

    private val forms = """
        <table id="hnmain"><tr><td><a id="me">writer</a>
        <a id="logout" href="/logout?auth=fake">logout</a>
        <form action="/r" method="post"><input name="title"><input name="url" type="url">
        <textarea name="text"></textarea></form>
        <table class="fatitem"><tr class="athing" id="123"><td>
        <form method="post" action="/comment"><textarea name="text"></textarea></form></td></tr></table>
        </td></tr></table>
    """.trimIndent()

    @Test fun searchHighlightsLiteralTerms() {
        val value = androidx.compose.ui.text.buildAnnotatedString {
            append("A+B then a+b")
            highlightMatches("a+b", androidx.compose.ui.graphics.Color.Red)
        }
        check(value.spanStyles.map { it.start } == listOf(0, 9))
        val multi = androidx.compose.ui.text.buildAnnotatedString {
            append("Linux on a phone")
            highlightMatches("\"phone\" linux LINUX", androidx.compose.ui.graphics.Color.Red)
        }
        check(multi.spanStyles.map { it.start }.sorted() == listOf(0, 11))
    }

    @Test fun formatSelectedReply() {
        val selected = androidx.compose.ui.text.input.TextFieldValue("a word",
            androidx.compose.ui.text.TextRange(6, 2))
        val changed = formatDraft(selected, "*", "*")
        check(changed.text == "a *word*" && changed.selection == androidx.compose.ui.text.TextRange(3, 7))
        val full = androidx.compose.ui.text.input.TextFieldValue("a".repeat(10000))
        check(formatDraft(full, "https://") == full)
        val existing = androidx.compose.ui.text.input.TextFieldValue("prefixEND", androidx.compose.ui.text.TextRange(6))
        val paste = androidx.compose.ui.text.input.TextFieldValue("prefix" + "x".repeat(9990) + "😀END")
        val limited = limitPaste(existing, paste)
        check(limited.text == "prefix" + "x".repeat(9990) + "END")
        check(limited.selection.start == 9996)
    }

    @Test fun publicLinksOnlyOpenReadScreens() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        fun link(value: String) = android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(value))
            .setClass(context, MainActivity::class.java).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
        val origin = "https://news.ycombinator.com"
        check(publicDestination(link("$origin/user?id=sample")) == "/user?id=sample")
        check(publicDestination(link("$origin/item?id=123#456")) == "/item?id=123")
        for (bad in listOf("/vote?id=123", "/item?id=1&goto=/vote", "/item?id=1%26auth", "/user?id=../a",
            "/item?id=123&id=2", ".invalid/item?id=1", "@example.invalid/item?id=1")) {
            check(publicDestination(link(origin + bad)) == null)
        }
        check(publicDestination(link("$origin/item?id=1").setAction(android.content.Intent.ACTION_SEND)) == null)
        ActivityScenario.launch<MainActivity>(link("$origin/item?id=123")).use { scenario ->
            lateinit var original: MainActivity
            val delivered = java.util.concurrent.LinkedBlockingQueue<String>()
            scenario.onActivity {
                original = it
                it.addOnNewIntentListener { incoming -> delivered.offer(publicDestination(incoming).orEmpty()) }
                check(it.reader.path == "/item?id=123")
                // A real profile may advance to /submitted as soon as its rows arrive.
                // Use a stable public item for exact history and recreation assertions.
                it.startActivity(link("$origin/item?id=234"))
            }
            check(delivered.poll(10, java.util.concurrent.TimeUnit.SECONDS) == "/item?id=234")
            scenario.onActivity {
                check(it === original && it.reader.path == "/item?id=234")
                it.reader.open("/submit")
                it.startActivity(link("$origin/user?id=sample"))
            }
            check(delivered.poll(10, java.util.concurrent.TimeUnit.SECONDS) == "/user?id=sample")
            scenario.onActivity {
                check(it === original && it.reader.path == "/submit")
                check(it.reader.back() && it.reader.path == "/item?id=234")
            }
            scenario.recreate()
            scenario.onActivity { check(it.reader.path == "/item?id=234") }
            // Exercise the Android delivery path from a stopped task as well as a foreground task.
            val profile = java.util.concurrent.LinkedBlockingQueue<String>()
            scenario.onActivity { activity ->
                activity.addOnNewIntentListener { profile.offer(publicDestination(it).orEmpty()) }
            }
            scenario.moveToState(androidx.lifecycle.Lifecycle.State.CREATED)
            context.startActivity(link("$origin/user?id=sample"))
            check(profile.poll(15, java.util.concurrent.TimeUnit.SECONDS) == "/user?id=sample")
            scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED)
            val deadline = android.os.SystemClock.elapsedRealtime() + 10_000
            var visible = false
            while (!visible && android.os.SystemClock.elapsedRealtime() < deadline) {
                scenario.onActivity {
                    visible = it.reader.path in setOf("/user?id=sample", "/submitted?id=sample")
                }
                if (!visible) android.os.SystemClock.sleep(50)
            }
            check(visible) { "Profile link did not resume the stopped reader" }
            val profileRoutes = setOf("/user?id=sample", "/submitted?id=sample")
            scenario.onActivity {
                it.reader.open("/submit")
                check(it.reader.back() && it.reader.path in profileRoutes)
            }
            scenario.recreate()
            scenario.onActivity { check(it.reader.path in profileRoutes) }
        }
    }

    @Test fun nativeListLinksStayOnHackerNews() {
        fun route(link: String) = nativeList(java.net.URI(link))
        check(route("https://news.ycombinator.com/news") == "/")
        check(route("https://news.ycombinator.com/threads?id=sample") == "/threads?id=sample")
        check(route("https://news.ycombinator.com/from?site=example.org") == "/from?site=example.org")
        check(route("https://news.ycombinator.com.evil.example/news") == null)
        check(route("https://news.ycombinator.com/news?goto=/vote") == null)
        check(route("https://news.ycombinator.com/vote") == null)
    }

    @Test fun revealOnlyAncestorsOfLinkedComment() {
        androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().runOnMainSync {
            val reader = Reader()
            reader.item("12")
            reader.rows = listOf(0, 1, 2, 0, 1).mapIndexed { id, depth ->
                JSONObject().put("id", id.toString()).put("depth", depth)
            }
            reader.collapsed.putAll(mapOf("0" to true, "1" to true, "3" to true))
            check(reader.revealComment("2"))
            check(reader.collapsed.keys.toSet() == setOf("3"))
            check(!reader.revealComment("500"))
            val original = reader.scroll
            reader.openArticle()
            check(reader.back() && !reader.reading && reader.scroll === original)
            reader.openArticle()
            reader.articleScroll.dispatchRawDelta(320f)
            val discussion = reader.rows
            reader.detach()
            check(reader.reading && reader.articleScroll.value == 320)
            reader.open("@post")
            val restored = Reader().apply { restore(reader.snapshot()) }
            check(restored.back() && restored.reading && restored.articleScroll.value == 320)
            check(reader.back() && reader.reading && reader.articleScroll.value == 320)
            reader.closeArticle()
            check(!reader.reading && reader.scroll === original)
            reader.openArticle()
            check(reader.reading && reader.articleScroll.value == 0)
            reader.articleScroll.dispatchRawDelta(180f)
            reader.rows = discussion
            check(reader.revealComment("2") && !reader.reading && reader.articleScroll.value == 0)
            reader.refresh()
            reader.failure = "First feed"
            check(!reader.refreshing && reader.failure == "Couldn’t refresh. First feed")
            reader.failure = "Second feed"
            check(reader.failure == "Couldn’t refresh. Second feed")
            reader.open("/")
            reader.failure = "Initial load"
            check(reader.failure == "Initial load")
            val tabs = Reader()
            tabs.open("/ask", false)
            tabs.rows = listOf(JSONObject().put("id", "51").put("title", "Public")
                .put("publicView", true).put("canVote", true))
            tabs.item("51")
            check(tabs.back() && tabs.path == "/ask" && tabs.previewAge != null)
            check(tabs.rows?.single()?.text("title") == "Public" && !tabs.rows!!.single().has("canVote"))
            for (tab in listOf("@saved", "@search", "@me")) {
                tabs.tab(tab)
                tabs.tab(tab)
                check(tabs.back() && tabs.path == "/ask" && !tabs.back())
            }
            tabs.rows = listOf(JSONObject().put("id", "52").put("publicView", false))
            tabs.tab("@me")
            check(tabs.back() && tabs.rows == null && tabs.previewAge == null)
        }
    }

    @Test fun retryAfterStartupFailure() {
        ActivityScenario.launch(RecoveryActivity::class.java).use { scenario ->
            val automation = androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().uiAutomation
            var tapped = false
            repeat(150) {
                if (!tapped) {
                    fun click(node: android.view.accessibility.AccessibilityNodeInfo?): Boolean {
                        if (node == null) return false
                        if (node.text?.contains("Reopen Hacker News") == true ||
                            node.contentDescription?.contains("Reopen Hacker News") == true) {
                            var button = node
                            while (button != null && !button.isClickable) button = button.parent
                            if (button?.performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK) == true) return true
                        }
                        return (0 until node.childCount).any { click(node.getChild(it)) }
                    }
                    tapped = click(automation.rootInActiveWindow)
                } else {
                    var mounted = false
                    scenario.onActivity { mounted = browser(it.window.decorView) != null }
                    if (mounted) return
                }
                Thread.sleep(100)
            }
            error("Startup retry did not mount the browser, tapped=$tapped")
        }
    }

    @Test fun retainDraftAndResolveConflicts() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            val key = java.util.UUID.randomUUID().toString()
            lateinit var editor: Draft
            lateinit var session: computer.nirvana.moksha.sdk.Session
            fun attach() {
                repeat(200) {
                    var started = false
                    scenario.onActivity {
                        started = runCatching { session = it.reader.actions.client }.isSuccess
                        if (started) editor = it.reader.draft(key)
                    }
                    if (started) return
                    Thread.sleep(100)
                }
                error("Session did not start")
            }
            attach()
            kotlinx.coroutines.runBlocking { editor.load() }
            scenario.onActivity {
                editor.edit("text", "First")
                editor.edit("text", "Latest")
            }
            scenario.recreate()
            attach()
            kotlinx.coroutines.runBlocking {
                editor.finishWrite()
                check(editor.value.text("text") == "Latest")
                check(editor.markReviewed())
                check(requireNotNull(session.get("drafts", key, Json)).value.optBoolean("reviewed"))
                editor.resumeEditing()
                editor.finishWrite()
                val copy = requireNotNull(session.get("drafts", key, Json))
                check(!copy.value.optBoolean("reviewed"))
                check(copy.value.text("text") == "Latest") { "Conflict: " + editor.conflict + " failure: " + editor.failure }
                session.put("drafts", key, copy.value.put("text", "External"), copy.revision, Json)
            }
            scenario.onActivity { editor.edit("text", "Local") }
            kotlinx.coroutines.runBlocking {
                editor.finishWrite()
                check(editor.conflict && editor.value.text("text") == "Local")
            }
            scenario.onActivity { editor.resolve(false) }
            kotlinx.coroutines.runBlocking {
                editor.finishWrite()
                check(!editor.conflict && session.get("drafts", key, Json)?.value?.text("text") == "Local")
            }
        }
    }

    @Test fun restoreNavigationWithoutAccountOrForm() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity {
                it.reader.open("@search")
                it.reader.searchFor(Search("fixture", "comment", "byDate", "pastWeek", 2))
                it.reader.open("/item?id=123")
            }
            scenario.recreate()
            scenario.onActivity {
                val reader = it.reader
                check(reader.path == "/item?id=123")
                check(reader.back() && reader.searching)
                check(reader.search == Search("fixture", "comment", "byDate", "pastWeek", 2))
                val first = reader.scroll
                reader.searchFor(reader.search.copy(page = 3), true)
                check(reader.scroll !== first && reader.scroll.firstVisibleItemIndex == 0)
                val second = reader.scroll
                check(reader.back() && reader.search.page == 2 && reader.scroll === first)
                reader.searchFor(reader.search.copy(page = 3), true)
                val revisit = reader.scroll
                check(revisit !== second && revisit.firstVisibleItemIndex == 0)
                reader.searchFor(reader.search.copy(page = 2), true)
                check(reader.scroll !== first)
                val rotated = Reader().apply { restore(reader.snapshot()) }
                check(rotated.back() && rotated.search.page == 3)
                check(rotated.back() && rotated.search.page == 2)
                check(reader.back() && reader.scroll === revisit)
                check(reader.back() && reader.scroll === first)
                reader.searchFor(reader.search.copy(query = "replacement"))
                check(reader.scroll !== first)
                reader.open("/hidden?id=fixture")
                reader.open("/submit")
                val restored = Reader().apply { restore(reader.snapshot()) }
                check(restored.path == "@post" && restored.account.isEmpty() && restored.form == null)
                check(restored.back() && restored.path == "@me")
                check(restored.back() && restored.searching)
            }
        }
    }

    @Test fun voteAndSwitchAccount() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            val loads = java.util.concurrent.atomic.AtomicInteger()
            fun waitFor(stage: String, ready: (MainActivity) -> Boolean) {
                repeat(200) {
                    var found = false
                    scenario.onActivity { found = ready(it) }
                    if (found) return
                    Thread.sleep(100)
                }
                var status = ""
                scenario.onActivity {
                    val reader = it.reader
                    status = "verified=${reader.account.isNotEmpty()}, busy=${reader.actions.busy}, " +
                        "signedOut=${reader.signedOut}, loaded=${reader.rows != null}, home=${reader.path == "/"}, loads=${loads.get()}, " +
                        "attached=${reader.foreground() != null}, failed=${reader.failure.isNotEmpty()}, " +
                        "cause=${listOf("longer", "open this feed", "read this page", "read the website", "can’t be opened").indexOfFirst(reader.failure::contains)}, " +
                        "session=${runCatching { reader.actions.client.failure.value?.code?.name }.getOrNull()}"
                }
                error("Timed out at $stage ($status)")
            }
            val anonymous = java.util.concurrent.atomic.AtomicBoolean(false)
            val checkStory = java.util.concurrent.atomic.AtomicBoolean(false)
            lateinit var page: WebView
            waitFor("mount") { activity ->
                page = browser(activity.window.decorView) ?: return@waitFor false
                true
            }
            scenario.onActivity {
                val navigation = page.webViewClient
                page.stopLoading()
                // Drain the initial navigation before starting the synthetic home page.
                // An intercepted same-origin page keeps the normal navigation callbacks.
                val bootstrap = "https://news.ycombinator.com/fixture-start"
                var started = false
                page.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
                        navigation.shouldOverrideUrlLoading(view, request)
                    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) =
                        navigation.onReceivedError(view, request, error)
                    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail) =
                        navigation.onRenderProcessGone(view, detail)
                    override fun onPageFinished(view: WebView, url: String) {
                        if (url == bootstrap && !started) {
                            started = true
                            view.loadUrl("https://news.ycombinator.com/")
                        }
                    }
                    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
                        if (request.url.toString() == bootstrap)
                            WebResourceResponse("text/html", "UTF-8", "<!doctype html><title>Setup</title>".byteInputStream())
                        else if (request.isForMainFrame && request.url.path == "/logout")
                            WebResourceResponse("text/html", "UTF-8",
                                html.replace("""<a id="me" href="user?id=fixture">fixture</a>""", "<a href=login>login</a>").byteInputStream())
                        else if (request.isForMainFrame && request.url.path == "/r")
                            WebResourceResponse("text/html", "UTF-8", forms.replace("writer", "other")
                                .replace("<input name=title>", "<input name=title value=private>").byteInputStream())
                        else if (request.isForMainFrame && request.url.path == "/item" && checkStory.get())
                            WebResourceResponse("text/html", "UTF-8", html.replace("<td><table>", "<td><table class=fatitem>").byteInputStream())
                        else if (request.isForMainFrame && request.url.path == "/hidden")
                            WebResourceResponse("text/html", "UTF-8", html.replace("hide?id=", "unhide?id=")
                                .replace(">hide</a>", ">unhide</a>").byteInputStream())
                        else if (request.isForMainFrame && request.url.path in listOf("/", "/upvoted"))
                            WebResourceResponse("text/html", "UTF-8", html.byteInputStream())
                        else if (request.isForMainFrame && request.url.path in listOf("/submit", "/item"))
                            WebResourceResponse("text/html", "UTF-8",
                                (if (anonymous.get()) forms.replace("<a id=\"me\">writer</a>", "") else forms).byteInputStream())
                        else WebResourceResponse("text/plain", "UTF-8", "".byteInputStream())
                    override fun onPageStarted(view: WebView, address: String, icon: android.graphics.Bitmap?) =
                        navigation.onPageStarted(view, address, icon).also { loads.incrementAndGet() }
                }
                page.loadUrl(bootstrap)
            }
            waitFor("fixture feed") { it.reader.rows?.firstOrNull()?.text("title") == "Fixture story" }
            waitFor("proof") { it.reader.account == "fixture" && !it.reader.actions.busy }
            fun primaryCovered(): Boolean {
                var view: View? = page
                while (view != null) {
                    if (view !== page && view.importantForAccessibility == View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS) return true
                    view = view.parent as? View
                }
                return false
            }
            fun review(owner: String, background: Boolean = false, target: String? = null) {
                scenario.onActivity { it.reader.site(target) }
                waitFor("website shown") { it.reader.account.isEmpty() && page.isShown && page.isFocusable && !primaryCovered() }
                if (background) scenario.moveToState(androidx.lifecycle.Lifecycle.State.CREATED)
                scenario.onActivity { activity ->
                    fun find(view: View): android.widget.Button? = when (view) {
                        is android.widget.Button -> view.takeIf { it.text.toString().equals("Return to applet", true) }
                        is ViewGroup -> (0 until view.childCount).firstNotNullOfOrNull { find(view.getChildAt(it)) }
                        else -> null
                    }
                    check(requireNotNull(find(activity.window.decorView)).performClick())
                }
                if (background) scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED)
                waitFor("restore on return") { it.reader.account == owner && !it.reader.actions.busy }
            }
            lateinit var draft: Draft
            scenario.onActivity {
                draft = it.reader.draft(it.reader.actions.draftKey("fixture", "post"))
                it.reader.open("@post")
            }
            waitFor("local draft") { draft.ready }
            scenario.onActivity {
                draft.edit("title", "Before review")
                draft.edit("text", "First")
                draft.edit("text", "Latest")
            }
            review("fixture")
            waitFor("coalesced save") { draft.saved == draft.value.toString() && draft.value.text("text") == "Latest" }
            scenario.onActivity {
                check(it.reader.draft(it.reader.actions.draftKey("other", "post")) !== draft)
                draft.discard()
            }
            waitFor("discard") { draft.saved == draft.value.toString() && draft.value.text("text").isEmpty() }
            scenario.onActivity { it.reader.back() }
            waitFor("resume after draft") { it.reader.account == "fixture" && !it.reader.actions.busy }
            review("fixture", background = true)
            scenario.onActivity { it.reader.open("@search") }
            waitFor("search surface") { it.reader.searching && primaryCovered() }
            review("fixture", target = "/")
            waitFor("search restored") { it.reader.searching && primaryCovered() }
            scenario.onActivity { it.reader.tab("@me"); it.reader.open("/newsfaq.html") }
            waitFor("no account on FAQ") { it.reader.account.isEmpty() && page.url?.endsWith("newsfaq.html") == true }
            val faqLoads = loads.get()
            scenario.onActivity { it.reader.back() }
            waitFor("Me restored") {
                loads.get() > faqLoads && page.url == "https://news.ycombinator.com/" &&
                    it.reader.path == "@me" && it.reader.account == "fixture" && !it.reader.actions.busy
            }
            for (path in listOf("/hidden", "/upvoted")) {
                scenario.onActivity {
                    it.reader.open("$path?id=fixture")
                    check(it.reader.rows == null)
                }
                waitFor("private list $path") { it.reader.account == "fixture" && !it.reader.rows.isNullOrEmpty() }
            }
            scenario.onActivity { it.reader.open("/hidden?id=other") }
            waitFor("wrong owner") { it.reader.failure.contains("another account") && it.reader.rows == null }
            scenario.onActivity { it.reader.open("/") }
            waitFor("home again") { it.reader.account == "fixture" && !it.reader.actions.busy && !it.reader.rows.isNullOrEmpty() }
            fun moderate(label: String, command: String) {
                val start = android.os.SystemClock.elapsedRealtime()
                scenario.onActivity {
                    val actions = it.reader.actions
                    actions.ask(label, command, label.lowercase() + ":123", JSONObject().put("id", "123").put("undo", false))
                    actions.confirm(requireNotNull(actions.decision))
                }
                waitFor(label) { !it.reader.actions.busy }
                check(android.os.SystemClock.elapsedRealtime() - start >= 800)
            }
            moderate("Flag", "setFlagged")
            scenario.onActivity { check(it.reader.actions.message == "Confirmed by Hacker News") { it.reader.actions.message } }
            moderate("Hide", "setHidden")
            scenario.onActivity {
                check(it.reader.actions.review != null && !it.reader.actions.verifiedHidden())
                it.reader.actions.undoVerifiedHide()
                check(it.reader.actions.decision == null && !it.reader.actions.busy)
                it.reader.open("/hidden?id=fixture")
            }
            waitFor("verified hidden") { it.reader.actions.verifiedHidden() && !it.reader.actions.busy }
            scenario.onActivity { it.reader.actions.undoVerifiedHide() }
            waitFor("review hide") { !it.reader.actions.busy && it.reader.actions.review == null }
            scenario.onActivity {
                val actions = it.reader.actions
                check(actions.decision?.target == "unhide:123" && actions.decision?.owner == "fixture")
                actions.confirm(requireNotNull(actions.decision))
            }
            waitFor("unhide removed") { !it.reader.actions.busy }
            scenario.onActivity {
                check(it.reader.actions.message.contains("Check the story")) { it.reader.actions.message }
                check(!it.reader.actions.verifiedUnhidden())
                checkStory.set(true)
                it.reader.item("123")
            }
            waitFor("story confirms unhide") { !it.reader.actions.busy && it.reader.actions.verifiedUnhidden() }
            scenario.onActivity { it.reader.actions.acknowledge() }
            waitFor("acknowledge unhide") { !it.reader.actions.busy && it.reader.actions.review == null }
            checkStory.set(false)
            scenario.onActivity { it.reader.open("/") }
            waitFor("returned from hidden") { it.reader.account == "fixture" && !it.reader.actions.busy && !it.reader.rows.isNullOrEmpty() }
            scenario.onActivity {
                check(it.reader.rows?.firstOrNull()?.optBoolean("voted") == false)
                val actions = it.reader.actions
                check(actions.message.isEmpty()) { actions.message }
                actions.ask("Upvote", "setVoted", "vote:123", JSONObject().put("id", "123").put("voted", true))
                val choice = requireNotNull(actions.decision)
                actions.confirm(choice)
                actions.confirm(choice)
            }
            waitFor("receipt") { !it.reader.actions.busy }
            scenario.onActivity {
                val voted = it.reader.rows?.firstOrNull()?.optBoolean("voted")
                check(it.reader.actions.message == "Confirmed by Hacker News") { "voted=$voted " + it.reader.actions.message }
                val actions = it.reader.actions
                actions.ask("Unvote", "setVoted", "unvote:123", JSONObject().put("id", "123").put("voted", false))
                actions.confirm(requireNotNull(actions.decision))
            }
            waitFor("unconfirmed action") { !it.reader.actions.busy }
            scenario.onActivity {
                check(it.reader.actions.message.startsWith("Outcome unknown")) { it.reader.actions.message }
                check(it.reader.actions.review != null)
                page.evaluateJavascript("document.querySelector('#me').textContent='other'", null)
            }
            waitFor("owner invalidation") { it.reader.account == "other" && it.reader.actions.review == null }
            fun prepare(path: String, command: String, target: String, args: JSONObject) {
                val previousLoads = loads.get()
                scenario.onActivity { it.reader.open(path, push = it.reader.path != path) }
                waitFor("writer proof $target") { loads.get() > previousLoads && it.reader.account == "writer" && !it.reader.actions.busy }
                scenario.onActivity {
                    val actions = it.reader.actions
                    actions.ask("Prepare", command, target, args)
                    actions.confirm(requireNotNull(actions.decision))
                }
                waitFor("prepare $target") { !it.reader.actions.busy }
                scenario.onActivity {
                    if (command == "prepareReply") {
                        check(it.reader.actions.matchesReply(target, args.getString("text")))
                        check(!it.reader.actions.matchesReply(target, "Changed draft"))
                    }
                    check(it.reader.actions.prepared == target) { "$target " + it.reader.actions.message }
                }
            }
            anonymous.set(true)
            scenario.onActivity { it.reader.open("/submit") }
            waitFor("unidentified form handoff") {
                it.reader.account.isEmpty() && it.reader.form?.optBoolean("unidentified") == true
            }
            anonymous.set(false)
            prepare("/submit", "preparePost", "post", JSONObject().put("title", "Draft").put("url", "").put("text", "Body"))
            review("writer")
            waitFor("form after review") { it.reader.form?.text("title") == "Draft" && it.reader.form?.text("text") == "Body" }
            scenario.onActivity {
                page.evaluateJavascript("const field=document.querySelector('[name=title]');field.value='Edited';field.dispatchEvent(new Event('input',{bubbles:true}))", null)
            }
            waitFor("changed website draft") { it.reader.form?.text("title") == "Edited" }
            scenario.onActivity { it.reader.open("@post") }
            val before = loads.get()
            scenario.moveToState(androidx.lifecycle.Lifecycle.State.CREATED)
            scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED)
            waitFor("resume with form") { it.reader.account == "writer" && !it.reader.actions.busy }
            check(loads.get() == before)
            scenario.onActivity { it.reader.open("/submit", false) }
            waitFor("fresh submit document") {
                loads.get() > before && it.reader.form?.text("owner") == "writer" &&
                    it.reader.form?.text("title") == ""
            }
            scenario.onActivity { page.loadUrl("https://news.ycombinator.com/r") }
            waitFor("rejection without field disclosure") {
                it.reader.form?.optBoolean("rejected") == true && it.reader.form?.has("title") == false
            }
            prepare("@reply:123", "prepareReply", "reply:123", JSONObject().put("parent", "123").put("text", "Reply"))
            scenario.onActivity {
                val actions = it.reader.actions
                actions.ask("Prepare", "prepareReply", "reply:123", JSONObject().put("parent", "123").put("text", "Changed draft"))
                actions.confirm(requireNotNull(actions.decision))
            }
            waitFor("occupied reply recovery") { !it.reader.actions.busy && it.reader.actions.failedReply == "reply:123" }
            scenario.onActivity {
                check(it.reader.actions.matchesReply("reply:123", "Reply"))
                check(it.reader.actions.message == "Check the existing reply before replacing it.")
            }
            lateinit var reply: Draft
            scenario.onActivity {
                reply = it.reader.draft(it.reader.actions.draftKey("writer", "reply:123"))
            }
            waitFor("reply draft") { reply.ready }
            scenario.onActivity { reply.edit("text", "Reply 2") }
            waitFor("reply saved") { !reply.pending }
            val previousLoads = loads.get()
            pressControl("Reload blank form")
            pressControl("Discard website changes")
            waitFor("confirmed reload") { loads.get() > previousLoads && it.reader.account == "writer" && !it.reader.actions.busy }
            pressControl("Prepare for review")
            pressControl("Copy to Hacker News")
            waitFor("replacement reply") { !it.reader.actions.busy && it.reader.actions.matchesReply("reply:123", "Reply 2") }
            pressControl("Review on Hacker News")
            waitFor("review marker") { reply.value.optBoolean("reviewed") && !reply.pending && !primaryCovered() }
            pressControl("Return to applet")
            waitFor("writer returns") { it.reader.account == "writer" && !it.reader.actions.busy }
            pressControl("Keep editing")
            waitFor("edit again") { !reply.value.optBoolean("reviewed") && !reply.pending }
            scenario.onActivity {
                val actions = it.reader.actions
                actions.ask("Sign out", "signOut", "session")
                actions.confirm(requireNotNull(actions.decision))
            }
            waitFor("signed out evidence") { it.reader.signedOut && it.reader.account.isEmpty() }
            lateinit var guest: Draft
            scenario.onActivity {
                check(it.reader.actions.message == "Signed out of Hacker News")
                guest = it.reader.draft(it.reader.actions.draftKey(GUEST_AUTHOR, "post"))
                check(guest !== draft)
                it.reader.open("@post")
            }
            waitFor("guest composer") { guest.ready }
            scenario.onActivity {
                check(guest.value.text("title").isEmpty())
                guest.edit("title", "Guest only")
            }
            waitFor("guest save") { guest.saved == guest.value.toString() }
            scenario.onActivity {
                check(draft.value.text("title") != "Guest only")
                check(it.reader.actions.decision == null)
            }
        }
    }
}
