# Nettoyage V3

Date: 2026-11-21

## Point d’entrée

- `src/App.tsx` active `USE_V3_UI = true` et rend `src/app/App.tsx`.
- `src/app/App.tsx` est donc confirmé comme point d’entrée V3.
- Aucun écran ou composant de `src/v2/screens` ou `src/v2/components` n’est importé par le graphe V3.

## Déplacements

21 écrans V2, 42 composants V2 et 1 feuille CSS de composant ont été déplacés dans `_hors_v3/`.

| Type | Ancien chemin | Nouveau chemin | Lignes |
|---|---|---|---:|
| Écran V2 | `src/v2/screens/AuthScreen.tsx` | `src/app/_hors_v3/screens/AuthScreen.tsx` | 1568 |
| Écran V2 | `src/v2/screens/ChatScreen.tsx` | `src/app/_hors_v3/screens/ChatScreen.tsx` | 2687 |
| Écran V2 | `src/v2/screens/CreateAccountScreen.tsx` | `src/app/_hors_v3/screens/CreateAccountScreen.tsx` | 1142 |
| Écran V2 | `src/v2/screens/FeedScreen.tsx` | `src/app/_hors_v3/screens/FeedScreen.tsx` | 795 |
| Écran V2 | `src/v2/screens/HomeScreen.tsx` | `src/app/_hors_v3/screens/HomeScreen.tsx` | 390 |
| Écran V2 | `src/v2/screens/KycScreen.tsx` | `src/app/_hors_v3/screens/KycScreen.tsx` | 656 |
| Écran V2 | `src/v2/screens/LandingScreen.tsx` | `src/app/_hors_v3/screens/LandingScreen.tsx` | 633 |
| Écran V2 | `src/v2/screens/MailScreen.tsx` | `src/app/_hors_v3/screens/MailScreen.tsx` | 315 |
| Écran V2 | `src/v2/screens/MarketScreen.tsx` | `src/app/_hors_v3/screens/MarketScreen.tsx` | 296 |
| Écran V2 | `src/v2/screens/MobileLoginScreen.tsx` | `src/app/_hors_v3/screens/MobileLoginScreen.tsx` | 686 |
| Écran V2 | `src/v2/screens/OwnerVaultScreen.tsx` | `src/app/_hors_v3/screens/OwnerVaultScreen.tsx` | 474 |
| Écran V2 | `src/v2/screens/PlayerScreen.tsx` | `src/app/_hors_v3/screens/PlayerScreen.tsx` | 380 |
| Écran V2 | `src/v2/screens/PolitiquesScreen.tsx` | `src/app/_hors_v3/screens/PolitiquesScreen.tsx` | 378 |
| Écran V2 | `src/v2/screens/ProfileAnalyticsScreen.tsx` | `src/app/_hors_v3/screens/ProfileAnalyticsScreen.tsx` | 498 |
| Écran V2 | `src/v2/screens/ProfileScreen.tsx` | `src/app/_hors_v3/screens/ProfileScreen.tsx` | 1880 |
| Écran V2 | `src/v2/screens/PublicPages.tsx` | `src/app/_hors_v3/screens/PublicPages.tsx` | 438 |
| Écran V2 | `src/v2/screens/RevenezBientotScreen.tsx` | `src/app/_hors_v3/screens/RevenezBientotScreen.tsx` | 89 |
| Écran V2 | `src/v2/screens/SmsScreen.tsx` | `src/app/_hors_v3/screens/SmsScreen.tsx` | 154 |
| Écran V2 | `src/v2/screens/StudioScreen.tsx` | `src/app/_hors_v3/screens/StudioScreen.tsx` | 2621 |
| Écran V2 | `src/v2/screens/TradingScreen.tsx` | `src/app/_hors_v3/screens/TradingScreen.tsx` | 2734 |
| Écran V2 | `src/v2/screens/WalletScreen.tsx` | `src/app/_hors_v3/screens/WalletScreen.tsx` | 2066 |
| Composant V2 | `src/v2/components/AuthAiSheet.tsx` | `src/app/_hors_v3/components/AuthAiSheet.tsx` | 153 |
| Composant V2 | `src/v2/components/AvatarCropSheet.tsx` | `src/app/_hors_v3/components/AvatarCropSheet.tsx` | 301 |
| Composant V2 | `src/v2/components/BalanceSeriesChart.tsx` | `src/app/_hors_v3/components/BalanceSeriesChart.tsx` | 234 |
| Composant V2 | `src/v2/components/BandeauConnexion.tsx` | `src/app/_hors_v3/components/BandeauConnexion.tsx` | 84 |
| Composant V2 | `src/v2/components/BorbMarketHub.tsx` | `src/app/_hors_v3/components/BorbMarketHub.tsx` | 916 |
| Composant V2 | `src/v2/components/BoutiqueSite.tsx` | `src/app/_hors_v3/components/BoutiqueSite.tsx` | 1028 |
| Composant V2 | `src/v2/components/CameraStage.tsx` | `src/app/_hors_v3/components/CameraStage.tsx` | 340 |
| Composant V2 | `src/v2/components/CaptureStep.tsx` | `src/app/_hors_v3/components/CaptureStep.tsx` | 446 |
| Composant V2 | `src/v2/components/CartSheet.tsx` | `src/app/_hors_v3/components/CartSheet.tsx` | 238 |
| Composant V2 | `src/v2/components/ConnexionBoutique.tsx` | `src/app/_hors_v3/components/ConnexionBoutique.tsx` | 513 |
| Composant V2 | `src/v2/components/EarnPanel.tsx` | `src/app/_hors_v3/components/EarnPanel.tsx` | 330 |
| Composant V2 | `src/v2/components/ExplorerElements.tsx` | `src/app/_hors_v3/components/ExplorerElements.tsx` | 188 |
| Composant V2 | `src/v2/components/HelpSheet.tsx` | `src/app/_hors_v3/components/HelpSheet.tsx` | 96 |
| Composant V2 | `src/v2/components/HumanScenePuzzle.tsx` | `src/app/_hors_v3/components/HumanScenePuzzle.tsx` | 164 |
| Composant V2 | `src/v2/components/Icon.tsx` | `src/app/_hors_v3/components/Icon.tsx` | 178 |
| Composant V2 | `src/v2/components/KycStepper.tsx` | `src/app/_hors_v3/components/KycStepper.tsx` | 59 |
| Composant V2 | `src/v2/components/MarketplaceSheet.tsx` | `src/app/_hors_v3/components/MarketplaceSheet.tsx` | 144 |
| Composant V2 | `src/v2/components/MarketplaceWizard.tsx` | `src/app/_hors_v3/components/MarketplaceWizard.tsx` | 423 |
| Composant V2 | `src/v2/components/NetworkRequestSheet.tsx` | `src/app/_hors_v3/components/NetworkRequestSheet.tsx` | 179 |
| Composant V2 | `src/v2/components/NotificationsSheet.tsx` | `src/app/_hors_v3/components/NotificationsSheet.tsx` | 212 |
| Composant V2 | `src/v2/components/P2PFacture.tsx` | `src/app/_hors_v3/components/P2PFacture.tsx` | 562 |
| Composant V2 | `src/v2/components/PairCandles.tsx` | `src/app/_hors_v3/components/PairCandles.tsx` | 409 |
| Composant V2 | `src/v2/components/PinPad.tsx` | `src/app/_hors_v3/components/PinPad.tsx` | 75 |
| Composant V2 | `src/v2/components/PinSheet.tsx` | `src/app/_hors_v3/components/PinSheet.tsx` | 117 |
| Composant V2 | `src/v2/components/ProfileSwitchSheet.tsx` | `src/app/_hors_v3/components/ProfileSwitchSheet.tsx` | 341 |
| Composant V2 | `src/v2/components/PublicProfileSheet.tsx` | `src/app/_hors_v3/components/PublicProfileSheet.tsx` | 356 |
| Composant V2 | `src/v2/components/PublicationsPanel.tsx` | `src/app/_hors_v3/components/PublicationsPanel.tsx` | 590 |
| Composant V2 | `src/v2/components/RateProvenance.tsx` | `src/app/_hors_v3/components/RateProvenance.tsx` | 58 |
| Composant V2 | `src/v2/components/ReputationPolicySheet.tsx` | `src/app/_hors_v3/components/ReputationPolicySheet.tsx` | 506 |
| Composant V2 | `src/v2/components/ReputationTable.tsx` | `src/app/_hors_v3/components/ReputationTable.tsx` | 248 |
| Composant V2 | `src/v2/components/SiteEditor.css` | `src/app/_hors_v3/components/SiteEditor.css` | 1695 |
| Composant V2 | `src/v2/components/SiteEditor.tsx` | `src/app/_hors_v3/components/SiteEditor.tsx` | 2796 |
| Composant V2 | `src/v2/components/SoloGuide.tsx` | `src/app/_hors_v3/components/SoloGuide.tsx` | 148 |
| Composant V2 | `src/v2/components/SoloSaleFlow.tsx` | `src/app/_hors_v3/components/SoloSaleFlow.tsx` | 762 |
| Composant V2 | `src/v2/components/StatusRail.tsx` | `src/app/_hors_v3/components/StatusRail.tsx` | 315 |
| Composant V2 | `src/v2/components/StudioIcons.tsx` | `src/app/_hors_v3/components/StudioIcons.tsx` | 324 |
| Composant V2 | `src/v2/components/TradingPerformance.tsx` | `src/app/_hors_v3/components/TradingPerformance.tsx` | 256 |
| Composant V2 | `src/v2/components/TransactionSheet.tsx` | `src/app/_hors_v3/components/TransactionSheet.tsx` | 571 |
| Composant V2 | `src/v2/components/TxLocationPanel.tsx` | `src/app/_hors_v3/components/TxLocationPanel.tsx` | 195 |
| Composant V2 | `src/v2/components/Ui.tsx` | `src/app/_hors_v3/components/Ui.tsx` | 758 |
| Composant V2 | `src/v2/components/V3FeedList.tsx` | `src/app/_hors_v3/components/V3FeedList.tsx` | 194 |
| Composant V2 | `src/v2/components/VideoFeed.tsx` | `src/app/_hors_v3/components/VideoFeed.tsx` | 748 |
| Composant V2 | `src/v2/components/ZandoItemSheet.tsx` | `src/app/_hors_v3/components/ZandoItemSheet.tsx` | 604 |

## Ajustements techniques

- `src/v2/V2App.tsx` pointe désormais vers `_hors_v3/screens/` et `_hors_v3/components/`.
- Les imports internes des fichiers archivés vers `src/v2/lib`, `src/api`, `src/components/ui` et `src/lib` ont été corrigés.
- Les références V2 internes (`v2/lib`, `v2/foundation`, `v2/dev`) ont été corrigées.
- Aucune fonctionnalité n’a été ajoutée, supprimée ou réécrite.

## Validation

- `USE_V3_UI = true` est inchangé.
- Le graphe V3 ne traverse pas `_hors_v3`.
- Les anciens dossiers `src/v2/screens` et `src/v2/components` n’existent plus comme points de code actif.
- 24 modules TypeScript restent atteignables depuis la V3.
