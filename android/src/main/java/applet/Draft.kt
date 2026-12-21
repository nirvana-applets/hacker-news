package applet

import androidx.compose.runtime.*
import computer.nirvana.moksha.sdk.Session
import kotlinx.coroutines.*
import org.json.JSONObject

/** One editor per owner and destination. Commit input immediately, coalescing
 * keystrokes that arrive while a previous revision is being written. */
class Draft(private val address: String, private val client: Session, private val scope: CoroutineScope) {
    private var revision: String? = null
    private var writing = false
    var value by mutableStateOf(JSONObject())
        private set
    var failure by mutableStateOf("")
        private set
    var saved by mutableStateOf("")
        private set
    var ready by mutableStateOf(false)
        private set

    suspend fun load() {
        if (ready) return
        try {
            val record = client.get("drafts", address, Json)
            revision = record?.revision
            val source = record?.value ?: JSONObject()
            value = JSONObject().put("title", source.text("title")).put("url", source.text("url"))
                .put("text", source.text("text"))
            saved = value.toString()
            ready = true
            failure = ""
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { failure = "Couldn’t read the draft. Reopen to try again." }
    }

    fun edit(field: String, text: String) {
        if (!ready) return
        value = JSONObject(value.toString()).put(field, text)
        save()
    }

    fun discard() {
        value = JSONObject().put("title", "").put("url", "").put("text", "")
        save()
    }

    fun save() {
        if (writing || !ready) return
        writing = true
        scope.launch {
            try {
                while (saved != value.toString()) {
                    val copy = value
                    revision = client.put("drafts", address, copy, revision, Json)
                    saved = copy.toString()
                }
                failure = ""
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { failure = "Draft not saved. Copy it before leaving." }
            finally { writing = false }
        }
    }
}
