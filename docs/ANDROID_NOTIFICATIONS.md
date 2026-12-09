# Android activity notifications

Essenza uses Android JobScheduler and Supabase; Firebase is not required. The app
checks follow and saved-scentlist activity while open and schedules periodic
checks when it is in the background. Android controls the exact timing (at
least 15 minutes) and may defer work for battery, network, device restart or
force-stop restrictions. A force-stopped app must be opened again.

## Database setup

Apply the existing profile connections, public scentlists, scentlist social and
notification badge migrations first. Then apply
`backend/supabase/migrations/20261209000003_saved_scentlist_notifications.sql`
to the Supabase project used by the app. The migration creates the saved-list
records and read-only notification RPCs and does not require a service-role key
in the app. Follow the team's usual migration or SQL Editor procedure.

## Manual check

Build and install a new APK on Android, sign into two separate accounts, open the
app and grant notification permission. With the first account, follow the second
account or save one of its public scentlists. The other device should show an
Essenza activity notification. Foreground polling can take about a minute; a
background check is scheduled at least 15 minutes apart and may take longer.
The first successful check initializes the notification history rather than
alerting for old activity. Saved public scentlists appear under Profile > Saved.
