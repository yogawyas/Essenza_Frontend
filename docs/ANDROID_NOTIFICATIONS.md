# Android activity notifications

Android builds with `android/app/google-services.json` support FCM for new
follows, likes, comments, and saves on Scentlists. Existing notification history
and unread counts are still served by Supabase. Builds without the Firebase
config still show the in-app notification history.

## Configure Supabase

1. In Firebase Project Settings, confirm that the **Firebase Cloud Messaging API
   (V1)** is enabled. Create a service account key with permission to send FCM
   messages for that project. In Supabase Dashboard → Edge Functions → Secrets,
   store the complete JSON as `ESSENZA_FCM_SERVICE_ACCOUNT`. Keep the key out of
   the Android app and source control.
2. Generate a separate random webhook secret and store it in Edge Function
   Secrets as `ESSENZA_PUSH_WEBHOOK_SECRET`. Use the same value in Supabase Vault
   under the name `essenza_push_webhook_secret`. Add another Vault secret named
   `essenza_push_url` with value
   `https://<project-ref>.supabase.co/functions/v1/essenza-push`.
3. Apply
   [the FCM migration](../backend/supabase/migrations/20261215000000_essenza_fcm.sql)
   in the same project that the APK uses, after the previous social and saved
   Scentlist migrations. This migration installs all four activity triggers.
4. From the repository root, with the Supabase CLI signed in, deploy the function
   to that project. Its configuration disables the gateway JWT requirement
   because the function checks the dedicated webhook secret itself.

   ```powershell
   supabase --workdir backend functions deploy essenza-push --project-ref <project-ref>
   ```

## Build and check on real devices

Build a new APK with `android/gradlew assembleRelease`. Sign into two different
accounts, then allow notifications on the recipient device. Open the app once
with a network connection to register the device. Swipe away the app on the
recipient device and create a follow, like, comment, or save on the other device.
The push should arrive without waiting for a scheduled poll. Tapping it opens
Essenza. Force Stop from Android Settings can suspend push delivery until the
app is opened again.

The app registers the device on sign-in and refreshes registration when resumed.
The server binds device registration to the Supabase session. The Android
receiver checks that the message recipient matches the signed-in account. Only
new events are sent, and if FCM delivery fails, the activity is still available
in the in-app inbox. Failed dispatches can be inspected in Edge Function logs
and the database's pg_net request history.
