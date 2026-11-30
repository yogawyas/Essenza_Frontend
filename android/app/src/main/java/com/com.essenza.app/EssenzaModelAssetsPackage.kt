package com.essenza.app

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.io.IOException

class EssenzaModelAssetsPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
      listOf(EssenzaModelAssets(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
      emptyList()
}

internal class EssenzaModelAssets(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {
  override fun getName() = "EssenzaModelAssets"

  @ReactMethod
  fun copyBundledModel(resourceName: String, promise: Promise) {
    try {
      require(Regex("machinelearning_huggingface_assets_[a-f0-9]{64}_encoder").matches(resourceName))
      val id = context.resources.getIdentifier(resourceName, "raw", context.packageName)
      require(id != 0) { "Bundled Essenza model was not found." }
      val destination = File(context.cacheDir, "$resourceName.tflite")
      if (!destination.isFile || destination.length() == 0L) {
        val temporary = File.createTempFile("essenza-model-", ".tmp", context.cacheDir)
        try {
          context.resources.openRawResource(id).use { source ->
            temporary.outputStream().use { target -> source.copyTo(target) }
          }
          if (!temporary.renameTo(destination)) {
            throw IOException("Could not store the bundled Essenza model.")
          }
        } finally {
          temporary.delete()
        }
      }
      promise.resolve(destination.toURI().toASCIIString())
    } catch (error: Exception) {
      promise.reject("ESSENZA_MODEL_ASSET", error)
    }
  }
}
