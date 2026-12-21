import type { Bilingual } from './doc'

// Keep both versions in step, and LEGAL.updated (info.ts) current, whenever what Grimoire collects
// or who processes it changes (a new table, a new provider, a new AI feature).
export const PRIVACY: Bilingual = {
  fr: {
    title: 'Politique de confidentialité',
    intro: [
      'Grimoire est le compagnon du gardien pour les jeux d’enquête et d’horreur sur table. Cette page dit quelles données Grimoire garde, pourquoi, qui les traite et combien de temps. Grimoire n’affiche aucune publicité, ne vend aucune donnée et n’utilise aucun outil de mesure d’audience ni cookie de suivi.',
      'Responsable du traitement : {publisher}. Contact : {contact}.',
    ],
    sections: [
      {
        title: 'Ce que Grimoire garde',
        blocks: [
          [
            '**Ton compte** : adresse e-mail, mot de passe (stocké chiffré par notre fournisseur d’authentification, jamais lisible), nom affiché, langue et, si tu en choisis une, ta photo. Si tu te connectes avec Google : ton nom et ton adresse e-mail Google, rien d’autre.',
            '**Ce que tu crées** : histoires privées et leurs fichiers (textes, images, sons), investigateurs, leur photo et leurs objets (cartes), joueurs (prénoms), parties et leur état, images envoyées à l’écran d’ambiance, documents montrés à la table (une copie est gardée pour les joueurs de la partie, qui la relisent depuis leur lien ; tu peux la reprendre).',
            '**Ce que les joueurs saisissent sur leur téléphone** depuis un lien de table : prénom, fiche d’investigateur, photo de l’investigateur, points de vie et autres points, utilisations de leurs objets (une balle tirée, une recharge), notes du carnet, jets de dés. Les joueurs n’ont pas de compte : ces données appartiennent au compte du gardien qui a partagé le lien. Une photo est réduite à une petite image carrée dans le navigateur avant l’envoi ; tous ceux qui ont un lien de la partie la voient, et le gardien ou le joueur peut la retirer à tout moment.',
            'L’**atelier et les campagnes** conservent les brouillons, les versions jouables, leur origine, les préparations, les membres du groupe, les fiches historiques, les pistes et les résumés. Le gardien voit les noms et disponibilités des invités au calendrier. Les autres invités voient les totaux et leur propre réponse.',
            'Pour une **séance**, Grimoire garde le pseudonyme, la place, une empreinte de la clé de l’appareil, la dernière connexion, les demandes de jet, les envois et leur état de lecture, les notes et le tableau. La pause ne demande aucun motif et la table ne voit pas qui l’a demandée.',
            'La **bibliothèque communautaire** conserve la version proposée, le crédit, la licence choisie, les déclarations, les avis de joueurs, les signalements et les décisions de modération. Pour limiter les doublons, Grimoire associe chaque avis à la version et à la participation de son auteur. Le nom du joueur ne figure pas sur l’avis public.',
            '**Tes avis** envoyés depuis « Donner mon avis » : le message, son type, la page où tu étais, la langue, ton navigateur (user agent) et si tu acceptes qu’on te réponde par e-mail.',
            '**Compteurs d’utilisation** des fonctions d’IA (nombre d’appels par mois), pour appliquer les limites mensuelles.',
            '**Connexion à ChatGPT ou Claude** : le nom de l’application autorisée et la date de l’autorisation, et les plans, scènes et images que l’application envoie à Grimoire pour créer ou modifier une histoire, ainsi que les fiches d’investigateurs (et le prénom du joueur) qu’elle envoie pour créer ou modifier un investigateur.',
          ],
          'Grimoire ne demande ni ne garde aucune donnée de paiement, de santé, d’identité officielle ni de localisation.',
        ],
      },
      {
        title: 'Pourquoi',
        blocks: [
          [
            'Fournir le service que tu demandes : ton compte, ta bibliothèque, tes parties, le compagnon des joueurs, l’écran d’ambiance et les fonctions d’IA (exécution du contrat).',
            'Protéger le service : limites d’utilisation, prévention des abus, journaux techniques de sécurité (intérêt légitime).',
            'Améliorer Grimoire à partir de tes avis et, si tu l’acceptes, te répondre (intérêt légitime).',
            'T’envoyer les e-mails nécessaires au compte : confirmation d’adresse, réinitialisation du mot de passe. Aucune lettre d’information, aucun e-mail commercial.',
          ],
        ],
      },
      {
        title: 'Fonctions d’IA',
        blocks: [
          'Quand tu utilises l’import d’une histoire, le créateur d’histoires, le narrateur, les suggestions de profil ou le dessin d’un plan, le contenu nécessaire (pages à importer, réponses au questionnaire, contexte de la scène, fiche de l’investigateur, description du lieu) est envoyé à **Anthropic** (API Claude) pour produire la réponse. Selon ses conditions commerciales, Anthropic n’utilise pas ces données pour entraîner ses modèles. Les pages envoyées pour un import sont effacées de nos serveurs après chaque appel, que l’import réussisse ou non.',
          'Dans l’atelier, une demande de suggestion envoie à Anthropic l’extrait affiché, la consigne et la langue après ta confirmation. Tu peux écrire et jouer sans utiliser cette option.',
          'Avec le connecteur ChatGPT ou Claude, c’est l’application de discussion qui écrit : elle n’envoie à Grimoire que les appels d’outils (plan, scènes, modifications, images, fiches d’investigateurs), jamais la conversation. La conversation elle-même relève de la politique de confidentialité d’OpenAI ou d’Anthropic. Tu peux déconnecter une application à tout moment dans Réglages → ChatGPT et Claude.',
        ],
      },
      {
        title: 'Qui traite les données',
        blocks: [
          'Grimoire s’appuie sur ces prestataires, chacun pour son seul rôle :',
          [
            '**Supabase** : base de données, authentification, stockage des fichiers, fonctions serveur.',
            '**Vercel** : hébergement du site (journaux techniques des requêtes, dont l’adresse IP).',
            '**Anthropic** : fonctions d’IA décrites ci-dessus.',
            'Si le gardien connecte **Discord**, Grimoire vérifie le salon et conserve l’adresse du webhook sous forme chiffrée, l’identifiant du salon, les choix et les états d’envoi. Les messages confirmés sont visibles dans ce salon. La déconnexion laisse les messages déjà envoyés sur Discord.',
            '**Resend** : envoi des e-mails du compte.',
            '**Google** : connexion avec Google, seulement si tu la choisis.',
            '**Gravatar** (Automattic) : tant que tu n’as pas choisi de photo, ton navigateur lui demande ton image de profil à partir d’une empreinte (hachage SHA-256) de ton adresse e-mail, jamais l’adresse elle-même ; Gravatar voit aussi ton adresse IP.',
          ],
          'Certains de ces prestataires sont situés aux États-Unis. Les transferts reposent sur les garanties prévues par le RGPD (cadre de protection des données UE–États-Unis ou clauses contractuelles types). Aucune donnée n’est vendue ni partagée à des fins publicitaires.',
          'Un lien d’accueil de séance donne accès au titre, aux consignes et aux noms des investigateurs. Le gardien doit approuver l’appareil avant la remise de messages privés. Un lien de table classique, de projection ou de résumé donne accès à son contenu à toute personne qui le détient. Un résumé partagé par lien expire après 1 à 30 jours et peut être révoqué plus tôt.',
          'Le carnet privé de ta place est réservé à cet appareil pendant la séance. La clôture ou la révocation de ta place efface son texte du serveur. À la clôture, tu peux encore copier le texte de l’onglet resté ouvert avant de le fermer ou de le recharger.',
          'Un manuscrit reste privé. Si tu soumets une version, la modération peut la lire. Sa publication permet aux autres gardiens de garder leur propre copie. Le retrait empêche de nouvelles copies depuis le catalogue. Des destinataires peuvent garder les contenus déjà reçus.',
        ],
      },
      {
        title: 'Combien de temps',
        blocks: [
          [
            'Les données du compte et tout ce que tu as créé : tant que le compte existe.',
            'Les pages envoyées pour un import : effacées après chaque appel. Un nettoyage horaire supprime les envois abandonnés depuis plus d’une heure.',
            'Le journal classique garde les 100 derniers jets par partie. Les demandes de jet et leurs résultats restent avec l’historique de la séance.',
            'Les compteurs d’utilisation : le mois en cours et l’historique utile au contrôle des limites.',
            'Après la suppression d’un compte, ses données sont effacées sous 30 jours, sauvegardes techniques comprises.',
          ],
        ],
      },
      {
        title: 'Sur ton appareil',
        blocks: [
          'Le navigateur mémorise des clés aléatoires pour retrouver une place ou une réponse au calendrier. Sur un appareil partagé, demande au gardien de libérer la place et efface les données du site après la partie.',
          'Une copie de secours de l’atelier, si tu la demandes, est lisible dans cet onglet pendant huit heures au maximum. Un dossier de jeu hors ligne est chiffré sur cet appareil avec ta phrase secrète et expire après sept jours. Importe ou exporte tes notes avant la déconnexion ou le changement de compte, qui déclenche la suppression des copies.',
          'Grimoire garde dans ton navigateur ta session de connexion, ton thème, ta langue, une copie de secours des parties en cours, l’avancement du créateur d’histoires et le plan en cours de dessin. Ce sont des réglages nécessaires au fonctionnement : pas de cookie publicitaire ni de mesure d’audience.',
        ],
      },
      {
        title: 'Tes droits',
        blocks: [
          'Tu peux accéder à tes données, les corriger, les effacer, en demander une copie (chaque histoire se télécharge aussi en pack .zip depuis sa page), t’opposer à un traitement ou en demander la limitation. Pour supprimer ton compte ou exercer un de ces droits, écris à {contact} depuis l’adresse du compte : la réponse arrive sous un mois.',
          'Si tu penses que tes droits ne sont pas respectés, tu peux saisir la CNIL ([cnil.fr](https://www.cnil.fr)).',
        ],
      },
      {
        title: 'Âge',
        blocks: ['Un compte Grimoire est réservé aux personnes de 15 ans et plus, ou plus jeunes avec l’accord d’un parent.'],
      },
      {
        title: 'Changements',
        blocks: ['Si cette politique change, la date en haut de la page change aussi. Un changement important est annoncé dans l’application.'],
      },
    ],
  },
  en: {
    title: 'Privacy policy',
    intro: [
      'Grimoire is the keeper’s companion for investigation and horror tabletop games. This page explains what data Grimoire keeps, why, who processes it and for how long. Grimoire shows no advertising, sells no data and uses no analytics or tracking cookies.',
      'Data controller: {publisher}. Contact: {contact}.',
    ],
    sections: [
      {
        title: 'What Grimoire keeps',
        blocks: [
          [
            '**Your account**: e-mail address, password (stored hashed by our authentication provider, never readable), display name, language and, if you choose one, your photo. If you sign in with Google: your Google name and e-mail address, nothing else.',
            '**What you create**: private stories and their files (texts, images, sounds), investigators, their photo and their items (cards), players (first names), games and their state, pictures sent to the ambiance screen, documents shown to the table (a copy is kept for the game’s players, who read it again from their link; you can take it back).',
            '**What players enter on their phones** from a table link: first name, investigator sheet, investigator photo, hit points and other points, uses of their items (a shot fired, a reload), notebook notes, dice rolls. Players have no account: this data belongs to the account of the keeper who shared the link. A photo is shrunk to a small square picture in the browser before it is sent; everyone with a link to the game sees it, and the keeper or the player can remove it at any time.',
            'The **writing desk and campaigns** store drafts, playable versions, their origin, preparations, group members, historical sheets, threads and recaps. The Keeper sees guests’ names and availability in a calendar poll. Other guests see totals and their own response.',
            'For a **session**, Grimoire keeps the nickname, seat, a digest of the device key, last connection, roll requests, deliveries and read receipts, notes and the board. Pausing requires no reason and the table cannot see who requested it.',
            'The **community library** stores the submitted version, credit, chosen license, declarations, player reviews, reports and moderation decisions. To limit duplicates, Grimoire links a review to a version and the reviewer’s participation. Published reviews omit the player’s name.',
            '**Your feedback** sent from “Send feedback”: the message, its type, the page you were on, the language, your browser (user agent) and whether we may answer you by e-mail.',
            '**Usage counters** for the AI features (number of calls per month), to apply the monthly limits.',
            '**Connection to ChatGPT or Claude**: the name of the authorised app and the date you authorised it, and the outlines, scenes and pictures the app sends to Grimoire to create or change a story, and the investigator sheets (and the player’s first name) it sends to create or change an investigator.',
          ],
          'Grimoire neither asks for nor keeps any payment, health, government identity or location data.',
        ],
      },
      {
        title: 'Why',
        blocks: [
          [
            'To provide the service you ask for: your account, your library, your games, the player companion, the ambiance screen and the AI features (performance of a contract).',
            'To protect the service: usage limits, abuse prevention, technical security logs (legitimate interest).',
            'To improve Grimoire from your feedback and, if you agree, answer you (legitimate interest).',
            'To send the e-mails your account needs: address confirmation, password reset. No newsletter, no marketing e-mail.',
          ],
        ],
      },
      {
        title: 'AI features',
        blocks: [
          'When you use story import, the story creator, the narrator, profile suggestions or map drawing, the content needed (pages to import, questionnaire answers, scene context, investigator sheet, description of the place) is sent to **Anthropic** (Claude API) to produce the answer. Under its commercial terms, Anthropic does not use this data to train its models. Pages sent for an import are deleted from our servers after every call, whether the import succeeds or not.',
          'If you ask for a writing suggestion, the desk sends the displayed excerpt, task and language to Anthropic after you confirm. You can write and play without using this option.',
          'With the ChatGPT or Claude connector, the chat app does the writing: it sends Grimoire only tool calls (outline, scenes, edits, pictures, investigator sheets), never the conversation. The conversation itself is covered by OpenAI’s or Anthropic’s privacy policy. You can disconnect an app at any time in Settings → ChatGPT and Claude.',
        ],
      },
      {
        title: 'Who processes the data',
        blocks: [
          'Grimoire relies on these providers, each for its own role only:',
          [
            '**Supabase**: database, authentication, file storage, server functions.',
            '**Vercel**: website hosting (technical request logs, including IP addresses).',
            '**Anthropic**: the AI features described above.',
            'If the Keeper connects **Discord**, Grimoire checks the channel and stores the encrypted webhook address, channel ID, permissions and delivery status. Confirmed posts are visible in that channel. Disconnecting leaves previously delivered posts on Discord.',
            '**Resend**: sending account e-mails.',
            '**Google**: sign-in with Google, only if you choose it.',
            '**Gravatar** (Automattic): until you choose a photo, your browser asks it for your profile picture using a fingerprint (SHA-256 hash) of your e-mail address, never the address itself; Gravatar also sees your IP address.',
          ],
          'Some of these providers are located in the United States. Transfers rely on the safeguards provided by the GDPR (EU–US Data Privacy Framework or standard contractual clauses). No data is sold or shared for advertising.',
          'A session lobby link shows the title, public agreement and investigator names. The Keeper must approve the device before it can receive private messages. Anyone with a classic table, display or recap link can see the content shared there. Recap links expire after 1 to 30 days and can be revoked sooner.',
          'The private notebook for your seat is available to this device during the session. Closing the session or revoking the seat removes its text from the server. At the end of the session you can still copy the text in the open tab before closing or reloading it.',
          'A manuscript stays private. If you submit a version, moderators can read it. Publishing lets other Keepers keep their own copies. Withdrawal prevents new copies from the catalog. Recipients can retain material already delivered.',
        ],
      },
      {
        title: 'How long',
        blocks: [
          [
            'Account data and everything you created: as long as the account exists.',
            'Pages sent for an import: deleted after every call. An hourly cleanup removes abandoned uploads older than one hour.',
            'The classic log keeps the last 100 dice rolls per game. Session requests and their results remain with the session history.',
            'Usage counters: the current month and the history needed to enforce the limits.',
            'After an account is deleted, its data is erased within 30 days, technical backups included.',
          ],
        ],
      },
      {
        title: 'On your device',
        blocks: [
          'The browser remembers random keys to recover a seat or a calendar response. On a shared device, ask the Keeper to release your seat and clear site data after the game.',
          'If you choose to keep a recovery copy of a manuscript, you can reopen it in that tab for up to eight hours. An offline game copy is encrypted on the device with your passphrase and expires after seven days. Import or export notes before signing out or switching accounts, which triggers deletion of these copies.',
          'Grimoire keeps in your browser your sign-in session, your theme, your language, a backup copy of games in progress, the story creator’s progress and the map you are drawing. These are settings the app needs to work: no advertising cookie and no analytics.',
        ],
      },
      {
        title: 'Your rights',
        blocks: [
          'You can access your data, correct it, erase it, ask for a copy (each story can also be downloaded as a .zip pack from its page), object to processing or ask for it to be restricted. To delete your account or exercise any of these rights, write to {contact} from the account’s address: you will get an answer within one month.',
          'If you believe your rights are not respected, you can lodge a complaint with the CNIL ([cnil.fr](https://www.cnil.fr)) or your local data protection authority.',
        ],
      },
      {
        title: 'Age',
        blocks: ['A Grimoire account is for people aged 15 and over, or younger with a parent’s consent.'],
      },
      {
        title: 'Changes',
        blocks: ['If this policy changes, the date at the top of the page changes too. Significant changes are announced in the app.'],
      },
    ],
  },
}
