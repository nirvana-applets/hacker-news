package applet

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp

@Composable
fun Symbol(name: String, color: Color, size: Int = 20) {
    Canvas(Modifier.size(size.dp)) {
        val unit = this.size.width / 24f
        val pen = Stroke(2 * unit, cap = StrokeCap.Round, join = StrokeJoin.Round)
        fun p(x: Int, y: Int) = Offset(x * unit, y * unit)
        fun segment(x: Int, y: Int, x2: Int, y2: Int) =
            drawLine(color, p(x, y), p(x2, y2), pen.width, StrokeCap.Round)
        fun ring(x: Int, y: Int, radius: Int) = drawCircle(color, unit * radius, p(x, y), style = pen)
        fun outline(vararg coordinates: Int) {
            val path = Path()
            path.moveTo(coordinates[0] * unit, coordinates[1] * unit)
            for (i in 2 until coordinates.size step 2) path.lineTo(coordinates[i] * unit, coordinates[i + 1] * unit)
            path.close()
            drawPath(path, color, style = pen)
        }
        when (name) {
            "Home" -> outline(3, 10, 12, 2, 21, 10, 21, 21, 15, 21, 15, 14, 9, 14, 9, 21, 3, 21)
            "Search" -> { ring(10, 10, 8); segment(16, 16, 21, 21) }
            "Saved" -> outline(5, 3, 19, 3, 19, 21, 12, 16, 5, 21)
            "Me" -> {
                ring(12, 7, 4)
                val arc = Path().apply {
                    moveTo(4 * unit, 21 * unit)
                    cubicTo(5 * unit, 12 * unit, 19 * unit, 12 * unit, 20 * unit, 21 * unit)
                }
                drawPath(arc, color, style = pen)
            }
            "Discussion" -> outline(3, 4, 21, 4, 21, 16, 9, 16, 3, 21)
            "Post" -> { segment(5, 12, 19, 12); segment(12, 5, 12, 19) }
            "Feed options" -> {
                segment(3, 7, 14, 7); ring(16, 7, 2); segment(18, 7, 21, 7)
                segment(3, 17, 6, 17); ring(8, 17, 2); segment(10, 17, 21, 17)
            }
        }
    }
}

@Composable
fun HeaderAction(name: String, action: () -> Unit) {
    Box(Modifier.size(48.dp).clickable(role = Role.Button, onClick = action)
        .semantics { contentDescription = name }, contentAlignment = Alignment.Center) {
        Symbol(name, ink, 21)
    }
}

private val duration = Regex("""^(\d+) (minute|hour|day|week|month|year)s? ago$""")
fun compactAge(age: String): String {
    val match = duration.matchEntire(age) ?: return age
    val period = match.groupValues[2]
    return match.groupValues[1] + if (period == "month") "mo" else period.take(1)
}
