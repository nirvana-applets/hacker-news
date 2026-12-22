package applet

import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.*
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import org.json.JSONObject

fun Modifier.storyGestures(reader: Reader, story: JSONObject) = pointerInput(reader, story) {
    val threshold = 72.dp.toPx()
    var distance = 0f
    detectHorizontalDragGestures(
        onDragStart = { distance = 0f },
        onDragEnd = {
            if (distance <= -threshold) reader.save(story)
            if (distance >= threshold && !reader.path.startsWith("@") && story.optBoolean("canVote") &&
                !story.optBoolean("voted") && reader.account.isNotEmpty()) {
                val id = story.text("id")
                reader.actions.ask("Upvote", "setVoted", "vote:$id", JSONObject().put("id", id).put("voted", true))
            }
        }
    ) { change, delta ->
        change.consume()
        distance += delta
    }
}

// Only count unconsumed finger motion above the first row. A fling cannot refresh.
@Composable
fun Modifier.pullReload(reload: () -> Unit): Modifier {
    val threshold = with(LocalDensity.current) { 84.dp.toPx() }
    val latest by rememberUpdatedState(reload)
    val connection = remember(threshold) {
        object : NestedScrollConnection {
            var distance = 0f
            override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                if (source == NestedScrollSource.UserInput && available.y < 0) {
                    distance = (distance + available.y).coerceAtLeast(0f)
                }
                return Offset.Zero
            }
            override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
                if (source == NestedScrollSource.UserInput && available.y > 0) distance += available.y
                return Offset.Zero
            }
            override suspend fun onPreFling(available: Velocity): Velocity {
                val trigger = distance >= threshold
                distance = 0f
                if (trigger) latest()
                return Velocity.Zero
            }
        }
    }
    return nestedScroll(connection)
}
