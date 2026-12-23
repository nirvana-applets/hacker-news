# build with the published Moksha 0.9.0

Problem ID: applet-ui-performance
Problem: Keep interactions responsive and let authors choose their UI toolkit
Spirit animal: 🦅 Eagle

The applet now takes the Moksha SDK and CLI from npm and the Android libraries from Maven Central, all at 0.9.0. Before, every build needed a Moksha checkout beside it. The page code imports `@nirvanacp/moksha`, and npm scripts call the installed `moksha` command. MOKSHA_HOME is no longer needed.

The source workflow installs those packages and no longer checks out or builds Moksha. Lite developer builds and the Lite suite need MOKSHA_RUNTIME_APK, the path of a Moksha (Dev) APK. The kit differs only in its SDK version. No screen, command or guard changed.
