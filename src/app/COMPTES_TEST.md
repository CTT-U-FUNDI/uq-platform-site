# Comptes de test Zando

Ces identifiants sont destinés uniquement aux tests fonctionnels autorisés.

| Rôle | Compte | PIN | Usage |
|---|---|---|---|
| Acheteur | `UQ-00000002` | `1234` | Tests d’achat Zando |
| Vendeur | `UQ-00000003` | `1234` | Tests de vente Zando |
| Owner / Profil 1 | `UQ-00000001` | `1234` | Administration uniquement — ne jamais utiliser pour les tests |
| Owner / Profil 2 | `UQ-996697110` | `1234` | Profil 2 accessible depuis le bouton des paramètres — ne jamais utiliser pour les tests |

## Règle obligatoire

- Les scénarios acheteur/vendeur doivent utiliser exclusivement `UQ-00000002` et `UQ-00000003`.
- `UQ-00000001` et `UQ-996697110` sont des comptes owner interdits aux tests applicatifs.
- Aucun mot de passe owner supplémentaire n’est requis ni documenté ici.
