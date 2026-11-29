package com.essenza.app

import android.app.AlertDialog
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.swmansion.rnscreens.fragment.restoration.RNScreensFragmentFactory

class MainActivity : ReactActivity() {
  private companion object {
    var deviceWarningShown = false
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    supportFragmentManager.fragmentFactory = RNScreensFragmentFactory()
    super.onCreate(savedInstanceState)
    if (!BuildConfig.DEBUG && !deviceWarningShown && ReleaseIntegrity.hasRootSignals()) {
      deviceWarningShown = true
      AlertDialog.Builder(this)
          .setTitle(R.string.device_integrity_warning_title)
          .setMessage(R.string.device_integrity_warning_message)
          .setPositiveButton(android.R.string.ok, null)
          .show()
    }
  }

  override fun getMainComponentName(): String = "Essenza"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
