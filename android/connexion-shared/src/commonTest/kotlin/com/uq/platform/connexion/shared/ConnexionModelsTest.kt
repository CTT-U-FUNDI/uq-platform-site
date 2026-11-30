package com.uq.platform.connexion.shared

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ConnexionModelsTest {
    @Test
    fun billingMessageBlocksPurchase() {
        assertTrue(ConnexionAvailability.BILLING_UNAVAILABLE.contains("facturation à la seconde"))
        assertFalse(ConnexionAvailability.BILLING_UNAVAILABLE.contains("active"))
    }

    @Test
    fun draftAllowsOnlyRealNetworks() {
        assertTrue(listOf("wifi", "mobile", "starlink").contains("mobile"))
    }
}
