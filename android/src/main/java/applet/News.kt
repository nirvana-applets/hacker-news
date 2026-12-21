package applet

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import androidx.compose.ui.window.Dialog
import kotlinx.coroutines.delay
import org.json.JSONObject

private val paper = Color(0xfff8f6f2)
private val card = Color.White
private val ink = Color(0xff1c1b18)
private val muted = Color(0xff656159)
private val surface = Color(0xffefece6)
private val line = Color(0xffe8e2d7)
private val accent = Color(0xffc53f05)

@Composable
fun Label(text: String, modifier: Modifier = Modifier, size: Int = 15, color: Color = ink, weight: FontWeight = FontWeight.Normal) {
    BasicText(text, modifier, style = TextStyle(color = color, fontSize = size.sp,
        lineHeight = (size * 1.3f).sp, fontWeight = weight))
}

@Composable
fun Control(text: String, description: String = text, action: () -> Unit) {
    Box(Modifier.sizeIn(minWidth = 48.dp, minHeight = 48.dp)
        .clickable(role = Role.Button, onClick = action)
        .semantics { contentDescription = description }.padding(horizontal = 8.dp),
        contentAlignment = Alignment.Center) {
        Label(text, size = if (text == description) 15 else 23, color = ink, weight = FontWeight.Medium)
    }
}

@Composable
fun News(reader: Reader) {
    Column(Modifier.fillMaxSize().background(paper).safeDrawingPadding()) {
        Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(start = 12.dp, end = 96.dp),
            verticalAlignment = Alignment.CenterVertically) {
            if (reader.pushed) Control("‹", "Back") { reader.back() }
            else Box(Modifier.size(30.dp).background(Color(0xffc2410c), RoundedCornerShape(8.dp)),
                contentAlignment = Alignment.Center) { Label("Y", size = 18, color = Color.White, weight = FontWeight.Bold) }
            Label(reader.chosen?.title ?: "Hacker News", size = 22, weight = FontWeight.Bold,
                modifier = Modifier.weight(1f).padding(start = 10.dp).semantics { heading() })
            Control("+", "Post") { reader.site("/submit") }
            Control("⋯", "Feed options") { reader.options = true }
        }
        if (!reader.pushed) LazyRow(contentPadding = PaddingValues(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(7.dp)) {
            items(feeds, key = { it.path }) { feed ->
                val active = reader.chosen == feed
                Box(Modifier.heightIn(min = 48.dp).semantics { selected = active }
                    .clickable(role = Role.Tab) { if (!active) reader.open(feed.path, false) }
                    .padding(vertical = 6.dp).background(if (active) ink else surface, RoundedCornerShape(24.dp))
                    .padding(horizontal = 15.dp, vertical = 8.dp), contentAlignment = Alignment.Center) {
                    Label(feed.label, size = 14, color = if (active) card else ink,
                        weight = if (active) FontWeight.Bold else FontWeight.Medium)
                }
            }
        }
        Divider()
        key(reader.path) {
            LazyColumn(Modifier.weight(1f).fillMaxWidth().background(card)) {
                val rows = reader.rows
                if (reader.failure.isNotEmpty()) item {
                    Column(Modifier.padding(16.dp)) {
                        Label(reader.failure)
                        Control("Retry") { reader.open(reader.path, false) }
                        Control("View website ↗") { reader.site() }
                    }
                } else if (rows == null) item { Loading() }
                else if (rows.isEmpty()) item { Label("Nothing here yet", modifier = Modifier.padding(20.dp)) }
                else items(rows, key = { it.getString("id") }) { Story(it, reader) }
                if (reader.more.isNotEmpty()) item { Control("More") { reader.open(reader.more) } }
            }
        }
    }
    if (reader.options) Dialog({ reader.options = false }) {
        Column(Modifier.fillMaxWidth().background(card, RoundedCornerShape(18.dp)).padding(16.dp)) {
            Label("Feed options", size = 18, weight = FontWeight.Bold)
            Control("Refresh") { reader.open(reader.path, false) }
            Control("View website ↗") { reader.options = false; reader.site() }
        }
    }
}

@Composable
private fun Divider() = Spacer(Modifier.fillMaxWidth().height(1.dp).background(line))

@Composable
private fun Loading() {
    var visible by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { delay(120); visible = true }
    if (visible) Column(Modifier.fillMaxWidth().padding(16.dp).semantics { contentDescription = "Loading" }) {
        repeat(9) {
            Spacer(Modifier.fillMaxWidth(.86f).height(16.dp).background(surface))
            Spacer(Modifier.height(9.dp))
            Spacer(Modifier.fillMaxWidth(.6f).height(12.dp).background(surface))
            Spacer(Modifier.height(32.dp))
        }
    }
}

@Composable
private fun Story(row: JSONObject, reader: Reader) {
    val id = row.text("id")
    val open = { if (id.matches(Regex("[0-9]+"))) reader.site("/item?id=" + id) }
    Row(Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = open).height(IntrinsicSize.Min)) {
        Box(Modifier.width(44.dp).padding(top = 10.dp, end = 10.dp), contentAlignment = Alignment.TopEnd) {
            Label(row.text("rank"), size = 13, color = muted)
        }
        Column(Modifier.weight(1f).padding(top = 10.dp, end = 10.dp, bottom = 6.dp)) {
            val parts = row.optJSONArray("parts")
            val title = if (parts == null) row.text("title") else
                (0 until parts.length()).joinToString("") { parts.getJSONObject(it).text("text") }
            Label(title, size = 15, color = ink, weight = FontWeight.Medium)
            val facts = listOf("score", "submitter", "author", "age", "domain")
                .map(row::text).filter(String::isNotBlank).joinToString("  ·  ")
            Label(facts, size = 13, color = muted, modifier = Modifier.padding(vertical = 8.dp))
        }
        if (row.text("comments").isNotBlank()) {
            Spacer(Modifier.padding(vertical = 9.dp).fillMaxHeight().width(1.dp).background(line))
            Column(Modifier.width(54.dp).fillMaxHeight().clickable(role = Role.Button, onClick = open)
                .semantics { contentDescription = row.text("comments") },
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                Label("▢", size = 18, color = muted)
                Label(row.text("comments").substringBefore(" ").toIntOrNull()?.toString() ?: "0", size = 12, color = muted, weight = FontWeight.Bold)
            }
        }
    }
    Divider()
}
