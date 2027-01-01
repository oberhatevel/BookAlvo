-- Tables de BookAlvo. À importer une seule fois, dans une base vide.

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `appels_ia` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` bigint unsigned DEFAULT NULL,
  `projet_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `chapitre_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `etape_id` bigint unsigned DEFAULT NULL,
  `lot_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `fonction` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `profil` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `fournisseur` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `modele` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `version_consigne` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `tentative` tinyint unsigned NOT NULL DEFAULT '1',
  `differe` tinyint(1) NOT NULL DEFAULT '0',
  `statut` enum('reserve','facture','inconnu','non_facture') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'reserve',
  `motif` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `tokens_entree` int unsigned NOT NULL DEFAULT '0',
  `tokens_cache_ecrit_5m` int unsigned NOT NULL DEFAULT '0',
  `tokens_cache_ecrit_1h` int unsigned NOT NULL DEFAULT '0',
  `tokens_cache_lu` int unsigned NOT NULL DEFAULT '0',
  `tokens_sortie` int unsigned NOT NULL DEFAULT '0',
  `tokens_raisonnement` int unsigned NOT NULL DEFAULT '0',
  `cout_reserve` bigint unsigned NOT NULL,
  `cout` bigint unsigned NOT NULL,
  `cout_micro_dollars` bigint unsigned NOT NULL DEFAULT '0',
  `euros_par_dollar` decimal(10,6) NOT NULL,
  `duree_ms` int unsigned DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `appels_ia_etape_id_foreign` (`etape_id`),
  KEY `appels_ia_lot_id_foreign` (`lot_id`),
  KEY `appels_ia_projet_id_fonction_index` (`projet_id`,`fonction`),
  KEY `appels_ia_user_id_created_at_index` (`user_id`,`created_at`),
  KEY `appels_ia_statut_created_at_index` (`statut`,`created_at`),
  CONSTRAINT `appels_ia_etape_id_foreign` FOREIGN KEY (`etape_id`) REFERENCES `etapes_ia` (`id`) ON DELETE SET NULL,
  CONSTRAINT `appels_ia_lot_id_foreign` FOREIGN KEY (`lot_id`) REFERENCES `lots_ia` (`id`) ON DELETE SET NULL,
  CONSTRAINT `appels_ia_projet_id_foreign` FOREIGN KEY (`projet_id`) REFERENCES `projets` (`id`) ON DELETE SET NULL,
  CONSTRAINT `appels_ia_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `cache` (
  `key` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `value` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `expiration` bigint NOT NULL,
  PRIMARY KEY (`key`),
  KEY `cache_expiration_index` (`expiration`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `cache_locks` (
  `key` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `owner` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `expiration` bigint NOT NULL,
  PRIMARY KEY (`key`),
  KEY `cache_locks_expiration_index` (`expiration`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `chapitres` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `projet_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `position` int unsigned NOT NULL,
  `titre` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `objectif` text COLLATE utf8mb4_unicode_ci,
  `resume` mediumtext COLLATE utf8mb4_unicode_ci,
  `etat` enum('a_rediger','brouillon','en_revision','valide') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'a_rediger',
  `citation` text COLLATE utf8mb4_unicode_ci,
  `citation_auteur` varchar(300) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `role` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `chapitres_projet_id_id_unique` (`projet_id`,`id`),
  CONSTRAINT `chapitres_projet_id_foreign` FOREIGN KEY (`projet_id`) REFERENCES `projets` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `credits` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint unsigned NOT NULL,
  `paiement_id` bigint unsigned NOT NULL,
  `projet_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `statut` enum('disponible','reserve','utilise') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'disponible',
  `expire_le` timestamp NOT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `credits_projet_id_unique` (`projet_id`),
  KEY `credits_paiement_id_foreign` (`paiement_id`),
  KEY `credits_user_id_statut_expire_le_index` (`user_id`,`statut`,`expire_le`),
  CONSTRAINT `credits_paiement_id_foreign` FOREIGN KEY (`paiement_id`) REFERENCES `paiements` (`id`) ON DELETE CASCADE,
  CONSTRAINT `credits_projet_id_foreign` FOREIGN KEY (`projet_id`) REFERENCES `projets` (`id`) ON DELETE SET NULL,
  CONSTRAINT `credits_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `enonces` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `projet_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `passage_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `passage_version` int unsigned NOT NULL,
  `debut` int unsigned NOT NULL,
  `fin` int unsigned NOT NULL,
  `texte` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `faits` json NOT NULL,
  `controlable` tinyint(1) NOT NULL,
  `obsolete` tinyint(1) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `enonces_projet_id_id_unique` (`projet_id`,`id`),
  KEY `enonces_projet_id_passage_id_foreign` (`projet_id`,`passage_id`),
  CONSTRAINT `enonces_projet_id_foreign` FOREIGN KEY (`projet_id`) REFERENCES `projets` (`id`) ON DELETE CASCADE,
  CONSTRAINT `enonces_projet_id_passage_id_foreign` FOREIGN KEY (`projet_id`, `passage_id`) REFERENCES `passages` (`projet_id`, `id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `etapes_ia` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `generation_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `position` int unsigned NOT NULL,
  `statut` enum('a_faire','en_cours','reussie','echouee') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'a_faire',
  `entree` json NOT NULL,
  `resultat` json DEFAULT NULL,
  `tentatives` tinyint unsigned NOT NULL DEFAULT '0',
  `verrou` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `verrou_expire_le` timestamp NULL DEFAULT NULL,
  `modele` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `version_consigne` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `duree_ms` int unsigned DEFAULT NULL,
  `cout` bigint unsigned NOT NULL DEFAULT '0',
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `motif` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `etapes_ia_generation_id_position_unique` (`generation_id`,`position`),
  CONSTRAINT `etapes_ia_generation_id_foreign` FOREIGN KEY (`generation_id`) REFERENCES `generations` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `generations` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `projet_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `type` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `statut` enum('en_cours','terminee','echouee','annulee') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'en_cours',
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `differe` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `generations_projet_id_statut_index` (`projet_id`,`statut`),
  CONSTRAINT `generations_projet_id_foreign` FOREIGN KEY (`projet_id`) REFERENCES `projets` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `images` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `projet_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `role` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `largeur` smallint unsigned NOT NULL,
  `hauteur` smallint unsigned NOT NULL,
  `taille` int unsigned NOT NULL,
  `donnees` mediumblob NOT NULL,
  `cree_le` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `images_projet_id_role_index` (`projet_id`,`role`),
  CONSTRAINT `images_projet_id_foreign` FOREIGN KEY (`projet_id`) REFERENCES `projets` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `liens` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `projet_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `verdict_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `reference_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `relation` enum('soutient','nuance','contredit') COLLATE utf8mb4_unicode_ci NOT NULL,
  `explication` text COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `liens_projet_id_id_unique` (`projet_id`,`id`),
  KEY `liens_projet_id_verdict_id_foreign` (`projet_id`,`verdict_id`),
  KEY `liens_projet_id_reference_id_foreign` (`projet_id`,`reference_id`),
  CONSTRAINT `liens_projet_id_foreign` FOREIGN KEY (`projet_id`) REFERENCES `projets` (`id`) ON DELETE CASCADE,
  CONSTRAINT `liens_projet_id_reference_id_foreign` FOREIGN KEY (`projet_id`, `reference_id`) REFERENCES `references_livre` (`projet_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `liens_projet_id_verdict_id_foreign` FOREIGN KEY (`projet_id`, `verdict_id`) REFERENCES `verdicts` (`projet_id`, `id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `lots_ia` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `generation_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `externe` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `statut` enum('preparation','envoye','releve','echoue','inconnu') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'preparation',
  `verifie_le` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `lots_ia_generation_id_foreign` (`generation_id`),
  KEY `lots_ia_statut_verifie_le_index` (`statut`,`verifie_le`),
  CONSTRAINT `lots_ia_generation_id_foreign` FOREIGN KEY (`generation_id`) REFERENCES `generations` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `migrations` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `migration` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `batch` int NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `operations` (
  `projet_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `revision` int unsigned NOT NULL,
  `cree_le` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`projet_id`,`id`),
  KEY `operations_cree_le_index` (`cree_le`),
  CONSTRAINT `operations_projet_id_foreign` FOREIGN KEY (`projet_id`) REFERENCES `projets` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `paiements` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint unsigned NOT NULL,
  `reference` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `credits` int unsigned NOT NULL,
  `montant_ht_centimes` int unsigned NOT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `paiements_reference_unique` (`reference`),
  KEY `paiements_user_id_foreign` (`user_id`),
  CONSTRAINT `paiements_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `passages` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `projet_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `chapitre_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `position` int unsigned NOT NULL,
  `texte` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `version` int unsigned NOT NULL,
  `archive` tinyint(1) NOT NULL DEFAULT '0',
  `moment` double DEFAULT NULL,
  `forme` json DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `passages_projet_id_id_unique` (`projet_id`,`id`),
  KEY `passages_projet_id_chapitre_id_foreign` (`projet_id`,`chapitre_id`),
  CONSTRAINT `passages_projet_id_chapitre_id_foreign` FOREIGN KEY (`projet_id`, `chapitre_id`) REFERENCES `chapitres` (`projet_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `passages_projet_id_foreign` FOREIGN KEY (`projet_id`) REFERENCES `projets` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `password_reset_tokens` (
  `email` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `token` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `projets` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` bigint unsigned NOT NULL,
  `type` enum('documentaire','fiction') COLLATE utf8mb4_unicode_ci NOT NULL,
  `titre` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `brief` json DEFAULT NULL,
  `revision` int unsigned NOT NULL DEFAULT '0',
  `plan_valide_le` timestamp NULL DEFAULT NULL,
  `archive_le` timestamp NULL DEFAULT NULL,
  `cout_ia` bigint unsigned NOT NULL DEFAULT '0',
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `fournisseur_ia` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bloc_notes` json DEFAULT NULL,
  `plans_detailles` json DEFAULT NULL,
  `personnages` json DEFAULT NULL,
  `intensites` json DEFAULT NULL,
  `couverture` json DEFAULT NULL,
  `dictionnaire` json DEFAULT NULL,
  `edition` json DEFAULT NULL,
  `interactions` json DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `projets_user_id_foreign` (`user_id`),
  CONSTRAINT `projets_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `references_livre` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `projet_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `source_id` char(36) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `type` enum('extrait','fiche','evenement','regle') COLLATE utf8mb4_unicode_ci NOT NULL,
  `contenu` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `faits` json NOT NULL,
  `statut` enum('proposee','confirmee','retiree') COLLATE utf8mb4_unicode_ci NOT NULL,
  `version` int unsigned NOT NULL,
  `localisation` json DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `references_livre_projet_id_id_unique` (`projet_id`,`id`),
  KEY `references_livre_projet_id_source_id_foreign` (`projet_id`,`source_id`),
  CONSTRAINT `references_livre_projet_id_foreign` FOREIGN KEY (`projet_id`) REFERENCES `projets` (`id`) ON DELETE CASCADE,
  CONSTRAINT `references_livre_projet_id_source_id_foreign` FOREIGN KEY (`projet_id`, `source_id`) REFERENCES `sources` (`projet_id`, `id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sessions` (
  `id` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` bigint unsigned DEFAULT NULL,
  `ip_address` varchar(45) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `user_agent` text COLLATE utf8mb4_unicode_ci,
  `payload` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `last_activity` int NOT NULL,
  PRIMARY KEY (`id`),
  KEY `sessions_user_id_index` (`user_id`),
  KEY `sessions_last_activity_index` (`last_activity`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sources` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `projet_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `nom` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `texte` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `pages` json DEFAULT NULL,
  `metadonnees` json DEFAULT NULL,
  `statut` enum('exploitable','partielle','non_exploitable','retiree') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'exploitable',
  `publique` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `sources_projet_id_id_unique` (`projet_id`,`id`),
  CONSTRAINT `sources_projet_id_foreign` FOREIGN KEY (`projet_id`) REFERENCES `projets` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `users` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email_verified_at` timestamp NULL DEFAULT NULL,
  `password` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `remember_token` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `etapes_decouverte` int unsigned NOT NULL DEFAULT '0',
  `conditions_ia` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `conditions_ia_le` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `users_email_unique` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `verdict_references` (
  `projet_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `verdict_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `reference_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `version` int unsigned NOT NULL,
  PRIMARY KEY (`verdict_id`,`reference_id`),
  KEY `verdict_references_projet_id_verdict_id_foreign` (`projet_id`,`verdict_id`),
  KEY `verdict_references_projet_id_reference_id_foreign` (`projet_id`,`reference_id`),
  CONSTRAINT `verdict_references_projet_id_reference_id_foreign` FOREIGN KEY (`projet_id`, `reference_id`) REFERENCES `references_livre` (`projet_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `verdict_references_projet_id_verdict_id_foreign` FOREIGN KEY (`projet_id`, `verdict_id`) REFERENCES `verdicts` (`projet_id`, `id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `verdicts` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `projet_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `enonce_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `rang` bigint unsigned NOT NULL,
  `valeur` enum('compatible','incertain','sans_reference','contradictoire','non_applicable') COLLATE utf8mb4_unicode_ci NOT NULL,
  `passage_version` int unsigned NOT NULL,
  `a_reexaminer` tinyint(1) NOT NULL,
  `decision` enum('valide','ecart_accepte') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `motif` text COLLATE utf8mb4_unicode_ci,
  PRIMARY KEY (`id`),
  UNIQUE KEY `verdicts_projet_id_id_unique` (`projet_id`,`id`),
  UNIQUE KEY `verdicts_enonce_id_rang_unique` (`enonce_id`,`rang`),
  KEY `verdicts_projet_id_enonce_id_foreign` (`projet_id`,`enonce_id`),
  CONSTRAINT `verdicts_projet_id_enonce_id_foreign` FOREIGN KEY (`projet_id`, `enonce_id`) REFERENCES `enonces` (`projet_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `verdicts_projet_id_foreign` FOREIGN KEY (`projet_id`) REFERENCES `projets` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `versions_passages` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `passage_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `version` int unsigned NOT NULL,
  `texte` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `moment` double DEFAULT NULL,
  `cree_le` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `versions_passages_passage_id_version_unique` (`passage_id`,`version`),
  CONSTRAINT `versions_passages_passage_id_foreign` FOREIGN KEY (`passage_id`) REFERENCES `passages` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `versions_references` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `reference_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `version` int unsigned NOT NULL,
  `contenu` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `faits` json NOT NULL,
  `statut` enum('proposee','confirmee','retiree') COLLATE utf8mb4_unicode_ci NOT NULL,
  `cree_le` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `versions_references_reference_id_version_unique` (`reference_id`,`version`),
  CONSTRAINT `versions_references_reference_id_foreign` FOREIGN KEY (`reference_id`) REFERENCES `references_livre` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

LOCK TABLES `migrations` WRITE;
/*!40000 ALTER TABLE `migrations` DISABLE KEYS */;
INSERT INTO `migrations` VALUES (1,'0001_01_01_000000_create_users_table',1),(2,'0001_01_01_000001_create_cache_table',1),(3,'2026_12_23_000001_creer_tables_du_livre',1),(4,'2026_12_23_000002_creer_tables_credits_et_ia',1),(5,'2026_12_23_000003_ajouter_forme_aux_passages',1),(6,'2026_12_23_000004_suivi_de_l_ia',1),(7,'2026_12_24_000001_fournisseur_ia_du_projet',1),(8,'2026_12_24_000002_bloc_notes_du_projet',1),(9,'2026_12_24_000003_plans_detailles_du_projet',1),(10,'2026_12_24_000004_personnages_du_projet',1),(11,'2026_12_25_000001_intensites_du_projet',1),(12,'2026_12_26_000001_couverture_du_projet',1),(13,'2026_12_26_000002_images_du_projet',1),(14,'2026_12_27_000001_dictionnaire_du_projet',1),(15,'2026_12_27_000001_edition_du_projet',1),(16,'2026_12_27_000002_interactions_du_projet',1),(17,'2026_12_28_000001_citation_de_chapitre',1),(18,'2027_01_01_000001_role_de_chapitre',1);
/*!40000 ALTER TABLE `migrations` ENABLE KEYS */;
UNLOCK TABLES;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

