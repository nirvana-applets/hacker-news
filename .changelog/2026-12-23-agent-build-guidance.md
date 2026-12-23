# describe builds with the published packages

Problem ID: applet-ui-performance
Problem: Keep interactions responsive and let authors choose their UI toolkit
Spirit animal: 🦅 Eagle

AGENTS.md still told contributors to set MOKSHA_HOME and said that the source workflow pins a platform revision. Neither is true since the applet took Moksha from npm and Maven Central. It now names those sources and the two settings that builds can need, MOKSHA_SERVELETS_DIR and MOKSHA_RUNTIME_APK. The private release steps are unchanged.
