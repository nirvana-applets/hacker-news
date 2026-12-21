package applet

import android.net.Uri
import android.os.Bundle
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import java.time.Instant
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.*
import androidx.compose.ui.window.Dialog
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.coroutines.delay

private val types = linkedMapOf("all" to "All", "story" to "Stories", "comment" to "Comments",
    "ask_hn" to "Ask HN", "show_hn" to "Show HN", "launch_hn" to "Launch HN", "job" to "Jobs", "poll" to "Polls")
private val dates = linkedMapOf("all" to "All time", "last24h" to "Last 24h", "pastWeek" to "Past week",
    "pastMonth" to "Past month", "pastYear" to "Past year", "custom" to "Custom range")
private val sorts = linkedMapOf("byPopularity" to "Popularity", "byDate" to "Date")

data class Search(val query: String = "", val type: String = "story", val sort: String = "byPopularity",
                  val period: String = "all", val page: Int = 0, val prefix: Boolean = true,
                  val start: Long = 0, val end: Long = 0) {
    fun snapshot() = Bundle().apply {
        putString("query", query)
        putString("type", type)
        putString("sort", sort)
        putString("period", period)
        putInt("page", page)
        putBoolean("prefix", prefix)
        putLong("start", start)
        putLong("end", end)
    }
    companion object {
        fun restore(state: Bundle) = with(state) {
            Search(getString("query", ""), getString("type", "story"), getString("sort", "byPopularity"),
                getString("period", "all"), getInt("page"), getBoolean("prefix"), getLong("start"), getLong("end"))
        }
    }
    private val range get() = if (period == "custom") "$start-$end" else period
    val key get() = "search:$type:$sort:$range:" + (if (prefix) "1:" else "0:") + "$page:" + query.trim()
    val path get() = "/?dateRange=$period&page=$page&prefix=$prefix&query=" + Uri.encode(query.trim()) +
        "&sort=$sort&type=$type" + if (period == "custom") "&dateStart=$start&dateEnd=$end" else ""
}

@Composable
fun Tabs(reader: Reader) {
    Divider()
    Row(Modifier.fillMaxWidth().background(card),
        horizontalArrangement = Arrangement.SpaceEvenly) {
        for ((title, target) in listOf("Home" to reader.home, "Search" to "@search", "Saved" to "@saved", "Me" to "@me")) {
            val chosen = reader.path == target
            val tint = if (chosen) accent else muted
            Column(Modifier.heightIn(min = 64.dp).weight(1f).semantics { selected = chosen }
                .clickable(role = Role.Tab) { reader.tab(target) },
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                Symbol(title, tint)
                Spacer(Modifier.height(4.dp))
                Label(title, size = 11, color = tint, weight = if (chosen) androidx.compose.ui.text.font.FontWeight.Bold
                    else androidx.compose.ui.text.font.FontWeight.Normal)
            }
        }
    }
}

@Composable
fun Input(value: String, hint: String, modifier: Modifier = Modifier,
          submit: (() -> Unit)? = null, change: (String) -> Unit) {
    BasicTextField(value, change, modifier.background(surface, RoundedCornerShape(12.dp))
        .heightIn(min = 48.dp).padding(12.dp).semantics { contentDescription = hint },
        singleLine = true, textStyle = TextStyle(color = ink, fontSize = 16.sp), cursorBrush = SolidColor(accent),
        keyboardOptions = KeyboardOptions(imeAction = if (submit == null) ImeAction.Done else ImeAction.Search),
        keyboardActions = KeyboardActions(onSearch = { submit?.invoke() }),
        decorationBox = { edit -> Box { if (value.isEmpty()) Label(hint, color = muted); edit() } })
}

@Composable
fun SearchHeader(reader: Reader) {
    val request = reader.search
    var draft by remember { mutableStateOf(request.query) }
    var filter by remember { mutableStateOf("") }
    val focus = LocalFocusManager.current
    val field = remember { FocusRequester() }
    val initialFocus = remember { reader.focusSearch }
    LaunchedEffect(reader.focusSearch) {
        if (reader.focusSearch != initialFocus) field.requestFocus()
    }
    LaunchedEffect(draft) {
        if (draft.trim() != reader.search.query) {
            delay(320)
            // IME Search may already have submitted this exact query during the delay.
            if (draft.trim() != reader.search.query) {
                reader.searchFor(reader.search.copy(query = draft.trim(), page = 0, prefix = true))
            }
        }
    }
    Column(Modifier.padding(horizontal = 16.dp)) {
        Input(draft, "Search Hacker News", Modifier.fillMaxWidth().focusRequester(field), submit = {
            focus.clearFocus()
            reader.searchFor(request.copy(query = draft.trim(), page = 0, prefix = false))
        }) { draft = it.take(200) }
        Row(Modifier.horizontalScroll(rememberScrollState())) {
            Control(types.getValue(request.type) + " ▾") { filter = "Type" }
            Control(sorts.getValue(request.sort) + " ▾") { filter = "Sort" }
            Control(dates.getValue(request.period) + " ▾") { filter = "Period" }
        }
    }
    if (filter.isNotEmpty()) Dialog({ filter = "" }) {
        Column(Modifier.background(card, RoundedCornerShape(16.dp)).verticalScroll(rememberScrollState()).padding(16.dp)) {
            Label(filter, size = 18)
            if (filter == "Custom range") {
                val zone = ZoneId.systemDefault()
                val custom = request.period == "custom" && request.end > request.start
                fun day(seconds: Long) = Instant.ofEpochSecond(seconds).atZone(zone).toLocalDate()
                var from by remember { mutableStateOf((if (custom) day(request.start) else LocalDate.now().minusDays(7)).toString()) }
                var to by remember { mutableStateOf((if (custom) day(request.end).minusDays(1) else LocalDate.now()).toString()) }
                var invalid by remember { mutableStateOf(false) }
                Input(from, "From (YYYY-MM-DD)") { from = it.take(10) }
                Input(to, "Through (YYYY-MM-DD)") { to = it.take(10) }
                if (invalid) Label("Enter a valid date range", color = accent)
                Control("Apply") {
                    val start = runCatching { LocalDate.parse(from).atStartOfDay(zone).toEpochSecond() }.getOrNull()
                    val end = runCatching { LocalDate.parse(to).plusDays(1).atStartOfDay(zone).toEpochSecond() }.getOrNull()
                    invalid = start == null || end == null || start < 0 || end <= start || end > 253402300799L
                    if (!invalid) {
                        reader.searchFor(request.copy(period = "custom", start = start!!, end = end!!, page = 0))
                        filter = ""
                    }
                }
            } else {
                val options = when (filter) { "Type" -> types; "Sort" -> sorts; else -> dates }
                for ((id, label) in options) Control(label) {
                    if (id == "custom") filter = "Custom range"
                    else {
                        reader.searchFor(when (filter) {
                            "Type" -> request.copy(type = id, page = 0)
                            "Sort" -> request.copy(sort = id, page = 0)
                            else -> request.copy(period = id, page = 0)
                        })
                        filter = ""
                    }
                }
            }
        }
    }
}

@Composable
fun SearchPages(reader: Reader) {
    val query = reader.search
    val page = query.page
    val count = reader.results?.optInt("pages") ?: 0
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), verticalAlignment = Alignment.CenterVertically) {
        if (page > 0) Control("Previous") { reader.searchFor(query.copy(page = page - 1), true) }
        for (index in maxOf(0, page - 2)..minOf(count - 1, page + 2)) {
            if (index == page) Label((index + 1).toString(), color = accent)
            else Control((index + 1).toString()) { reader.searchFor(query.copy(page = index), true) }
        }
        if (page + 1 < count || reader.results?.optJSONObject("more") != null)
            Control("Next") { reader.searchFor(query.copy(page = page + 1), true) }
    }
}