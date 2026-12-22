package applet

import android.os.Bundle

/** Reject the first configuration. The Retry action recreates with valid assets. */
class RecoveryActivity : MainActivity() {
    private var initial = true
    override val configurationHash get() = if (initial) "invalid" else super.configurationHash

    override fun onCreate(savedInstanceState: Bundle?) {
        initial = savedInstanceState == null
        super.onCreate(savedInstanceState)
    }
}
