# Retain pending edits through recreation

A ViewModel keeps draft values and revisions by account and destination. Release the old session and scope on destroy, rebind on open, and reconcile interrupted saves. Re-read storage after a conflict and ask which copy to keep when both changed. Explicit Back waits for saves and warns before abandoning unsaved work. The saved-state Bundle contains no draft text.

All four emulator scenarios passed. The new test edited twice, recreated the activity, verified the latest persisted text and resolved a forced conflicting write in favor of local edits. Android process death can still lose writes that have not reached storage.
