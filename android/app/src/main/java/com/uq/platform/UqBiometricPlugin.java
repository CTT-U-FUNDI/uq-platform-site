package com.uq.platform;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;

import androidx.activity.result.ActivityResult;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * UqBiometricPlugin — deverrouillage par biometrie/PIN systeme.
 * Utilise KeyguardManager.createConfirmDeviceCredentialIntent :
 * dialogue systeme natif (empreinte, visage ou code verrouillage).
 * Aucun chiffre d'affaires ne transite par ce plugin — il prouve
 * seulement que l'utilisateur est present.
 */
@CapacitorPlugin(name = "UqBiometric")
public class UqBiometricPlugin extends Plugin {

    @PluginMethod
    public void authenticate(PluginCall call) {
        KeyguardManager km = (KeyguardManager) getContext()
            .getSystemService(Context.KEYGUARD_SERVICE);
        if (km == null || !km.isDeviceSecure()) {
            call.reject("NO_DEVICE_CREDENTIAL");
            return;
        }
        String titre = call.getString("title", "UQ");
        String sousTitre = call.getString("subtitle", "Confirme pour déverrouiller ton coffre");
        Intent intent = km.createConfirmDeviceCredentialIntent(titre, sousTitre);
        if (intent == null) {
            call.reject("UNAVAILABLE");
            return;
        }
        startActivityForResult(call, intent, "authResult");
    }

    @ActivityCallback
    private void authResult(PluginCall call, ActivityResult result) {
        if (result.getResultCode() == Activity.RESULT_OK) {
            call.resolve();
        } else {
            call.reject("CANCELLED");
        }
    }
}
