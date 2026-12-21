package applet

import android.content.SharedPreferences
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

internal class Palette(val dark: Boolean, canvas: Long, background: Long, chip: Long,
                       text: Long, meta: Long, border: Long, highlight: Long) {
    val paper = Color(canvas)
    val card = Color(background)
    val surface = Color(chip)
    val ink = Color(text)
    val muted = Color(meta)
    val line = Color(border)
    val accent = Color(highlight)
}

private val light = Palette(false, 0xfff8f6f2, 0xffffffff, 0xffefece6, 0xff1c1b18, 0xff656159, 0xffe8e2d7, 0xffc53f05)
private val solar = Palette(false, 0xfffdf6e3, 0xfffffbf0, 0xffeee8d5, 0xff073642, 0xff4f666d, 0xffe0d9c3, 0xffb5410f)
private val night = Palette(true, 0xff002b36, 0xff073642, 0xff0b3d4a, 0xffeee8d5, 0xff9fadad, 0xff164855, 0xfff08a55)
private val black = Palette(true, 0xff000000, 0xff000000, 0xff1c1d21, 0xfff3f4f6, 0xffa3a7b0, 0xff2a2c31, 0xffff6600)
private val dim = Palette(true, 0xff18212b, 0xff1d2935, 0xff304052, 0xffeff3f7, 0xffb6c3d0, 0xff394b5b, 0xffff8955)
private val colors = staticCompositionLocalOf { light }
internal val readingScale = staticCompositionLocalOf { 1f }
internal val paper: Color @Composable get() = colors.current.paper
internal val card: Color @Composable get() = colors.current.card
internal val surface: Color @Composable get() = colors.current.surface
internal val ink: Color @Composable get() = colors.current.ink
internal val muted: Color @Composable get() = colors.current.muted
internal val line: Color @Composable get() = colors.current.line
internal val accent: Color @Composable get() = colors.current.accent

class Appearance(private val prefs: SharedPreferences) {
    var theme by mutableStateOf(prefs.getString("theme", "Light") ?: "Light")
    var mode by mutableStateOf(prefs.getString("mode", "Auto") ?: "Auto")
    var size by mutableStateOf(prefs.getString("size", "Default") ?: "Default")
    fun persist() {
        prefs.edit().putString("theme", theme).putString("mode", mode).putString("size", size).apply()
    }
    internal fun palette(dark: Boolean) = when (theme) {
        "Solarized" -> if (mode == "Dark" || mode == "Auto" && dark) night else solar
        "Lights out" -> black
        "Dimmed" -> dim
        else -> light
    }
}

@Composable
internal fun ComponentActivity.ThemedNews(reader: Reader, settings: Appearance) {
    val palette = settings.palette(isSystemInDarkTheme())
    val scale = when (settings.size) { "Large" -> 1.2f; "Small" -> 0.9f; else -> 1f }
    LaunchedEffect(palette) {
        val bars = if (palette.dark) SystemBarStyle.dark(0) else SystemBarStyle.light(0, 0)
        enableEdgeToEdge(bars, bars)
    }
    CompositionLocalProvider(colors provides palette, readingScale provides scale) { News(reader, settings) }
}

@Composable
private fun Options(labels: List<String>, current: String, choose: (String) -> Unit) {
    FlowRow {
        for (label in labels) {
            val active = current == label
            Label(label, Modifier.heightIn(min = 48.dp).semantics { selected = active }
                .clickable(role = Role.RadioButton) { choose(label) }
                .background(if (active) ink else surface, RoundedCornerShape(18.dp)).padding(12.dp),
                color = if (active) card else ink)
        }
    }
}

@Composable
fun Personal(reader: Reader, settings: Appearance) {
    Column(Modifier.fillMaxSize().verticalScroll(if (reader.path == "@me") reader.personalScroll else rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (reader.path == "@settings") {
            Label("Theme", weight = FontWeight.Bold)
            for ((name, preview) in listOf("Light" to light, "Solarized" to settings.run {
                if (mode == "Dark" || mode == "Auto" && isSystemInDarkTheme()) night else solar
            }, "Lights out" to black, "Dimmed" to dim)) {
                val chosen = name == settings.theme
                Row(Modifier.fillMaxWidth().background(preview.card, RoundedCornerShape(12.dp))
                    .semantics { selected = chosen }.clickable(role = Role.RadioButton) {
                        settings.theme = name
                        settings.persist()
                    }.padding(18.dp)) {
                    Label(name, Modifier.weight(1f), 17, preview.ink, FontWeight.Bold)
                    Label(if (chosen) "✓" else "Aa", color = preview.accent)
                }
            }
            if (settings.theme == "Solarized") {
                Label("Appearance", weight = FontWeight.Bold)
                Options(listOf("Auto", "Light", "Dark"), settings.mode) { settings.mode = it; settings.persist() }
            }
            Label("Reading size", weight = FontWeight.Bold)
            Options(listOf("Small", "Default", "Large"), settings.size) { settings.size = it; settings.persist() }
            return@Column
        }
        val name = reader.account
        if (name.isBlank()) {
            Label(if (reader.signedOut) "Not signed in" else "Checking account…", size = 19, weight = FontWeight.Bold)
            Label("Sign in with Hacker News to vote, comment, post and see your lists.", color = muted)
            Control("Sign in") { reader.site("/login?goto=news") }
        } else {
            Label(name, size = 20, weight = FontWeight.Bold)
            Control("Sign out") { reader.actions.ask("Sign out", "signOut", "session") }
            Control("Profile") { reader.user(name) }
            for ((label, route) in listOf("My submissions" to "submitted", "My comments" to "threads",
                "HN favorites" to "favorites", "Upvoted" to "upvoted", "Hidden" to "hidden")) {
                Control(label) { reader.open("/$route?id=$name") }
            }
        }
        Divider()
        Control("Saved stories") { reader.tab("@saved") }
        Control("Settings") { reader.open("@settings") }
        Divider()
        Control("Guidelines") { reader.open("/newsguidelines.html") }
        Control("FAQ") { reader.open("/newsfaq.html") }
    }
}
