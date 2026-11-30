package com.uq.platform.connexion.ui

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import okhttp3.CertificatePinner
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

class ConnexionBroker(context: Context) {
    private val appContext = context.applicationContext
    private val dao = ConnexionDatabase.get(appContext).dao()
    private val client = OkHttpClient.Builder()
        .certificatePinner(
            CertificatePinner.Builder()
                .add("api.uqplatform.com", "sha256/nTPTA+i5otuu/MNv+Ru2R+s1oiNIFb0g5/V1q/+MQfQ=")
                .build()
        )
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build()

    suspend fun execute(message: JSONObject): JSONObject {
        val id = message.optString("id")
        val method = message.optString("method", "GET").uppercase()
        val path = message.optString("path")
        val body = message.optString("body", "{}")
        return runCatching {
            validate(method, path)
            val networkAvailable = isOnline()
            val cacheKey = cacheKey(method, path)
            if (!networkAvailable) {
                if (method == "GET") {
                    val cached = dao.cache(cacheKey)
                    if (cached != null) {
                        return@runCatching response(id, 200, cached.responseJson, true, "Données hors ligne")
                    }
                    throw IOException("Aucune donnée Connexion en cache.")
                }
                if (path == "/api/connexion/publish" || path == "/api/connexion/unpublish") {
                    dao.enqueue(
                        ConnexionOutbox(
                            path = path,
                            requestJson = body,
                            createdAt = System.currentTimeMillis()
                        )
                    )
                    return@runCatching JSONObject()
                        .put("id", id)
                        .put("status", 202)
                        .put("queued", true)
                        .put("body", JSONObject().put("status", "queued"))
                        .put("message", "Offre mise en attente. Elle sera envoyée à la reconnexion.")
                }
                throw IOException("Action indisponible hors ligne.")
            }

            val result = request(method, path, body)
            if (method == "GET" && result.first in 200..299) {
                dao.putCache(
                    ConnexionCache(cacheKey, result.second, System.currentTimeMillis())
                )
            }
            response(id, result.first, result.second)
        }.getOrElse { error ->
            response(id, 0, """{"status":"error","message":"Connexion indisponible. Vérifie ton réseau."}""")
                .put("error", error.message ?: "Connexion indisponible")
        }
    }

    suspend fun flushOutbox(): Int {
        if (!isOnline()) return 0
        var sent = 0
        for (item in dao.pending()) {
            val result = request("POST", item.path, item.requestJson)
            if (result.first in 200..299) {
                dao.remove(item.id)
                sent++
            }
        }
        return sent
    }

    private fun validate(method: String, path: String) {
        val allowedGet = path == "/api/connexion/mine" ||
            path.startsWith("/api/connexion/nearby?") ||
            path.startsWith("/api/connexion/avis?")
        val allowedPost = path == "/api/connexion/publish" ||
            path == "/api/connexion/unpublish" ||
            path == "/api/connexion/avis"
        check(
            (method == "GET" && allowedGet) ||
                (method == "POST" && allowedPost)
        ) { "Route Connexion non autorisée." }
    }

    private fun request(method: String, path: String, body: String): Pair<Int, String> {
        val token = ConnexionSession.accessToken
        check(token.isNotBlank()) { "Session Connexion expirée." }
        val builder = Request.Builder()
            .url("https://api.uqplatform.com$path")
            .header("Authorization", "Bearer $token")
            .header("Accept", "application/json")
        if (method == "POST") {
            builder.post(body.toRequestBody("application/json; charset=utf-8".toMediaType()))
        }
        client.newCall(builder.build()).execute().use { response ->
            return response.code to (response.body?.string() ?: "{}")
        }
    }

    fun isOnline(): Boolean {
        val connectivity = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = connectivity.activeNetwork ?: return false
        val capabilities = connectivity.getNetworkCapabilities(network) ?: return false
        return capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }

    private fun cacheKey(method: String, path: String) =
        "${ConnexionSession.uqNumber}:$method:$path"

    private fun response(
        id: String,
        status: Int,
        body: String,
        cached: Boolean = false,
        message: String = ""
    ) = JSONObject()
        .put("id", id)
        .put("status", status)
        .put("body", runCatching { JSONObject(body) }.getOrElse { JSONObject().put("raw", body) })
        .put("cached", cached)
        .put("message", message)
        .put("online", isOnline())
}
