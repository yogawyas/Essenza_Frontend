package com.essenza.app

import android.content.Context
import android.content.pm.PackageManager
import android.content.pm.Signature
import android.os.Build
import java.io.File
import java.security.MessageDigest
import java.util.Locale

internal object ReleaseIntegrity {
  fun hasTrustedSigner(context: Context): Boolean {
    val allowed = BuildConfig.ESSENZA_RELEASE_CERT_SHA256.split(',').toSet()
    return try {
      val signers = currentSigners(context)
      signers.isNotEmpty() && signers.all { sha256(it) in allowed }
    } catch (_: PackageManager.NameNotFoundException) {
      false
    } catch (_: SecurityException) {
      false
    }
  }

  @Suppress("DEPRECATION")
  private fun currentSigners(context: Context): List<Signature> {
    val manager = context.packageManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      val info = manager.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
          .signingInfo ?: return emptyList()
      // A known past signer must not authorize an unknown current certificate.
      return if (info.hasMultipleSigners()) {
        info.apkContentsSigners.orEmpty().toList()
      } else {
        listOfNotNull(info.signingCertificateHistory?.lastOrNull())
      }
    }
    return manager.getPackageInfo(context.packageName, PackageManager.GET_SIGNATURES)
        .signatures.orEmpty().toList()
  }

  private fun sha256(signature: Signature): String =
      MessageDigest.getInstance("SHA-256").digest(signature.toByteArray())
          .joinToString("") { String.format(Locale.ROOT, "%02X", it.toInt() and 0xff) }

  fun hasRootSignals(): Boolean =
      Build.TAGS?.contains("test-keys") == true ||
          listOf("/system/bin/su", "/system/xbin/su", "/sbin/su", "/vendor/bin/su")
              .any { path -> runCatching { File(path).isFile }.getOrDefault(false) }
}
