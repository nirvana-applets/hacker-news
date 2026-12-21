package applet

import android.view.View
import android.view.ViewGroup
import android.webkit.*
import androidx.test.core.app.ActivityScenario
import org.json.JSONObject
import org.junit.Test

class InteractionTest {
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
        <a id="un_123" class="nosee" onclick="event.preventDefault()" href="vote?id=123&amp;how=un&amp;auth=fake">unvote</a>
        <a href="item?id=123">2 comments</a></span></td></tr></table></td></tr></table>
        <style>.nosee{display:none}a{display:inline-block;padding:16px}</style>
    """.trimIndent()

    private val forms = """
        <table id="hnmain"><tr><td><a id="me">writer</a>
        <form action="/r" method="post"><input name="title"><input name="url" type="url">
        <textarea name="text"></textarea></form>
        <table class="fatitem"><tr class="athing" id="123"><td>
        <form method="post" action="/comment"><textarea name="text"></textarea></form></td></tr></table>
        </td></tr></table>
    """.trimIndent()

    @Test fun voteAndSwitchAccount() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            fun waitFor(stage: String, ready: (MainActivity) -> Boolean) {
                repeat(200) {
                    var found = false
                    scenario.onActivity { found = ready(it) }
                    if (found) return
                    Thread.sleep(100)
                }
                error("Timed out at $stage")
            }
            lateinit var page: WebView
            waitFor("mount") { activity ->
                page = browser(activity.window.decorView) ?: return@waitFor false
                true
            }
            scenario.onActivity {
                val navigation = page.webViewClient
                page.stopLoading()
                page.webViewClient = object : WebViewClient() {
                    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
                        if (request.isForMainFrame && request.url.toString() == "https://news.ycombinator.com/")
                            WebResourceResponse("text/html", "UTF-8", html.byteInputStream())
                        else if (request.isForMainFrame && request.url.path in listOf("/submit", "/item"))
                            WebResourceResponse("text/html", "UTF-8", forms.byteInputStream())
                        else WebResourceResponse("text/plain", "UTF-8", "".byteInputStream())
                    override fun onPageStarted(view: WebView, address: String, icon: android.graphics.Bitmap?) =
                        navigation.onPageStarted(view, address, icon)
                }
                page.loadUrl("https://news.ycombinator.com/")
            }
            waitFor("fixture feed") { it.reader.rows?.firstOrNull()?.text("title") == "Fixture story" }
            waitFor("proof") { it.reader.account == "fixture" && !it.reader.actions.busy }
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
                scenario.onActivity { it.reader.open(path) }
                waitFor("writer proof $target") { it.reader.account == "writer" && !it.reader.actions.busy }
                scenario.onActivity {
                    val actions = it.reader.actions
                    actions.ask("Prepare", command, target, args)
                    actions.confirm(requireNotNull(actions.decision))
                }
                waitFor("prepare $target") { !it.reader.actions.busy }
                scenario.onActivity {
                    check(it.reader.actions.prepared == target) { "$target " + it.reader.actions.message }
                }
            }
            prepare("/submit", "preparePost", "post", JSONObject().put("title", "Draft").put("url", "").put("text", "Body"))
            prepare("@reply:123", "prepareReply", "reply:123", JSONObject().put("parent", "123").put("text", "Reply"))
        }
    }
}
