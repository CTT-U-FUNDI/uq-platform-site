package com.uq.platform;

import android.content.Intent;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.uq.platform.connexion.ui.ConnexionActivity;
import com.uq.platform.connexion.ui.ConnexionSession;

@CapacitorPlugin(name = "UqConnexion")
public class UqConnexionPlugin extends Plugin {
    @PluginMethod
    public void open(PluginCall call) {
        String token = call.getString("token", "");
        String uq = call.getString("uq", "");
        if (token.isBlank() || uq.isBlank()) {
            call.reject("SESSION_REQUIRED", "Une session UQ est requise.");
            return;
        }
        ConnexionSession.INSTANCE.open(token, uq);
        Intent intent = new Intent(getContext(), ConnexionActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        getActivity().startActivity(intent);
        call.resolve();
    }
}
