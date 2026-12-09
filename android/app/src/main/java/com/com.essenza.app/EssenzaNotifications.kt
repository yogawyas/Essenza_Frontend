package com.essenza.app

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import com.facebook.react.jstasks.HeadlessJsTaskEventListener
import com.facebook.react.uimanager.ViewManager
import org.json.JSONArray

private const val PREFS = "essenza_activity_notifications"
private const val ACTIVE_USER = "active_user"
private const val JOB_ID = 826190
private const val CHANNEL_ID = "essenza_activity"

class EssenzaNotificationsPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(EssenzaNotifications(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

internal class EssenzaNotifications(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "EssenzaNotifications"

  @ReactMethod
  fun schedule(userId: String, promise: Promise) {
    try {
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
      if (prefs.getString(ACTIVE_USER, null) == userId && scheduler.getPendingJob(JOB_ID) != null) {
        promise.resolve(null)
        return
      }
      prefs.edit().putString(ACTIVE_USER, userId).apply()
      val job = JobInfo.Builder(JOB_ID, ComponentName(context, EssenzaNotificationJob::class.java))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
        .setPeriodic(15 * 60 * 1000L)
        .setPersisted(true)
        .build()
      if (scheduler.schedule(job) != JobScheduler.RESULT_SUCCESS) throw IllegalStateException("Could not schedule notifications")
      promise.resolve(null)
    } catch (error: Exception) { promise.reject("NOTIFICATION_SCHEDULE", error) }
  }

  @ReactMethod
  fun stop(promise: Promise) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(ACTIVE_USER).apply()
    (context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler).cancel(JOB_ID)
    promise.resolve(null)
  }

  @ReactMethod
  @Synchronized
  fun deliver(userId: String, json: String, promise: Promise) {
    try {
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      if (prefs.getString(ACTIVE_USER, null) != userId) { promise.resolve(null); return }
      val key = "seen:$userId"
      val initialized = prefs.contains(key)
      val seen = prefs.getStringSet(key, emptySet())!!.toMutableSet()
      val events = JSONArray(json)
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, "Essenza activity", NotificationManager.IMPORTANCE_DEFAULT))
      }
      val permitted = Build.VERSION.SDK_INT < 33 || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
      for (index in events.length() - 1 downTo 0) {
        val event = events.getJSONObject(index)
        val id = event.getString("id") + ":" + event.getString("createdAt")
        if (initialized && !seen.contains(id) && permitted) {
          val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
          if (launch != null) {
            val pending = PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val message = event.getString("message")
            val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(context, CHANNEL_ID) else Notification.Builder(context)
            val notification = builder.setSmallIcon(R.drawable.ic_essenza_notification).setContentTitle("Essenza")
              .setContentText(message).setStyle(Notification.BigTextStyle().bigText(message))
              .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).setContentIntent(pending).build()
            manager.notify(id.hashCode(), notification)
          }
        }
        seen.add(id)
      }
      // Retain the current snapshot plus a bounded history to avoid repeats.
      prefs.edit().putStringSet(key, seen.toList().takeLast(200).toSet()).apply()
      promise.resolve(null)
    } catch (error: Exception) { promise.reject("NOTIFICATION_DELIVERY", error) }
  }
}

class EssenzaNotificationJob : JobService(), HeadlessJsTaskEventListener {
  private val handler = Handler(Looper.getMainLooper())
  private var job: JobParameters? = null
  private var taskId: Int? = null
  private var taskContext: HeadlessJsTaskContext? = null
  private var hostListener: ReactInstanceEventListener? = null
  private val timeout = Runnable { finish() }

  override fun onStartJob(params: JobParameters): Boolean {
    val userId = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(ACTIVE_USER, null) ?: return false
    job = params
    handler.postDelayed(timeout, 60000)
    val host = (application as MainApplication).reactHost
    fun run(context: ReactContext) {
      if (job !== params) return
      val tasks = HeadlessJsTaskContext.getInstance(context)
      taskContext = tasks
      tasks.addTaskEventListener(this)
      val data = Arguments.createMap().apply { putString("userId", userId) }
      taskId = tasks.startTask(HeadlessJsTaskConfig("EssenzaNotificationPoll", data, 45000, true))
    }
    val context = host.currentReactContext
    if (context != null) run(context) else {
      val listener = object : ReactInstanceEventListener {
        override fun onReactContextInitialized(context: ReactContext) {
          host.removeReactInstanceEventListener(this)
          hostListener = null
          run(context)
        }
      }
      hostListener = listener
      host.addReactInstanceEventListener(listener)
      host.start()
    }
    return true
  }

  override fun onHeadlessJsTaskStart(taskId: Int) = Unit
  override fun onHeadlessJsTaskFinish(taskId: Int) { if (this.taskId == taskId) finish() }
  override fun onStopJob(params: JobParameters): Boolean { clear(); return true }
  private fun finish() { val params = job; clear(); if (params != null) jobFinished(params, false) }
  private fun clear() {
    handler.removeCallbacks(timeout)
    hostListener?.let { (application as MainApplication).reactHost.removeReactInstanceEventListener(it) }
    hostListener = null
    taskContext?.removeTaskEventListener(this)
    taskContext = null
    taskId = null
    job = null
  }
}
