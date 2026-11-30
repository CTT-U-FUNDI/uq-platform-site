package com.uq.platform.connexion.ui

import android.net.Uri
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.lifecycleScope
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import androidx.core.content.ContextCompat
import android.content.pm.PackageManager
import com.uq.platform.connexion.shared.ConnexionAvailability
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

class ConnexionActivity : ComponentActivity() {
    private var webView: WebView? = null
    private lateinit var broker: ConnexionBroker
    private var connectivityCallback: ConnectivityManager.NetworkCallback? = null
    private var onlineState by mutableStateOf(true)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        broker = ConnexionBroker(this)
        onlineState = broker.isOnline()
        watchNetwork()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val view = webView
                if (view?.canGoBack() == true) view.goBack() else finish()
            }
        })

        setContent {
            MaterialTheme(colorScheme = darkColorScheme()) {
                ConnexionShell(
                    online = onlineState,
                    onBack = {
                        if (webView?.canGoBack() == true) webView?.goBack() else finish()
                    },
                    onWebView = { view ->
                        webView = view
                        configureWebView(view)
                    }
                )
            }
        }
    }

    override fun onDestroy() {
        webView?.destroy()
        webView = null
        ConnexionSession.close()
        connectivityCallback?.let {
            (getSystemService(CONNECTIVITY_SERVICE) as ConnectivityManager)
                .unregisterNetworkCallback(it)
        }
        super.onDestroy()
    }

    private fun watchNetwork() {
        val manager = getSystemService(CONNECTIVITY_SERVICE) as ConnectivityManager
        connectivityCallback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                runOnUiThread {
                    onlineState = broker.isOnline()
                    lifecycleScope.launch(Dispatchers.IO) { broker.flushOutbox() }
                }
            }

            override fun onLost(network: Network) {
                runOnUiThread { onlineState = broker.isOnline() }
            }
        }
        manager.registerDefaultNetworkCallback(connectivityCallback!!)
    }

    private fun configureWebView(view: WebView) {
        view.settings.javaScriptEnabled = true
        view.settings.domStorageEnabled = false
        view.settings.allowFileAccess = false
        view.settings.allowContentAccess = false
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean = request.url.host != "api.uqplatform.com" ||
                request.url.scheme != "https"
        }
        view.webChromeClient = object : WebChromeClient() {
            override fun onGeolocationPermissionsShowPrompt(
                origin: String,
                callback: android.webkit.GeolocationPermissions.Callback
            ) {
                val trusted = origin == "https://api.uqplatform.com"
                val granted = trusted && ContextCompat.checkSelfPermission(
                    this@ConnexionActivity,
                    android.Manifest.permission.ACCESS_FINE_LOCATION
                ) == PackageManager.PERMISSION_GRANTED
                callback.invoke(origin, granted, false)
            }
        }

        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(
                view,
                "UqConnexionBridge",
                setOf("https://api.uqplatform.com")
            ) { _, message, _, _, reply ->
                handleBridge(message, reply)
            }
        }
        view.loadUrl("https://api.uqplatform.com/connexion/")
    }

    private fun handleBridge(message: WebMessageCompat, reply: JavaScriptReplyProxy) {
        lifecycleScope.launch {
            val response = withContext(Dispatchers.IO) {
                runCatching {
                    broker.execute(JSONObject(message.data ?: "{}"))
                }.getOrElse {
                    JSONObject()
                        .put("status", 0)
                        .put("body", JSONObject().put("status", "error"))
                        .put("error", it.message ?: "Bridge Connexion indisponible")
                }
            }
            reply.postMessage(response.toString())
        }
    }
}

@Composable
private fun ConnexionShell(online: Boolean, onBack: () -> Unit, onWebView: (WebView) -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF0E0A23))
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            TextButton(onClick = onBack) { Text("Retour") }
            Text(
                "Boutique Connexion",
                modifier = Modifier.weight(1f),
                style = MaterialTheme.typography.titleMedium
            )
            AssistChip(
                onClick = {},
                label = { Text(if (online) "En ligne" else "Hors ligne") }
            )
        }
        Text(
            ConnexionAvailability.BILLING_UNAVAILABLE,
            modifier = Modifier
                .fillMaxWidth()
                .background(Color(0xFF2A153F))
                .padding(horizontal = 12.dp, vertical = 8.dp),
            color = Color(0xFFFFD166),
            style = MaterialTheme.typography.bodySmall
        )
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { context ->
                WebView(context).apply(onWebView)
            }
        )
    }
}
