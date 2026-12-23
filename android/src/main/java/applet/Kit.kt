package applet

import android.view.accessibility.AccessibilityManager
import android.os.Build
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.interaction.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.*
import androidx.compose.runtime.*
import androidx.compose.ui.AbsoluteAlignment
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.*
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.*
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.nestedscroll.*
import androidx.compose.ui.input.pointer.*
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.node.*
import androidx.compose.ui.platform.*
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// The applet's shared pieces: colours, spacing, motion, controls and loading shapes.
// Screens arrange these. They do not draw their own buttons, rows, sheets or placeholders.

class Palette(val dark: Boolean, canvas: Long, background: Long, chip: Long,
              text: Long, meta: Long, border: Long, highlight: Long) {
    val paper = Color(canvas)
    val card = Color(background)
    val surface = Color(chip)
    val ink = Color(text)
    val muted = Color(meta)
    val line = Color(border)
    val accent = Color(highlight)
    val onAccent = if (dark) Color(0xff1b0d04) else Color.White
}

private val palettes = staticCompositionLocalOf { Palette(false, 0xfff8f6f2, 0xffffffff, 0xffefece6, 0xff1c1b18, 0xff656159, 0xffe8e2d7, 0xffc53f05) }
internal val paper: Color @Composable get() = palettes.current.paper
internal val card: Color @Composable get() = palettes.current.card
internal val surface: Color @Composable get() = palettes.current.surface
internal val ink: Color @Composable get() = palettes.current.ink
internal val muted: Color @Composable get() = palettes.current.muted
internal val line: Color @Composable get() = palettes.current.line
internal val accent: Color @Composable get() = palettes.current.accent
internal val onAccent: Color @Composable get() = palettes.current.onAccent

@Composable
fun Themed(palette: Palette, content: @Composable () -> Unit) =
    CompositionLocalProvider(palettes provides palette, LocalIndication provides Press, content = content)

/** Every screen edge, and the space between groups. */
internal val Gutter = 16.dp

internal object Motion {
    val ease = CubicBezierEasing(.2f, 0f, 0f, 1f)
    fun <T> quick(): TweenSpec<T> = tween(180, easing = ease)
    fun <T> page(): TweenSpec<T> = tween(320, easing = ease)
}

// ---- Press feedback -------------------------------------------------------

/** A soft tint that fades in on press and focus. Clip the target before making it clickable. */
private object Press : IndicationNodeFactory {
    override fun create(interactionSource: InteractionSource): DelegatableNode = PressNode(interactionSource)
    override fun equals(other: Any?) = other === this
    override fun hashCode() = 1
}

private class PressNode(private val source: InteractionSource) : Modifier.Node(), DrawModifierNode, CompositionLocalConsumerModifierNode {
    private val level = Animatable(0f)
    override fun onAttach() {
        coroutineScope.launch {
            val held = mutableSetOf<Interaction>()
            source.interactions.collect { event ->
                when (event) {
                    is PressInteraction.Press -> held.add(event)
                    is PressInteraction.Release -> held.remove(event.press)
                    is PressInteraction.Cancel -> held.remove(event.press)
                    is FocusInteraction.Focus -> held.add(event)
                    is FocusInteraction.Unfocus -> held.remove(event.focus)
                }
                val target = if (held.isEmpty()) 0f else 1f
                launch { level.animateTo(target, tween(if (target > 0) 60 else 220)) }
            }
        }
    }
    override fun ContentDrawScope.draw() {
        drawContent()
        if (level.value > 0f) drawRect(currentValueOf(palettes).ink, alpha = .09f * level.value)
    }
}

// ---- Text and icons -------------------------------------------------------

@Composable
fun Label(text: String, modifier: Modifier = Modifier, size: Int = 15, color: Color = ink,
          weight: FontWeight = FontWeight.Normal, lines: Int = Int.MAX_VALUE, align: TextAlign = TextAlign.Unspecified) {
    BasicText(text, modifier, maxLines = lines, overflow = TextOverflow.Ellipsis, style = TextStyle(color = color,
        fontSize = size.sp, lineHeight = (size * 1.35f).sp, fontWeight = weight, textAlign = align))
}

private const val ring = "M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18Z"
private val shapes = mapOf(
    "Home" to "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z",
    "Search" to "M10.5 18a7.5 7.5 0 1 0 0-15a7.5 7.5 0 0 0 0 15ZM16 16l5 5",
    "Saved" to "M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1Z",
    "Me" to "M12 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8ZM4 21c.6-4.5 3.8-6.5 8-6.5s7.4 2 8 6.5",
    "Discussion" to "M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4-1-1V6a2 2 0 0 1 2-2Z",
    "Post" to "M12 5v14M5 12h14",
    "Options" to "M3 7h10.5M18.5 7H21M3 17h2.5M10.5 17H21M16 9.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5ZM8 19.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5Z",
    "Back" to "M20 12H4M11 5l-7 7 7 7",
    "Next" to "M9 5l7 7-7 7",
    "Down" to "M6 9l6 6 6-6",
    "Up" to "M6 15l6-6 6 6",
    "Check" to "M5 12.5l4.5 4.5L19 7.5",
    "Close" to "M6 6l12 12M18 6 6 18",
    "Vote" to "M12 5l8 13H4Z",
    "Share" to "M12 15V3M8 7l4-4 4 4M5 12v8h14v-8",
    "Copy" to "M9 9h11v11H9ZM15 9V4H4v11h5",
    "Website" to "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
    "Reply" to "M9 6 4 11l5 5M4 11h10a6 6 0 0 1 6 6v2",
    "More" to "M5 12h.01M12 12h.01M19 12h.01",
    "Settings" to "M6 4v7M6 17v3M12 4v1M12 11v9M18 4v9M18 19v1M6 17a3 3 0 1 0 0-6a3 3 0 0 0 0 6ZM12 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6ZM18 19a3 3 0 1 0 0-6a3 3 0 0 0 0 6Z",
    "Folder" to "M3 6a1 1 0 0 1 1-1h5l2.5 3H20a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z",
    "Refresh" to "M20 12a8 8 0 1 1-2.3-5.7M20 3v4.5h-4.5",
    "Info" to ring + "M12 11v5M12 7.8v.01",
    "Help" to ring + "M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8M12 16.8v.01",
    "Clock" to ring + "M12 7v5l3 2",
    "Guide" to "M6 3h8l4 4v14H6ZM14 3v4h4M9 12h6M9 16h6",
    "Hide" to "M4 4l16 16M9.9 5.4A9.6 9.6 0 0 1 12 5.2c5 0 8.3 4 9.5 6.8a13 13 0 0 1-2.8 3.8M6.2 7.6A13.4 13.4 0 0 0 2.5 12c1.2 2.8 4.5 6.8 9.5 6.8 1.5 0 2.9-.4 4.1-1",
    "Flag" to "M5 21V4M5 4h12l-2.5 4L17 12H5",
    "Favorite" to "M12 20S4 15 4 9a4 4 0 0 1 8-1.2A4 4 0 0 1 20 9c0 6-8 11-8 11Z",
    "Exit" to "M14 4H5v16h9M10 12h11M17 8l4 4-4 4",
    "Enter" to "M10 4h9v16h-9M3 12h11M10 8l4 4-4 4",
    "Delete" to "M4 6h16M9 6V4h6v2M6.5 6l1 14h9l1-14",
    "Edit" to "M4 20l1-4L16 5l3 3L8 19Z",
    "Text" to "M4 7V5h10v2M9 5v14M7 19h4M14 13v-1h7v1M17.5 12v7",
)

@Composable
fun Symbol(name: String, color: Color, size: Int = 20, filled: Boolean = false) {
    val path = remember(name) { PathParser().parsePathString(shapes.getValue(name)).toPath() }
    Canvas(Modifier.size(size.dp)) {
        scale(this.size.width / 24f, Offset.Zero) {
            if (filled) drawPath(path, color)
            drawPath(path, color, style = Stroke(if (name == "More") 3f else 1.9f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
}

// ---- Controls -------------------------------------------------------------

enum class Tone { MAIN, SOFT, PLAIN, DANGER }

/** One button for every action with words. MAIN is the one next step on a screen. */
@Composable
fun Action(text: String, modifier: Modifier = Modifier, tone: Tone = Tone.SOFT, symbol: String? = null,
           enabled: Boolean = true, description: String = text, action: () -> Unit) {
    val fill by animateColorAsState(when (tone) { Tone.MAIN -> accent; Tone.PLAIN -> Color.Transparent; else -> surface }, Motion.quick())
    val tint = when (tone) { Tone.MAIN -> onAccent; Tone.PLAIN -> accent; Tone.DANGER -> accent; else -> ink }
    Row(modifier.graphicsLayer { alpha = if (enabled) 1f else .45f }
        .defaultMinSize(minWidth = 48.dp, minHeight = 48.dp).clip(RoundedCornerShape(14.dp)).background(fill)
        .clickable(enabled = enabled, role = Role.Button, onClick = action)
        .semantics { if (description != text) contentDescription = description }
        .padding(horizontal = if (tone == Tone.PLAIN) 12.dp else 18.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically) {
        if (symbol != null) Symbol(symbol, tint, 18)
        Label(text, color = tint, weight = FontWeight.Medium, align = TextAlign.Center)
    }
}

@Composable
fun IconAction(symbol: String, description: String = symbol, color: Color = ink, filled: Boolean = false,
               enabled: Boolean = true, action: () -> Unit) {
    Box(Modifier.size(48.dp).padding(3.dp).clip(CircleShape).clickable(enabled = enabled, role = Role.Button, onClick = action)
        .semantics { contentDescription = description }, contentAlignment = Alignment.Center) {
        Symbol(symbol, color, 22, filled)
    }
}

@Composable
fun Chip(text: String, chosen: Boolean = false, menu: Boolean = false, role: Role = Role.Tab, action: () -> Unit) {
    val fill by animateColorAsState(if (chosen) ink else card, Motion.quick())
    val edge by animateColorAsState(if (chosen) ink else line, Motion.quick())
    val tint by animateColorAsState(if (chosen) card else ink, Motion.quick())
    val shape = CircleShape
    // The visible pill is 36 dp. The touch target around it is 48 dp.
    val source = remember { MutableInteractionSource() }
    Box(Modifier.heightIn(min = 48.dp).selectable(chosen, source, null, role = role, onClick = action),
        contentAlignment = Alignment.Center) {
        Row(Modifier.heightIn(min = 36.dp).clip(shape).background(fill).border(1.dp, edge, shape).indication(source, LocalIndication.current)
            .padding(start = 15.dp, end = if (menu) 10.dp else 15.dp), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Label(text, size = 14, color = tint, weight = FontWeight.Medium, lines = 1)
            if (menu) Symbol("Down", tint, 14)
        }
    }
}

/** A few exclusive choices of equal weight. The thumb slides to the chosen one. */
@Composable
fun Segments(labels: List<String>, current: String, choose: (String) -> Unit) {
    val index = labels.indexOf(current).coerceAtLeast(0)
    val place by animateFloatAsState(index.toFloat(), Motion.quick())
    // The raised part is lighter than its track in every theme, including pure black.
    val thumb = if (palettes.current.dark) ink.copy(alpha = .14f) else card
    val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(surface).drawBehind {
        val inset = 4.dp.toPx()
        val width = size.width / labels.size
        val x = if (rtl) size.width - width * (place + 1) else width * place
        drawRoundRect(thumb, Offset(x + inset, inset), Size(width - inset * 2, size.height - inset * 2),
            CornerRadius(10.dp.toPx()))
    }) {
        for (label in labels) Box(Modifier.weight(1f).heightIn(min = 48.dp).clip(RoundedCornerShape(14.dp))
            .selectable(label == current, role = Role.RadioButton) { choose(label) }, contentAlignment = Alignment.Center) {
            Label(label, size = 14, color = if (label == current) ink else muted,
                weight = if (label == current) FontWeight.Bold else FontWeight.Medium, align = TextAlign.Center)
        }
    }
}

@Composable
fun Input(value: String, hint: String, modifier: Modifier = Modifier, symbol: String? = null, error: Boolean = false,
          submit: (() -> Unit)? = null, change: (String) -> Unit) {
    var focused by remember { mutableStateOf(false) }
    val edge by animateColorAsState(if (error || focused) accent else line, Motion.quick())
    BasicTextField(value, change, modifier.onFocusChanged { focused = it.isFocused }.semantics { contentDescription = hint },
        singleLine = true, textStyle = TextStyle(color = ink, fontSize = 16.sp), cursorBrush = SolidColor(accent),
        keyboardOptions = KeyboardOptions(imeAction = if (submit == null) ImeAction.Done else ImeAction.Search),
        keyboardActions = if (submit == null) KeyboardActions.Default else KeyboardActions(onSearch = { submit() }),
        decorationBox = { edit ->
            Row(Modifier.clip(RoundedCornerShape(14.dp)).background(card).border(1.dp, edge, RoundedCornerShape(14.dp))
                .heightIn(min = 48.dp).padding(start = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                if (symbol != null) {
                    Symbol(symbol, muted, 18)
                    Spacer(Modifier.width(10.dp))
                }
                Box(Modifier.weight(1f)) {
                    if (value.isEmpty()) Label(hint, color = muted, size = 16, lines = 1)
                    edit()
                }
                if (value.isNotEmpty() && focused) IconAction("Close", "Clear $hint", muted) { change("") }
                else Spacer(Modifier.width(14.dp))
            }
        })
}

// ---- Groups and rows ------------------------------------------------------

@Composable
internal fun Divider(modifier: Modifier = Modifier) =
    Spacer(modifier.fillMaxWidth().height(with(LocalDensity.current) { 1.toDp() }).background(line))

@Composable
fun Heading(text: String, modifier: Modifier = Modifier) =
    Label(text, modifier.padding(start = 4.dp, bottom = 8.dp).semantics { heading() }, 13, muted, FontWeight.Bold)

/** Related rows in one card. */
@Composable
fun Group(title: String? = null, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(modifier.fillMaxWidth()) {
        if (title != null) Heading(title)
        val shape = RoundedCornerShape(18.dp)
        Column(Modifier.fillMaxWidth().clip(shape).background(card).border(1.dp, line, shape), content = content)
    }
}

/** One row: icon, words, then a value or an arrow. All rows share the same insets, so text lines up. */
@Composable
fun Entry(title: String, detail: String = "", symbol: String? = null, tint: Color = ink, chosen: Boolean? = null,
          arrow: Boolean = false, action: (() -> Unit)? = null) {
    val touch = when {
        action == null -> Modifier
        chosen != null -> Modifier.selectable(chosen, role = Role.RadioButton, onClick = action)
        else -> Modifier.clickable(role = Role.Button, onClick = action)
    }
    Row(touch.fillMaxWidth().heightIn(min = 54.dp).padding(horizontal = Gutter, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically) {
        if (symbol != null) {
            Symbol(symbol, if (tint == ink) muted else tint, 20)
            Spacer(Modifier.width(14.dp))
        }
        Column(Modifier.weight(1f)) {
            Label(title, size = 16, color = tint)
            if (detail.isNotEmpty()) Label(detail, Modifier.padding(top = 1.dp), 13, muted)
        }
        if (chosen == true) Symbol("Check", accent, 20)
        if (arrow) Symbol("Next", muted, 16)
    }
}

/** What a screen says when it has nothing to list, with the next step when there is one. */
@Composable
fun Empty(symbol: String, title: String, detail: String = "", actions: @Composable RowScope.() -> Unit = {}) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 32.dp, vertical = 48.dp).semantics { liveRegion = LiveRegionMode.Polite },
        horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(64.dp).background(surface, CircleShape), contentAlignment = Alignment.Center) { Symbol(symbol, muted, 28) }
        Label(title, Modifier.padding(top = 16.dp), 17, weight = FontWeight.Bold, align = TextAlign.Center)
        if (detail.isNotEmpty()) Label(detail, Modifier.padding(top = 6.dp), color = muted, align = TextAlign.Center)
        Row(Modifier.padding(top = 20.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), content = actions)
    }
}

/** A message with its next steps, inside a page. The steps sit beside a short message and below a long one. */
@Composable
fun Note(text: String, modifier: Modifier = Modifier, actions: @Composable RowScope.() -> Unit = {}) {
    Layout({
        Label(text, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, 14)
        FlowRow { actions() }
    }, modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(surface).animateContentSize(Motion.quick())
        .padding(start = 16.dp, end = 8.dp, top = 4.dp, bottom = 4.dp)) { (message, steps), space ->
        val loose = space.copy(minWidth = 0, minHeight = 0)
        val gap = 8.dp.roundToPx()
        val end = steps.measure(loose)
        val beside = message.maxIntrinsicWidth(Constraints.Infinity) + gap + end.width <= space.maxWidth
        val start = message.measure(loose.copy(maxWidth = space.maxWidth - gap - if (beside) end.width else 0))
        val height = if (beside) maxOf(start.height + gap * 2, end.height) else start.height + gap * (if (end.height > 0) 1 else 2) + end.height
        layout(space.maxWidth, height) {
            start.placeRelative(0, if (beside) (height - start.height) / 2 else gap)
            end.placeRelative(space.maxWidth - end.width, height - end.height)
        }
    }
}

/** A [Note] above the content. It opens and closes in place, so the page below slides instead of jumping. */
@Composable
fun Notice(shown: Boolean, text: String, actions: @Composable RowScope.() -> Unit = {}) {
    var last by remember { mutableStateOf(text) }
    if (shown) last = text
    AnimatedVisibility(shown, enter = expandVertically(Motion.quick()) + fadeIn(Motion.quick()),
        exit = shrinkVertically(Motion.quick()) + fadeOut(Motion.quick())) {
        Note(last, Modifier.padding(horizontal = Gutter, vertical = 6.dp), actions)
    }
}

/** Confirms something that already happened, over the page rather than in it, and leaves by itself. */
@Composable
fun <T : Any> Passing(value: T?, text: String, close: () -> Unit, offer: String, modifier: Modifier = Modifier, act: (T) -> Unit) {
    var last by remember { mutableStateOf(value) }
    if (value != null) last = value
    val context = LocalContext.current
    LaunchedEffect(value) {
        if (value == null) return@LaunchedEffect
        val manager = context.getSystemService(AccessibilityManager::class.java)
        delay(if (Build.VERSION.SDK_INT >= 29) manager.getRecommendedTimeoutMillis(4000,
            AccessibilityManager.FLAG_CONTENT_TEXT or AccessibilityManager.FLAG_CONTENT_CONTROLS).toLong() else 4000L)
        close()
    }
    AnimatedVisibility(value != null, modifier, slideInVertically(Motion.quick()) { it / 2 } + fadeIn(Motion.quick()),
        slideOutVertically(Motion.quick()) { it / 2 } + fadeOut(Motion.quick())) {
        Row(Modifier.fillMaxWidth().background(ink, RoundedCornerShape(16.dp)).semantics { liveRegion = LiveRegionMode.Polite }
            .padding(start = 16.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Label(text, Modifier.weight(1f), 15, paper, FontWeight.Medium)
            Box(Modifier.heightIn(min = 48.dp).clip(RoundedCornerShape(12.dp)).clickable(role = Role.Button) { last?.let(act) }
                .padding(horizontal = 12.dp), Alignment.Center) { Label(offer, size = 15, color = paper, weight = FontWeight.Bold) }
        }
    }
}

// ---- Sheets ---------------------------------------------------------------

/** A bottom sheet for menus and choices. It keeps the last value on screen while it slides away. */
@Composable
fun <T : Any> Sheet(value: T?, close: () -> Unit, content: @Composable ColumnScope.(T) -> Unit) {
    var last by remember { mutableStateOf<T?>(null) }
    val open = remember { Animatable(0f) }
    LaunchedEffect(value) {
        if (value != null) {
            last = value
            open.animateTo(1f, Motion.page())
        } else if (last != null) {
            open.animateTo(0f, tween(200, easing = Motion.ease))
            last = null
        }
    }
    val shown = value ?: last ?: return
    val dismiss by rememberUpdatedState(close)
    Dialog({ dismiss() }, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        val window = (LocalView.current.parent as? DialogWindowProvider)?.window
        SideEffect {
            window?.setDimAmount(0f)
            window?.setWindowAnimations(0)
        }
        val scope = rememberCoroutineScope()
        var height by remember { mutableIntStateOf(0) }
        Box(Modifier.fillMaxSize()) {
            Spacer(Modifier.fillMaxSize().drawBehind { drawRect(Color.Black, alpha = .5f * open.value) }
                .pointerInput(Unit) { detectTapGestures { dismiss() } })
            val shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)
            Column(Modifier.align(Alignment.BottomCenter).statusBarsPadding().padding(top = 24.dp).widthIn(max = 560.dp).fillMaxWidth()
                .onSizeChanged { height = it.height }
                .graphicsLayer { translationY = (1f - open.value) * size.height }
                // A lighter top edge keeps the sheet visible on a black page.
                .clip(shape).background(line).padding(top = 1.dp).clip(shape).background(card)
                .pointerInput(Unit) { detectTapGestures { } }
                .draggable(rememberDraggableState { delta ->
                    if (height > 0) scope.launch { open.snapTo((open.value - delta / height).coerceIn(0f, 1f)) }
                }, Orientation.Vertical, onDragStopped = { speed ->
                    if (speed > 900f || open.value < .7f) dismiss() else open.animateTo(1f, Motion.quick())
                }).navigationBarsPadding().imePadding().semantics { paneTitle = "Options" }) {
                Box(Modifier.align(Alignment.CenterHorizontally).padding(top = 10.dp, bottom = 6.dp).size(36.dp, 4.dp).background(line, CircleShape))
                Column(Modifier.weight(1f, false).verticalScroll(rememberScrollState()).padding(bottom = 12.dp)) { content(shown) }
            }
        }
    }
}

@Composable
fun SheetTitle(title: String, detail: String = "") {
    Column(Modifier.fillMaxWidth().padding(start = Gutter, end = Gutter, top = 6.dp, bottom = 10.dp)) {
        Label(title, Modifier.semantics { heading() }, 17, weight = FontWeight.Bold)
        if (detail.isNotEmpty()) Label(detail, Modifier.padding(top = 2.dp), 13, muted)
    }
}

// ---- Loading --------------------------------------------------------------

/** Placeholders belong in the app's first frame, and stay until its first content replaces them. */
internal var startingUp = true

/** Placeholders fade in after a moment, so a fast answer never flashes them, then breathe slowly. */
@Composable
fun Loading(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    val shown = remember { Animatable(if (startingUp) 1f else 0f) }
    LaunchedEffect(Unit) { delay(120); shown.animateTo(1f, tween(200)) }
    val pulse = rememberInfiniteTransition(label = "loading")
        .animateFloat(1f, .5f, infiniteRepeatable(tween(850, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "loading")
    Column(modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = "Loading" }
        .graphicsLayer { alpha = shown.value * pulse.value }, content = content)
}

/** A dimmed bar as tall as one line of text of [size], so content replaces it without moving anything. */
@Composable
fun Bone(width: Float, modifier: Modifier = Modifier, size: Int = 15) {
    val height = with(LocalDensity.current) { (size * 1.35f).sp.toDp() }
    Box(modifier.fillMaxWidth(width).height(height), contentAlignment = Alignment.CenterStart) {
        Spacer(Modifier.fillMaxWidth().height(height * .6f).background(line, RoundedCornerShape(5.dp)))
    }
}

@Composable
fun BoneShape(width: Dp, height: Dp, modifier: Modifier = Modifier, shape: Shape = RoundedCornerShape(12.dp)) =
    Spacer(modifier.size(width, height).background(line, shape))

/** A thin line for work that leaves the content in place. It always takes the same space. */
@Composable
fun Working(active: Boolean, modifier: Modifier = Modifier, rail: Boolean = true) {
    val shown = remember { Animatable(0f) }
    LaunchedEffect(active) {
        if (active) { delay(250); shown.animateTo(1f, tween(150)) } else shown.animateTo(0f, tween(200))
    }
    val color = accent
    val edge = if (rail) line else Color.Transparent
    Box(modifier.fillMaxWidth().height(2.dp).drawBehind { drawRect(edge, Offset(0f, size.height - 1f), Size(size.width, 1f)) }) {
        if (active || shown.value > 0f) {
            val x = rememberInfiniteTransition(label = "working")
                .animateFloat(-.4f, 1f, infiniteRepeatable(tween(1100, easing = LinearEasing)), label = "working")
            Spacer(Modifier.fillMaxSize().clipToBounds().semantics { if (active) contentDescription = "Refreshing" }.drawBehind {
                drawRect(color, Offset(size.width * x.value, 0f), Size(size.width * .4f, size.height), alpha = shown.value)
            })
        }
    }
}

/** Pull down past the threshold and let go to reload. The mark follows the finger, then turns until the reload ends. */
@Composable
fun Pull(refreshing: Boolean, modifier: Modifier = Modifier, reload: () -> Unit, content: @Composable () -> Unit) {
    val density = LocalDensity.current
    val threshold = with(density) { 84.dp.toPx() }
    val rest = with(density) { 56.dp.toPx() }
    val latest by rememberUpdatedState(reload)
    val scope = rememberCoroutineScope()
    val haptic = LocalHapticFeedback.current
    val place = remember { Animatable(0f) }
    var distance by remember { mutableFloatStateOf(0f) }
    var held by remember { mutableStateOf(false) }
    val connection = remember(threshold) {
        object : NestedScrollConnection {
            fun move(next: Float) {
                if (next >= threshold && distance < threshold) haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                distance = next
                scope.launch { place.snapTo((next * .6f).coerceAtMost(rest * 1.6f)) }
            }
            override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                if (source != NestedScrollSource.UserInput || available.y >= 0 || distance <= 0f) return Offset.Zero
                val used = maxOf(available.y, -distance)
                move(distance + used)
                return Offset(0f, used)
            }
            override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
                if (source != NestedScrollSource.UserInput || available.y <= 0) return Offset.Zero
                move(distance + available.y)
                return Offset(0f, available.y)
            }
            override suspend fun onPreFling(available: Velocity): Velocity {
                if (distance <= 0f) return Velocity.Zero
                val trigger = distance >= threshold
                distance = 0f
                if (trigger) { held = true; latest() } else scope.launch { place.animateTo(0f, Motion.quick()) }
                return available
            }
        }
    }
    LaunchedEffect(held, refreshing) {
        if (!held) return@LaunchedEffect
        place.animateTo(rest, Motion.quick())
        if (!refreshing) delay(450)
        if (!refreshing) {
            // Letting go of held restarts this effect, so the mark leaves in the outer scope.
            scope.launch { place.animateTo(0f, Motion.quick()) }
            held = false
        }
    }
    Box(modifier.nestedScroll(connection).clipToBounds()) {
        content()
        if (place.value > 0f || held) {
            val turn = if (held) rememberInfiniteTransition(label = "pull")
                .animateFloat(0f, 360f, infiniteRepeatable(tween(800, easing = LinearEasing)), label = "pull").value else 0f
            val mark = accent
            val edge = line
            Box(Modifier.align(Alignment.TopCenter).graphicsLayer {
                translationY = place.value - 40.dp.toPx()
                alpha = (place.value / rest).coerceIn(0f, 1f)
            }.size(36.dp).background(card, CircleShape).border(1.dp, edge, CircleShape).clearAndSetSemantics { }.drawBehind {
                val sweep = if (held) 250f else 300f * (distance / threshold).coerceIn(0f, 1f)
                val inset = 9.dp.toPx()
                drawArc(mark, turn - 90f, sweep, false, Offset(inset, inset), Size(size.width - inset * 2, size.height - inset * 2),
                    style = Stroke(2.2.dp.toPx(), cap = StrokeCap.Round))
            })
        }
    }
}

/** Rows that only show where newer ones will be. They answer to nothing. */
val LocalInert = staticCompositionLocalOf { false }

/** One long press for a whole row, wherever the finger lands. A control inside the row does not also act when it lifts. */
@Composable
fun Modifier.held(label: String, action: () -> Unit): Modifier {
    if (LocalInert.current) return this
    val haptic = LocalHapticFeedback.current
    val act by rememberUpdatedState(action)
    return semantics { onLongClick(label) { act(); true } }.pointerInput(Unit) {
        awaitEachGesture {
            val down = awaitFirstDown(false, PointerEventPass.Initial)
            val ended = withTimeoutOrNull(viewConfiguration.longPressTimeoutMillis) {
                do {
                    val event = awaitPointerEvent(PointerEventPass.Final)
                } while (event.changes.size == 1 && event.changes[0].let {
                    it.pressed && !(it.previousPressed && it.isConsumed) && (it.position - down.position).getDistance() < viewConfiguration.touchSlop })
            }
            if (ended == null) {
                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                act()
                do {
                    val event = awaitPointerEvent(PointerEventPass.Initial)
                    event.changes.forEach { it.consume() }
                } while (event.changes.any { it.pressed })
            }
        }
    }
}

/** A sideways action on a row. The row follows the finger and the icon behind it lights up when letting go will act. */
class Swipe(val symbol: String, val action: () -> Unit)

@Composable
fun Swipeable(modifier: Modifier = Modifier, right: Swipe? = null, left: Swipe? = null, content: @Composable () -> Unit) {
    val threshold = with(LocalDensity.current) { 72.dp.toPx() }
    val scope = rememberCoroutineScope()
    val haptic = LocalHapticFeedback.current
    val place = remember { Animatable(0f) }
    val toRight by rememberUpdatedState(right)
    val toLeft by rememberUpdatedState(left)
    val armed by remember { derivedStateOf { kotlin.math.abs(place.value) >= threshold } }
    Box(modifier.pointerInput(threshold) {
        var distance = 0f
        fun settle(act: Boolean) {
            val side = if (distance > 0) toRight else toLeft
            if (act && kotlin.math.abs(distance) >= threshold) side?.action?.invoke()
            distance = 0f
            scope.launch { place.animateTo(0f, spring(stiffness = Spring.StiffnessMediumLow)) }
        }
        detectHorizontalDragGestures(onDragStart = { distance = 0f }, onDragEnd = { settle(true) }, onDragCancel = { settle(false) }) { change, delta ->
            change.consume()
            val before = kotlin.math.abs(distance)
            distance = (distance + delta).coerceIn(if (toLeft == null) 0f else -threshold * 1.5f, if (toRight == null) 0f else threshold * 1.5f)
            if (before < threshold && kotlin.math.abs(distance) >= threshold) haptic.performHapticFeedback(HapticFeedbackType.LongPress)
            scope.launch { place.snapTo(distance) }
        }
    }) {
        val moving by remember { derivedStateOf { place.value != 0f } }
        if (moving) {
            val fill by animateColorAsState(if (armed) accent else surface, Motion.quick())
            val tint by animateColorAsState(if (armed) onAccent else muted, Motion.quick())
            val side = if (place.value > 0) right else left
            Box(Modifier.matchParentSize().background(fill).padding(horizontal = 26.dp),
                contentAlignment = if (place.value > 0) AbsoluteAlignment.CenterLeft else AbsoluteAlignment.CenterRight) {
                side?.let { Symbol(it.symbol, tint, 22) }
            }
        }
        Box(Modifier.graphicsLayer { translationX = place.value }) { content() }
    }
}
