package applet

import android.app.Activity
import android.content.SharedPreferences
import androidx.compose.ui.platform.LocalContext
import computer.nirvana.moksha.runtime.DebugControls
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*

private val light = Palette(false, 0xfff8f6f2, 0xffffffff, 0xffefece6, 0xff1c1b18, 0xff656159, 0xffe8e2d7, 0xffc53f05)
private val solar = Palette(false, 0xfffdf6e3, 0xfffffbf0, 0xffeee8d5, 0xff073642, 0xff4f666d, 0xffe0d9c3, 0xffb5410f)
private val night = Palette(true, 0xff002b36, 0xff073642, 0xff0b3d4a, 0xffeee8d5, 0xff9fadad, 0xff164855, 0xfff08a55)
private val black = Palette(true, 0xff000000, 0xff000000, 0xff1c1d21, 0xfff3f4f6, 0xffa3a7b0, 0xff2a2c31, 0xffff6600)
private val dim = Palette(true, 0xff18212b, 0xff1d2935, 0xff304052, 0xffeff3f7, 0xffb6c3d0, 0xff394b5b, 0xffff8955)
internal val readingScale = staticCompositionLocalOf { 1f }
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
    SideEffect { reader.look = palette }
    Themed(palette) { CompositionLocalProvider(readingScale provides scale) { News(reader, settings) } }
}

/** A small picture of the theme, so the choice needs no trial. */
@Composable
private fun Swatch(name: String, preview: Palette, chosen: Boolean, modifier: Modifier, choose: () -> Unit) {
    val edge by animateColorAsState(if (chosen) accent else line, Motion.quick())
    val shape = RoundedCornerShape(16.dp)
    Column(modifier.clip(shape).background(preview.card).border(if (chosen) 2.dp else 1.dp, edge, shape)
        .selectable(chosen, role = Role.RadioButton, onClick = choose).padding(14.dp), Arrangement.spacedBy(7.dp)) {
        Spacer(Modifier.size(46.dp, 6.dp).background(preview.muted, CircleShape))
        Spacer(Modifier.fillMaxWidth(.9f).height(8.dp).background(preview.ink, CircleShape))
        Spacer(Modifier.fillMaxWidth(.6f).height(8.dp).background(preview.ink, CircleShape))
        Row(Modifier.padding(top = 6.dp).heightIn(min = 22.dp), verticalAlignment = Alignment.CenterVertically) {
            Label(name, Modifier.weight(1f), 14, preview.ink, FontWeight.Medium, 1)
            if (chosen) Symbol("Check", preview.accent, 18)
            else Spacer(Modifier.size(10.dp).background(preview.accent, CircleShape))
        }
    }
}

@Composable
fun Personal(reader: Reader, settings: Appearance, end: Dp) {
    Column(Modifier.fillMaxSize().verticalScroll(if (reader.path == "@me") reader.personalScroll else rememberScrollState())
        .padding(start = Gutter, end = Gutter, top = 12.dp, bottom = 24.dp + end), Arrangement.spacedBy(24.dp)) {
        if (reader.path == "@settings") Settings(settings) else Account(reader)
    }
}

// Published 0.11.0 draws a launcher. Newer builds let the applet open the menu itself.
internal val shortcutMenu = try {
    DebugControls::class.java.getMethod("showSettings", Activity::class.java)
} catch (_: NoSuchMethodException) {
    null
}

@Composable
private fun Settings(settings: Appearance) {
    val dark = isSystemInDarkTheme()
    val previews = listOf("Light" to light,
        "Solarized" to if (settings.mode == "Dark" || settings.mode == "Auto" && dark) night else solar,
        "Lights out" to black, "Dimmed" to dim)
    Column {
        Heading("Theme")
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            for (pair in previews.chunked(2)) Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                for ((name, preview) in pair) Swatch(name, preview, name == settings.theme, Modifier.weight(1f)) {
                    settings.theme = name
                    settings.persist()
                }
            }
        }
        AnimatedVisibility(settings.theme == "Solarized", enter = expandVertically(Motion.quick()) + fadeIn(Motion.quick()),
            exit = shrinkVertically(Motion.quick()) + fadeOut(Motion.quick())) {
            Column(Modifier.padding(top = 24.dp)) {
                Heading("Solarized appearance")
                Segments(listOf("Auto", "Light", "Dark"), settings.mode) { settings.mode = it; settings.persist() }
            }
        }
    }
    val activity = LocalContext.current as? Activity
    if (shortcutMenu != null && activity != null) {
        Group("Accessibility") {
            Entry("App shortcuts", symbol = "Settings", arrow = true) {
                shortcutMenu.invoke(null, activity)
            }
        }
    }
    Column {
        Heading("Reading size")
        Segments(listOf("Small", "Default", "Large"), settings.size) { settings.size = it; settings.persist() }
        val scale = readingScale.current
        Box(Modifier.padding(top = 12.dp).fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(card)
            .border(1.dp, line, RoundedCornerShape(16.dp)).padding(16.dp).animateContentSize(Motion.quick())) {
            BasicText("Comments and posts use this size. Titles and menus stay the same.",
                style = TextStyle(color = ink, fontSize = (16 * scale).sp, lineHeight = (24 * scale).sp))
        }
    }
}

@Composable
private fun Account(reader: Reader) {
    val name = reader.account
    when {
        name.isNotBlank() -> Group {
            Row(Modifier.fillMaxWidth().clickable(role = Role.Button, onClickLabel = "Profile") { reader.user(name) }.padding(Gutter),
                verticalAlignment = Alignment.CenterVertically) {
                Portrait(name)
                Column(Modifier.weight(1f).padding(horizontal = 14.dp)) {
                    Label(name, size = 20, weight = FontWeight.Bold, lines = 1)
                    Label("View your profile", size = 14, color = muted)
                }
                Symbol("Next", muted, 16)
            }
        }
        reader.signedOut || reader.accountUnavailable -> Group {
            Column(Modifier.padding(Gutter)) {
                Label(if (reader.signedOut) "Not signed in" else "Account not checked", size = 19, weight = FontWeight.Bold)
                Label("Sign in with Hacker News to vote, comment, post and see your lists.", Modifier.padding(top = 4.dp, bottom = 16.dp), color = muted)
                Action("Sign in", Modifier.fillMaxWidth(), Tone.MAIN, "Enter") { reader.site("/login?goto=news") }
            }
        }
        else -> Group {
            Loading(Modifier.padding(Gutter)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    BoneShape(56.dp, 56.dp, shape = CircleShape)
                    Column(Modifier.padding(start = 14.dp)) { Bone(.5f, size = 20); Bone(.7f, size = 14) }
                }
            }
        }
    }
    if (name.isNotBlank()) Group("On Hacker News") {
        for ((label, symbol, route) in listOf(Triple("My submissions", "Post", "submitted"), Triple("My comments", "Discussion", "threads"),
            Triple("HN favorites", "Favorite", "favorites"), Triple("Upvoted", "Vote", "upvoted"), Triple("Hidden", "Hide", "hidden")))
            Entry(label, symbol = symbol, arrow = true) { reader.open("/$route?id=$name") }
    }
    Group("On this device") {
        Entry("Saved stories", symbol = "Saved", arrow = true) { reader.tab("@saved") }
        Entry("Settings", "Theme and reading size", "Settings", arrow = true) { reader.open("@settings") }
    }
    Group("About Hacker News") {
        Entry("Guidelines", symbol = "Guide", arrow = true) { reader.open("/newsguidelines.html") }
        Entry("FAQ", symbol = "Help", arrow = true) { reader.open("/newsfaq.html") }
    }
    if (name.isNotBlank()) Group {
        Entry("Sign out", symbol = "Exit", tint = accent) { reader.actions.ask("Sign out", "signOut", "session") }
    }
}
