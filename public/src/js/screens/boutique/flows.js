/* ---------------- guides interactifs ---------------- */
export function startFlow(shop) {
  if (shop.kind === 'plays') return monetiseFlow();
  if (shop.kind === 'wifi') return wifiFlow();
  if (shop.kind === 'trading') {
    /* « Commencer » du guide → directement le carnet P2P réel. */
    document.querySelector('.screen [data-sub="p2p"]')?.click();
    return;
  }
  if (shop.kind === 'money') return toast('Dépôt / retrait : ouvre le chat UQ Mobile Money');
  return toast('Boutique bientôt disponible dans ta zone');
}

export function monetiseFlow() {
  const code = 'UQ-OWN-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  const m = sheet({
    title: 'Monétiser mon contenu',
    lead: 'Code de propriété généré par UQ · colle-le dans la description de ta vidéo.',
    body:
      '<div class="fld"><label>Lien de la vidéo</label><input class="inp" id="lnk" placeholder="https://youtube.com/watch?v=…"/></div>' +
      '<div class="fld"><label>Code de propriété</label>' +
        '<div style="display:flex;gap:8px"><input class="inp" id="code" value="' + code + '" readonly style="flex:1;font-weight:800;letter-spacing:.04em"/>' +
        '<button class="btn sm ghost" id="cp" aria-label="Copier">' + icon('copy') + '</button></div>' +
      '</div>' +
      '<div class="fld"><label>Tarif à la seconde</label><select class="inp" id="rate">' +
        '<option value="0.01">0,01 $/s</option><option value="0.02" selected>0,02 $/s</option><option value="0.05">0,05 $/s</option></select></div>' +
      '<div class="shieldrow" style="margin:12px 0 0"><span>' + icon('shield') + '</span><span><span class="b">Vérification de chaîne</span><br/>' +
      '<span class="s">UQ lit la description depuis le compte d’origine</span></span></div>' +
      '<p class="tiny" style="margin:10px 0 0">70 % reversés à chaque visionnage · paiement UQ Pay · délai 24 h.</p>',
    actions: '<button class="btn" style="width:100%" data-verif>Vérifier ma chaîne</button>'
  });
  m.card.querySelector('#cp').addEventListener('click', () => {
    const inp = m.card.querySelector('#code');
    inp.select();
    try { navigator.clipboard.writeText(inp.value); } catch {}
    toast('Code copié · colle-le dans ta description');
  });
  m.card.querySelector('[data-verif]').addEventListener('click', () => {
    const link = m.card.querySelector('#lnk').value.trim();
    if (!/^https?:\/\//.test(link)) { toast('Colle un lien valide'); return; }
    toast('Chaîne vérifiée · vidéo prête dans le flux');
    state.monetised.push({ link, code });
    save();
    m.close();
  });
}

export function wifiFlow() {
  const m = sheet({
    title: 'Vendre ma 4G',
    lead: 'Renseigne ton routeur, UQ génère les paramètres WAN à recopier.',
    body:
      '<div class="row2"><div class="fld"><label>Marque</label><input class="inp" id="brand" placeholder="TP-Link"/></div>' +
      '<div class="fld"><label>Modèle</label><input class="inp" id="model" placeholder="MR200"/></div></div>' +
      '<div class="fld"><label>Nom du réseau</label><input class="inp" id="ssid" placeholder="UQ-Kalemie-04"/></div>' +
      '<div class="fld"><label>Prix du pass 1 jour (FC)</label><input class="inp" id="price" value="3500" inputmode="numeric"/></div>' +
      '<div class="shieldrow" style="margin:12px 0 0"><span>' + icon('lock') + '</span><span><span class="b">Paramètres WAN</span><br/>' +
      '<span class="s">APN, MTU, IP, DNS, MTU…</span></span></div>',
    actions: '<button class="btn" style="width:100%" data-gen>Générer les paramètres</button>'
  });
  m.card.querySelector('[data-gen]').addEventListener('click', () => {
    const ssid = m.card.querySelector('#ssid').value.trim() || 'UQ-Kalemie-04';
    m.close();
    const params = [
      ['APN', 'uqnet'], ['MTU', '1500'], ['IP', '10.42.0.' + (10 + Math.floor(Math.random() * 80))],
      ['Masque', '255.255.255.0'], ['Passerelle', '10.42.0.1'], ['DNS 1', '1.1.1.1'], ['DNS 2', '9.9.9.9'], ['VLAN', '42']
    ];
    sheet({
      title: 'Paramètres WAN — ' + ssid,
      lead: 'Recopie ces 8 valeurs dans ton routeur, puis reviens activer le réseau.',
      body: '<div class="list" style="margin:0 -16px">' + params.map((p) =>
        '<div class="li"><span class="txt"><b>' + p[0] + '</b><span style="font-family:ui-monospace,monospace;color:#d9bcff">' + p[1] + '</span></span></div>').join('') + '</div>',
      actions: '<button class="btn" style="width:100%" data-done>J’ai recopié · Activer mon réseau</button>'
    }).card.querySelector('[data-done]').addEventListener('click', () => {
      document.querySelector('#layer').innerHTML = '';
      toast('Réseau en ligne · visible dans « Mon réseau »');
    });
  });
}
