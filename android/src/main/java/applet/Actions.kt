package applet

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import computer.nirvana.moksha.runtime.Submission
import computer.nirvana.moksha.sdk.Session
import java.security.MessageDigest
import java.util.UUID
import kotlinx.coroutines.*
import org.json.JSONObject

data class Decision(val label: String, val command: String, val target: String, val args: JSONObject, val owner: String)

/** Persist only the identifiers for receipt lookup, never website controls or draft text. */
class Actions(private val reader: Reader) {
    lateinit var client: Session
    var decision by mutableStateOf<Decision?>(null)
    var prepared by mutableStateOf("")
    var failedReply by mutableStateOf("")
        private set
    private var preparedDigest = ""
    fun matchesReply(target: String, text: String) = prepared == target && preparedDigest == key(text)
    fun draftKey(owner: String, target: String) = key("$owner/$target")
    var busy by mutableStateOf(false)
    var message by mutableStateOf("")
    var review by mutableStateOf<Submission?>(null)
    private var generation = 0L
    private var job: Job? = null

    private var logout: Submission? = null
    private var logoutDeadline = 0L
    private var observedLogout: String? = null

    fun signedOutObserved() {
        val operation = logout ?: return
        logout = null
        if (android.os.SystemClock.elapsedRealtime() > logoutDeadline) return
        observedLogout = operation.submissionId
        message = "Signed out of Hacker News"
    }

    fun verifiedHidden(): Boolean {
        val operation = review ?: return false
        if (operation.command != "setHidden" || !operation.target.startsWith("hide:") ||
            reader.account.isEmpty() || reader.path != "/hidden?id=" + reader.account) return false
        val id = operation.target.substringAfter(':')
        return reader.rows?.singleOrNull { it.text("id") == id }?.optBoolean("canUnhide") == true
    }

    fun verifiedUnhidden(): Boolean {
        val operation = review ?: return false
        if (operation.command != "setHidden" || !operation.target.startsWith("unhide:") ||
            reader.account.isEmpty()) return false
        val id = operation.target.substringAfter(':')
        val story = reader.detail?.optJSONObject("head")?.optJSONObject("story") ?: return false
        return reader.path == "/item?id=$id" && story.text("id") == id &&
            story.optBoolean("canHide") && !story.optBoolean("canUnhide")
    }

    fun invalidate() {
        generation++
        prepared = ""
        failedReply = ""
        job?.cancel()
        decision = null
        review = null
        message = ""
        busy = false
    }

    fun ask(label: String, command: String, target: String, args: JSONObject = JSONObject()) {
        if (busy || review != null || reader.account.isEmpty()) return
        reader.storyMenu = null
        decision = Decision(label, command, target, args, reader.account)
    }

    private fun key(name: String) = MessageDigest.getInstance("SHA-256").digest(name.toByteArray())
        .joinToString("") { "%02x".format(it) }

    fun recover() = run(null, false)
    fun acknowledge() = run(null, true)

    fun undoVerifiedHide() {
        if (verifiedHidden()) run(null, true, undoHide = true)
    }
    fun confirm(choice: Decision) {
        if (choice != decision || choice.owner != reader.account) return
        decision = null
        run(choice, false)
    }

    private fun run(choice: Decision?, acknowledge: Boolean, undoHide: Boolean = false) {
        if (busy) return
        val owner = reader.account.ifEmpty { return }
        val scope = reader.foreground() ?: return
        val stamp = generation
        fun ensureCurrent() {
            if (stamp != generation || owner != reader.account) throw CancellationException()
        }
        // Automatic receipt lookup should never hold the UI open.
        val showUntil = if (choice != null || acknowledge) android.os.SystemClock.elapsedRealtime() + 800 else 0L
        var pendingUndo: Decision? = null
        busy = true
        message = ""
        job = scope.launch {
            try {
                val address = key(owner)
                val stored = client.get("operations", address, Json)
                ensureCurrent()
                val old = stored?.value
                if (old != null && old.has("submission")) {
                    val previous = Submission("primary", old.getString("command"), old.getString("target"),
                        old.getString("submission"), old.getString("attempt"), old.getString("revision"))
                    val receipt = client.lookup(previous)
                    ensureCurrent()
                    val observed = previous.command == "signOut" && previous.submissionId == observedLogout
                    if (acknowledge && previous == review) {
                        if (undoHide && !verifiedHidden()) {
                            message = "Check Hidden before undoing."
                            return@launch
                        }
                        if (receipt != null) client.markReviewed(previous)
                        ensureCurrent()
                        client.put("operations", address, JSONObject(), stored.revision, Json)
                        ensureCurrent()
                        review = null
                        if (observed) observedLogout = null
                        message = if (observed) "" else "Reviewed"
                        if (undoHide) {
                            val id = previous.target.substringAfter(':')
                            if (reader.path == "/hidden?id=$owner" &&
                                reader.rows?.singleOrNull { it.text("id") == id }?.optBoolean("canUnhide") == true) {
                                pendingUndo = Decision("Unhide", "setHidden", "unhide:$id",
                                    JSONObject().put("id", id).put("undo", true), owner)
                            } else message = "Open Hidden to unhide this story."
                        }
                    } else {
                        review = previous
                        message = if (observed) "You signed out earlier. Review that session change."
                            else outcome(receipt?.status, previous.command)
                    }
                    return@launch
                }
                if (choice == null) return@launch
                if (!client.verifyAccount("primary")) error("Account changed")
                ensureCurrent()
                val baseline = if (choice.command in listOf("setVoted", "setHidden", "setFlagged", "preparePost", "prepareReply"))
                    client.actionRevision("primary", choice.command, choice.target) else "0"
                ensureCurrent()
                if (baseline != "0") {
                    if (choice.command == "prepareReply") {
                        failedReply = choice.target
                        message = "Check the existing reply before replacing it."
                    } else message = "This item changed. Refresh before trying again."
                    return@launch
                }
                val operation = Submission("primary", choice.command, choice.target, UUID.randomUUID().toString(),
                    UUID.randomUUID().toString(), baseline)
                val record = JSONObject().put("submission", operation.submissionId).put("attempt", operation.attemptId)
                    .put("command", operation.command).put("target", operation.target).put("revision", baseline)
                val revision = client.put("operations", address, record, stored?.revision, Json)
                ensureCurrent()
                review = operation
                if (operation.command == "signOut") {
                    logout = operation
                    logoutDeadline = android.os.SystemClock.elapsedRealtime() + 5000
                }
                val result = client.perform(operation, JSONObject(choice.args.toString()).put("account", owner), Json).await()
                ensureCurrent()
                message = outcome(result.status, operation.command)
                if (result.status in listOf("rejected", "cancelled") && operation == logout) logout = null
                if (choice.command == "prepareReply" && result.status != "confirmed") failedReply = choice.target
                if (result.status == "confirmed") {
                    if (choice.command == "preparePost" || choice.command == "prepareReply") {
                        failedReply = ""
                        preparedDigest = key(choice.args.text("text"))
                        prepared = choice.target
                        message = "Draft copied. Nothing submitted."
                    }
                    client.markReviewed(operation)
                    ensureCurrent()
                    client.put("operations", address, JSONObject(), revision, Json)
                    ensureCurrent()
                    review = null
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                if (stamp == generation && choice?.command == "prepareReply") failedReply = choice.target
                if (stamp == generation) message = "Couldn’t verify this action. Check Hacker News before trying again."
            } finally {
                try {
                    if (stamp == generation) delay(showUntil - android.os.SystemClock.elapsedRealtime())
                } finally {
                    if (stamp == generation) {
                        busy = false
                        if (reader.path == "/hidden?id=$owner" && pendingUndo != null) decision = pendingUndo
                    }
                }
            }
        }
    }

    private fun outcome(status: String?, command: String) = when (status) {
        "confirmed" -> "Confirmed by Hacker News"
        "cancelled" -> "Cancelled before sending"
        "rejected" -> "Hacker News rejected the action."
        else -> when (command) {
            "submit" -> "Posting isn’t confirmed. A redirect can lead to an existing story. Your draft is saved."
            "signOut" -> "Sign-out isn’t confirmed. Check your account before trying again."
            "setHidden" -> if (review?.target?.startsWith("unhide:") == true)
                "Check the story to verify Unhide. A missing row alone cannot confirm a change."
                else "Check Hidden to verify this story. A missing row alone cannot confirm a change."
            else -> "Outcome unknown. Check Hacker News before trying again."
        }
    }
}

@Composable
fun Vote(row: JSONObject, reader: Reader) {
    if (reader.account.isEmpty() || reader.path.startsWith("@")) return
    val undo = row.optBoolean("voted")
    if (!undo && !row.optBoolean("canVote")) return
    val id = row.text("id")
    val label = if (undo) "Unvote" else "Upvote"
    Control(label) {
        reader.actions.ask(label, "setVoted", (if (undo) "unvote:" else "vote:") + id,
            JSONObject().put("id", id).put("voted", !undo))
    }
}

@Composable
fun ActionStatus(reader: Reader) {
    val actions = reader.actions
    actions.decision?.let { choice ->
        Dialog({ actions.decision = null }) {
            Column(Modifier.background(card).padding(18.dp)) {
                Label(choice.label + " as " + choice.owner + "?")
                FlowRow {
                    Control("Cancel") { actions.decision = null }
                    Control(choice.label) { actions.confirm(choice) }
                }
            }
        }
    }
    if (actions.message.isNotEmpty() || actions.busy) {
        Column(Modifier.fillMaxWidth().background(surface).padding(horizontal = 16.dp)
            .semantics { liveRegion = LiveRegionMode.Polite }) {
            Label(when {
                actions.busy -> "Checking Hacker News…"
                actions.verifiedUnhidden() -> "The story now offers Hide. It is no longer hidden."
                actions.verifiedHidden() -> "This story is in your Hidden list."
                reader.form?.optBoolean("rejected") == true && actions.review?.command == "submit" ->
                    "Hacker News returned the form. Review the website message."
                else -> actions.message
            })
            if (!actions.busy) FlowRow {
                if (actions.review != null) {
                    if (actions.verifiedHidden()) {
                        Control("Undo hide") { actions.undoVerifiedHide() }
                    } else if (actions.review?.target?.startsWith("hide:") == true) {
                        Control("Check Hidden") { reader.open("/hidden?id=" + reader.account) }
                    }
                    val target = actions.review?.target.orEmpty()
                    if (target.startsWith("unhide:") && !actions.verifiedUnhidden()) {
                        Control("Check story") { reader.item(target.substringAfter(':')) }
                    }
                    // The reply editor records the review warning before revealing this form.
                    if (actions.review?.command != "prepareReply" || reader.path != "@$target")
                        Control("Check website ↗") { reader.site() }
                    Control("I’ve reviewed this") { actions.acknowledge() }
                } else Control("Dismiss") { actions.message = "" }
            }
        }
    }
}
