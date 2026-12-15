package com.essenza.app

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobScheduler
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.uimanager.ViewManager
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import java.util.UUID

private const val PREFS = "essenza_push"
private const val RECIPIENT = "recipient"
private const val INSTALLATION = "installation"
private const val CHANNEL = "essenza_social_activity"
private const val LEGACY_JOB_ID = 826190

class EssenzaNotificationsPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(EssenzaNotifications(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}

internal class EssenzaNotifications(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {
  override fun getName() = "EssenzaNotifications"

  @ReactMethod
  fun getRegistration(recipient: String, promise: Promise) {
    try {
      context.getSystemService(JobScheduler::class.java)?.cancel(LEGACY_JOB_ID)
      if (FirebaseApp.getApps(context).isEmpty() || !canNotify(context)) {
        stop(promise)
        return
      }
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val installation = prefs.getString(INSTALLATION, null) ?: UUID.randomUUID().toString()
      prefs.edit().putString(INSTALLATION, installation).putString(RECIPIENT, recipient).apply()
      notificationManager(context)
      FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
        if (!task.isSuccessful) {
          promise.reject("FCM_REGISTRATION", task.exception ?: IllegalStateException("FCM registration failed"))
        } else if (prefs.getString(RECIPIENT, null) != recipient) {
          promise.resolve(null)
        } else {
          val registration = Arguments.createMap().apply {
            putString("installationId", installation)
            putString("token", task.result)
          }
          promise.resolve(registration)
        }
      }
    } catch (error: Exception) {
      promise.reject("FCM_REGISTRATION", error)
    }
  }

  @ReactMethod
  fun stop(promise: Promise) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(RECIPIENT).apply()
    context.getSystemService(NotificationManager::class.java)?.cancelAll()
    promise.resolve(null)
  }
}

class EssenzaMessagingService : FirebaseMessagingService() {
  override fun onNewToken(token: String) {
    val reactContext = (application as MainApplication).reactHost.currentReactContext ?: return
    if (!reactContext.hasActiveReactInstance()) return
    reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit("essenzaPushRegistrationChanged", null)
  }

  override fun onMessageReceived(message: RemoteMessage) {
    val data = message.data
    val recipient = data["recipient"] ?: return
    val eventId = data["eventId"]?.takeIf { it.length == 36 } ?: return
    val body = data["body"]?.takeIf { it.isNotBlank() } ?: return
    val account = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(RECIPIENT, null)
    if (account != recipient || !canNotify(this)) return

    val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return
    val openApp = PendingIntent.getActivity(
      this, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val manager = notificationManager(this)
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL)
    } else {
      Notification.Builder(this).setPriority(Notification.PRIORITY_HIGH)
    }
    val notification = builder.setSmallIcon(R.drawable.ic_essenza_notification)
      .setContentTitle("Essenza")
      .setContentText(body)
      .setStyle(Notification.BigTextStyle().bigText(body))
      .setVisibility(Notification.VISIBILITY_PRIVATE)
      .setAutoCancel(true)
      .setContentIntent(openApp)
      .build()
    manager.notify(eventId, 0, notification)
  }
}

private fun canNotify(context: Context): Boolean =
  Build.VERSION.SDK_INT < 33 ||
    context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

private fun notificationManager(context: Context): NotificationManager {
  val manager = checkNotNull(context.getSystemService(NotificationManager::class.java))
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL, "Social activity", NotificationManager.IMPORTANCE_HIGH),
    )
  }
  return manager
}
