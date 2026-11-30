package com.uq.platform.connexion.ui

object ConnexionSession {
    @Volatile var accessToken: String = ""
        private set
    @Volatile var uqNumber: String = ""
        private set

    fun open(token: String, uq: String) {
        accessToken = token.trim()
        uqNumber = uq.trim().uppercase()
    }

    fun close() {
        accessToken = ""
        uqNumber = ""
    }
}
