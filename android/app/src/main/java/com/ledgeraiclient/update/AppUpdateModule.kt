package com.ledgeraiclient.update

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.database.Cursor
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import android.util.Log
import androidx.core.content.getSystemService
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import kotlinx.coroutines.*
import java.io.File

/**
 * 应用内更新原生模块（Android）。
 *
 * 职责：
 * 1. 获取当前安装版本号
 * 2. 通过系统 [DownloadManager] 下载 APK（发射下载进度事件）
 * 3. 触发 APK 安装（系统安装界面）
 * 4. 检查/请求安装未知来源权限
 */
class AppUpdateModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    companion object {
        private const val TAG = "AppUpdateModule"
        private const val MODULE_NAME = "AppUpdateModule"

        // 事件名称
        private const val EVENT_DOWNLOAD_PROGRESS = "onDownloadProgress"
        private const val EVENT_DOWNLOAD_COMPLETE = "onDownloadComplete"
        private const val EVENT_DOWNLOAD_FAILED = "onDownloadFailed"

        // 下载进度轮询间隔（毫秒）
        private const val PROGRESS_POLL_INTERVAL = 500L
    }

    private var activeDownloadId: Long = -1L
    private var progressJob: Job? = null
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun getName(): String = MODULE_NAME

    // ---------- 版本信息 ----------

    /**
     * 获取当前安装的版本号。
     */
    @ReactMethod
    fun getInstalledVersion(promise: Promise) {
        try {
            val pkgInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                reactContext.packageManager.getPackageInfo(
                    reactContext.packageName, PackageManager.PackageInfoFlags.of(0)
                )
            } else {
                @Suppress("DEPRECATION")
                reactContext.packageManager.getPackageInfo(reactContext.packageName, 0)
            }
            val result = Arguments.createMap().apply {
                putString("versionName", pkgInfo.versionName ?: "1.0")
                putInt("versionCode", if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    pkgInfo.longVersionCode.toInt()
                } else {
                    @Suppress("DEPRECATION")
                    pkgInfo.versionCode
                })
            }
            promise.resolve(result)
        } catch (e: Exception) {
            Log.e(TAG, "获取版本信息失败", e)
            promise.reject("VERSION_ERROR", "获取版本信息失败: ${e.message}", e)
        }
    }

    // ---------- APK 下载 ----------

    /**
     * 通过系统 DownloadManager 下载 APK。
     *
     * @param url APK 下载直链
     * @param fileName 保存的文件名
     */
    @ReactMethod
    fun startDownload(url: String, fileName: String, promise: Promise) {
        try {
            cancelActiveDownload()

            // 删除同名旧文件
            try {
                val target = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    fileName
                )
                if (target.exists()) {
                    target.delete()
                    Log.d(TAG, "已删除旧文件: $fileName")
                }
            } catch (e: Exception) {
                Log.w(TAG, "清理旧文件失败（忽略）: ${e.message}")
            }

            val dm = reactContext.getSystemService<DownloadManager>()
                ?: throw IllegalStateException("DownloadManager 不可用")

            val request = DownloadManager.Request(Uri.parse(url)).apply {
                setTitle("LedgerAI 更新")
                setDescription("正在下载新版本…")
                setMimeType("application/vnd.android.package-archive")
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
            }

            activeDownloadId = dm.enqueue(request)
            Log.d(TAG, "开始下载: id=$activeDownloadId, url=$url")

            // 启动进度轮询
            startProgressPolling(activeDownloadId)

            promise.resolve(activeDownloadId.toDouble())
        } catch (e: Exception) {
            Log.e(TAG, "启动下载失败", e)
            promise.reject("DOWNLOAD_ERROR", "启动下载失败: ${e.message}", e)
        }
    }

    /**
     * 轮询下载进度，通过事件发射到 JS 层。
     */
    private fun startProgressPolling(downloadId: Long) {
        progressJob?.cancel()
        progressJob = scope.launch {
            val dm = reactContext.getSystemService<DownloadManager>() ?: return@launch

            while (isActive) {
                val query = DownloadManager.Query().setFilterById(downloadId)
                val cursor: Cursor? = dm.query(query)

                if (cursor == null || !cursor.moveToFirst()) {
                    cursor?.close()
                    sendEvent(EVENT_DOWNLOAD_FAILED, Arguments.createMap().apply {
                        putString("error", "下载任务已丢失")
                    })
                    return@launch
                }

                val status = cursor.getInt(
                    cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)
                )

                when (status) {
                    DownloadManager.STATUS_RUNNING, DownloadManager.STATUS_PENDING -> {
                        val total = cursor.getLong(
                            cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)
                        )
                        val downloaded = cursor.getLong(
                            cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)
                        )
                        val progress = if (total > 0) ((downloaded * 100) / total).toInt() else -1
                        sendEvent(EVENT_DOWNLOAD_PROGRESS, Arguments.createMap().apply {
                            putInt("progress", progress)
                            putDouble("downloadId", downloadId.toDouble())
                        })
                    }

                    DownloadManager.STATUS_SUCCESSFUL -> {
                        cursor.close()
                        sendEvent(EVENT_DOWNLOAD_PROGRESS, Arguments.createMap().apply {
                            putInt("progress", 100)
                            putDouble("downloadId", downloadId.toDouble())
                        })
                        sendEvent(EVENT_DOWNLOAD_COMPLETE, Arguments.createMap().apply {
                            putDouble("downloadId", downloadId.toDouble())
                        })
                        return@launch
                    }

                    DownloadManager.STATUS_FAILED -> {
                        val reason = cursor.getInt(
                            cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON)
                        )
                        cursor.close()
                        sendEvent(EVENT_DOWNLOAD_FAILED, Arguments.createMap().apply {
                            putString("error", "下载失败 (错误码: $reason)")
                            putDouble("downloadId", downloadId.toDouble())
                        })
                        return@launch
                    }
                }
                cursor.close()
                delay(PROGRESS_POLL_INTERVAL)
            }
        }
    }

    // ---------- APK 安装 ----------

    /**
     * 触发 APK 安装（系统安装界面）。
     */
    @ReactMethod
    fun installApk(downloadId: Double, promise: Promise) {
        try {
            val dm = reactContext.getSystemService<DownloadManager>()
            if (dm == null) {
                promise.reject("INSTALL_ERROR", "DownloadManager 不可用")
                return
            }

            val id = downloadId.toLong()
            val uri = dm.getUriForDownloadedFile(id)
            if (uri == null) {
                promise.reject("INSTALL_ERROR", "无法获取下载文件 URI, downloadId=$id")
                return
            }

            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            reactContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            Log.e(TAG, "安装 APK 失败", e)
            promise.reject("INSTALL_ERROR", "安装失败: ${e.message}", e)
        }
    }

    // ---------- 权限 ----------

    /**
     * 检查是否拥有安装未知来源应用的权限（API 26+）。
     */
    @ReactMethod
    fun canInstallPackages(promise: Promise) {
        val can = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            reactContext.packageManager.canRequestPackageInstalls()
        } else {
            true
        }
        promise.resolve(can)
    }

    /**
     * 跳转到"安装未知应用"权限设置页。
     */
    @ReactMethod
    fun requestInstallPermission(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val intent = Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${reactContext.packageName}")
                ).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                reactContext.startActivity(intent)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("PERMISSION_ERROR", "跳转权限设置失败: ${e.message}", e)
        }
    }

    // ---------- 取消/清理 ----------

    /**
     * 取消当前活跃的下载任务。
     */
    @ReactMethod
    fun cancelDownload(promise: Promise) {
        try {
            cancelActiveDownload()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("CANCEL_ERROR", "取消下载失败: ${e.message}", e)
        }
    }

    private fun cancelActiveDownload() {
        progressJob?.cancel()
        progressJob = null
        if (activeDownloadId != -1L) {
            reactContext.getSystemService<DownloadManager>()?.remove(activeDownloadId)
            activeDownloadId = -1L
        }
    }

    // ---------- 事件发射 ----------

    private fun sendEvent(eventName: String, params: WritableMap?) {
        reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(eventName, params)
    }

    @ReactMethod
    fun addListener(eventName: String) {
        // Required for RN event emitter
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // Required for RN event emitter
    }

    override fun onCatalystInstanceDestroy() {
        super.onCatalystInstanceDestroy()
        cancelActiveDownload()
        scope.cancel()
    }
}
