# ROUTIER 87 — version sans fichier .env

Application Node.js/Express avec base SQLite, pages EJS, gestion admin, candidatures, connexion Discord OAuth2 et comptes e-mail.

## Démarrage
1. Hébergement compatible Node.js 20+ avec disque persistant.
2. `npm install`
3. Le fichier `config.js` contient les paramètres privés à compléter côté serveur.
4. `npm start`

## Pas de fichier .env
Le `.env` a été supprimé. Les réglages sont dans `config.js`, qui est privé et exclu du dépôt Git. Le secret de session est généré automatiquement au premier démarrage dans `data/session-secret.key`.

## Paramètres à renseigner dans config.js
- `adminDiscordId` : ton identifiant Discord pour les droits administrateur.
- `discord.clientId`, `discord.clientSecret` et `discord.redirectUri` : connexion OAuth2 Discord.
- `discord.inviteUrl` : invitation de ton serveur.
- `discord.applicationWebhook` : facultatif, pour recevoir les candidatures dans un salon privé.
- `email.host`, `email.port`, `email.user`, `email.password`, `email.from` : SMTP pour envoyer les liens de validation e-mail.
- `baseUrl` : adresse publique du site.

## Comptes
Les membres peuvent créer un compte avec e-mail et mot de passe (haché avec bcrypt), puis confirmer leur adresse via un lien envoyé par e-mail. La configuration SMTP est indispensable pour activer cette fonction. Ils peuvent aussi se connecter via Discord : ils sont redirigés vers Discord pour autoriser l'identification, puis reviennent sur le site.

## Administration
L'administration reste réservée au compte Discord dont l'identifiant est inscrit dans `adminDiscordId`. Un compte membre classique ne reçoit jamais les droits administrateur.

## Hébergement et sécurité
Un hébergement statique ne peut pas exécuter ce backend. Il faut Node.js et un stockage persistant pour `data/` et `storage/`. Active HTTPS, garde `config.js` privé, sauvegarde les dossiers `data/` et `storage/`, et ajoute une politique de confidentialité avant l'ouverture publique.
