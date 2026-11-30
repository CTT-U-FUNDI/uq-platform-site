package com.uq.platform.connexion.shared

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class ConnexionOffer(
    val id: String,
    val nom: String,
    val photo: String = "",
    val reseau: String,
    val signal: Double = 0.0,
    @SerialName("debit_mbps") val debitMbps: Double = 0.0,
    @SerialName("latence_ms") val latenceMs: Double = 0.0,
    @SerialName("distance_km") val distanceKm: Double? = null,
    @SerialName("mesuree_a") val mesureeA: Long = 0,
    @SerialName("mesure_peu_fraiche") val mesurePeuFraiche: Boolean = false,
    val puissance: Double = 0.0,
    @SerialName("avis_total") val avisTotal: Int = 0,
    @SerialName("avis_moyenne") val avisMoyenne: Double? = null
)

@Serializable
data class ConnexionOfferDraft(
    val nom: String,
    val photo: String = "",
    val reseau: String,
    val latitude: Double,
    val longitude: Double,
    @SerialName("debit_mbps") val debitMbps: Double,
    val signal: Double,
    @SerialName("latence_ms") val latenceMs: Double,
    @SerialName("mesuree_a") val mesureeA: Long
)

enum class ConnexionSection(val path: String) {
    BUY("acheter"),
    SELL("vendre"),
    MINE("mes-offres"),
    TRUST("confiance")
}

object ConnexionAvailability {
    const val BILLING_UNAVAILABLE =
        "La facturation à la seconde n'est pas encore disponible. Reviens bientôt."
}
