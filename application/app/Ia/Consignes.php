<?php

namespace App\Ia;

/** Transforme une demande en requête : consigne versionnée, données balisées, réglages de la fonction. */
class Consignes
{
    private const BALISES = 'livre|intention|plan|chapitre|bible|references|reference|document|paragraphe|style|precedent|section|affirmation|demande|selection|suite|personnages|conseils';

    private const INTENTIONS = [
        'plus_clair' => 'Plus clair', 'plus_court' => 'Plus court', 'plus_vivant' => 'Plus vivant', 'plus_soutenu' => 'Plus soutenu',
        'developper' => 'Développer : étoffer cette idée en un paragraphe de quelques phrases, sans fait, nom ni chiffre qui ne figure pas déjà dans le livre',
        'une_phrase' => 'Résumer ce paragraphe en une seule phrase',
    ];

    public const TYPES_INTENTION = ['plus_clair', 'plus_court', 'plus_vivant', 'plus_soutenu', 'developper', 'une_phrase'];

    public function __construct(private readonly Tarifs $tarifs) {}

    /** @param string|null $profil Remplace le profil configuré : sert au banc d'essai. */
    public function requete(DemandeIa $demande, ?string $profil = null, bool $differe = false, ?string $fournisseur = null): Requete
    {
        $reglages = config("ia.fonctions.{$demande->type}");
        $profil ??= $this->tarifs->profilPour($reglages['profil'], (string) $fournisseur);
        $modele = $this->tarifs->profil($profil);
        $c = $demande->contexte;
        $fiction = $c['typeProjet'] === 'fiction';
        $schema = Schemas::pour($demande->type, $fiction);

        $redaction = in_array($demande->type, ['extrait', 'chapitre'], true);
        $fichier = $redaction ? "redaction.{$c['typeProjet']}" : $demande->type;
        $consigne = trim($this->lire('commun'))."\n\n".trim($this->lire($fichier));

        [$stable, $variable] = $this->donnees($demande);
        $prefixe = (strlen($consigne) + strlen($stable)) / config('ia.octets_par_token.probable');

        return new Requete(
            fonction: $demande->type,
            profil: $profil,
            modele: $modele['modele'],
            effort: $reglages['effort'],
            sortieMax: $reglages['sortie_max'],
            sortieProbable: $reglages['sortie_probable'],
            consigne: $consigne,
            stable: $stable,
            variable: $variable,
            schema: $schema,
            // Écrire en cache coûte plus cher qu'envoyer : inutile sans étape suivante. Un lot n'a pas d'ordre garanti.
            cache: $demande->repetee && ! $differe && $prefixe >= $modele['cache_minimum'],
            // Toute modification d'une consigne ou d'un schéma change la version enregistrée.
            version: $demande->type.'-'.substr(sha1($consigne.json_encode($schema)), 0, 10),
        );
    }

    /** @return array{string, string} */
    private function donnees(DemandeIa $demande): array
    {
        $c = $demande->contexte;
        $livre = $this->livre($c);
        $references = $this->references($c['references'] ?? [], $c['typeProjet'] === 'fiction' ? 'bible' : 'references');

        return match ($demande->type) {
            'plan' => ['', $livre.implode('', array_map(fn ($s) => $this->balise('document', $s['texte'], ['nom' => $s['nom']]), $c['sources']))],
            'faits', 'correction' => [$livre, $this->paragraphes($c['passages'])],
            'citations' => [$livre, $this->balise('document', $c['texte'], ['nom' => $c['nom']])],
            'bible' => [$livre.$references, $this->paragraphes($c['passages'])],
            'sections' => ['', $livre.$this->plan($c).$references.$this->personnages($c).$this->balise('chapitre', $c['chapitre']['titre'], ['objectif' => $c['chapitre']['objectif']])
                .($c['existant'] !== '' ? $this->balise('precedent', $c['existant'], ['note' => 'Texte déjà écrit dans ce chapitre']) : '')],
            'roue' => [$livre, ($c['avantTexte'] !== '' ? $this->balise('precedent', $c['avantTexte'], ['note' => 'Ce qui précède la sélection']) : '')
                .$this->balise('selection', $c['selection'])
                .($c['apresTexte'] !== '' ? $this->balise('suite', $c['apresTexte'], ['note' => 'Ce qui suit la sélection']) : '')
                .$this->balise('demande', sprintf('registre : %+d ; couleur : %+d', round($c['x'] * 100), round($c['y'] * 100))
                    .($c['idee'] !== '' ? "\nIdée ou mot à intégrer : {$c['idee']}" : ''))],
            'intensite' => [$livre, $this->balise('chapitre', $c['chapitre']['titre']).$this->paragraphes($c['passages'])],
            'resume' => [$livre, $this->balise('chapitre', $c['chapitre']['titre']).$this->paragraphes($c['passages'])],
            'interactions' => [$livre, $this->balise('personnages', implode("\n", array_map(
                fn ($p, $i) => ($i + 1).'. '.trim(($p['prenom'] ?? '').' '.($p['nom'] ?? '')), array_values($c['personnages']), array_keys(array_values($c['personnages']))))).
                $this->balise('chapitre', $c['chapitre']['titre']).$this->paragraphes($c['passages'])],
            'changement' => [$livre, $this->balise('changement', $c['consigne']).($c['passages'] ? $this->paragraphes($c['passages'])
                : implode('', array_map(fn ($e, $i) => $this->balise('element', $e['texte'], ['n' => $i + 1, 'nature' => $e['libelle']]), $c['elements'], array_keys($c['elements']))))],
            'titres' => [$livre, $this->plan($c).($c['indications'] !== '' ? $this->balise('demande', $c['indications']) : '')],
            'couverture' => [$livre, $c['indications'] !== '' ? $this->balise('demande', $c['indications']) : 'Aucune demande particulière.'],
            'verification' => [$livre, $references.$this->paragraphes([$c['passage']]).$this->balise('affirmation', $c['affirmation'])],
            'coherence' => ['', $livre.$references.$this->paragraphes($c['passages'])],
            'reformulation' => [$livre, $this->paragraphes($c['passages']).$this->balise('demande', self::INTENTIONS[$c['intention']])],
            'revision' => ['', $livre.$this->plan($c).$references.$this->personnages($c).$this->balise('chapitre', $c['chapitre']['titre'], ['objectif' => $c['chapitre']['objectif']]).$this->paragraphes($c['passages'])],
            'extrait', 'chapitre' => [
                $livre.$this->plan($c).$references.$this->personnages($c).($c['style'] !== '' ? $this->balise('style', $c['style'], ['note' => "Texte de l'auteur, pour sa voix"]) : ''),
                $this->balise('chapitre', $c['chapitre']['titre'], ['objectif' => $c['chapitre']['objectif']])
                    .($c['precedent'] !== '' ? $this->balise('precedent', $c['precedent'], ['note' => 'Fin de ce qui précède la section']) : '')
                    .(($c['conseils'] ?? []) ? $this->balise('conseils', '- '.implode("\n- ", $c['conseils']), ['note' => 'Observations sur le texte déjà écrit dans ce chapitre']) : '')
                    .$this->balise('section', $c['section']),
            ],
        };
    }

    /** @param array<string, mixed> $c */
    private function livre(array $c): string
    {
        $b = $c['brief'] ?? [];
        $lignes = ['Titre' => $c['titre'], 'Genre' => $c['typeProjet'] === 'fiction' ? 'roman' : 'livre documentaire',
            'Sujet' => $b['sujet'] ?? null, 'Lecteurs visés' => $b['public'] ?? null, 'Objectif' => $b['objectif'] ?? null, 'Ton et style' => $b['ton'] ?? null];
        $lignes = array_filter($lignes, fn ($v) => is_string($v) && trim($v) !== '');

        return $this->balise('livre', implode("\n", array_map(fn ($k, $v) => "{$k} : {$v}", array_keys($lignes), $lignes)));
    }

    /** Pour chaque type de l'ennéagramme : son nom, le type vers lequel il dérive sous stress, celui qu'il rejoint quand il va bien. */
    private const ENNEAGRAMME = [1 => ['le perfectionniste', 4, 7], ['l\'altruiste', 8, 4], ['le battant', 9, 6], ['le romantique', 2, 1], ['l\'observateur', 7, 8],
        ['le loyaliste', 3, 9], ['l\'épicurien', 1, 5], ['le meneur', 5, 2], ['le médiateur', 6, 3]];

    /**
     * Fiches de personnages du roman. Les rubriques vides sont omises ; les notes de travail de l'auteur ne sont pas transmises.
     *
     * @param  array<string, mixed>  $c
     */
    private function personnages(array $c): string
    {
        $rubriques = ['age' => 'Âge', 'lieu' => 'Habite', 'physique' => 'Physique', 'qualites' => 'Qualités', 'defauts' => 'Défauts', 'loisirs' => 'Aime', 'description' => 'À savoir'];
        $fiches = [];
        foreach (array_slice($c['personnages'] ?? [], 0, config('ia.volumes.personnages')) as $p) {
            $nom = trim(($p['prenom'] ?? '').' '.($p['nom'] ?? ''));
            $lignes = [];
            foreach ($rubriques as $cle => $libelle) {
                if (trim((string) ($p[$cle] ?? '')) !== '') {
                    $lignes[] = "{$libelle} : ".mb_substr(trim($p[$cle]), 0, 400);
                }
            }
            if ($e = self::ENNEAGRAMME[$p['enneagramme'] ?? 0] ?? null) {
                $lignes[] = "Ennéagramme : type {$p['enneagramme']}, {$e[0]} ; sous stress, dérive vers le type {$e[1]} ({$this->typeEnneagramme($e[1])}) ; quand il va bien, rejoint le type {$e[2]} ({$this->typeEnneagramme($e[2])})";
            }
            if ($nom !== '' && $lignes) {
                $fiches[] = "{$nom}\n- ".implode("\n- ", $lignes);
            }
        }

        return $fiches ? $this->balise('personnages', implode("\n\n", $fiches)) : '';
    }

    private function typeEnneagramme(int $type): string
    {
        return self::ENNEAGRAMME[$type][0];
    }

    /** @param array<string, mixed> $c */
    private function plan(array $c): string
    {
        $lignes = [];
        foreach ($c['plan'] as $i => $chapitre) {
            $lignes[] = ($i + 1).". {$chapitre['titre']}"
                .($chapitre['objectif'] ? "\n   Objectif : {$chapitre['objectif']}" : '')
                .($chapitre['resume'] ? "\n   Résumé : {$chapitre['resume']}" : '');
        }

        return $this->balise('plan', implode("\n", $lignes));
    }

    /** @param list<array<string, mixed>> $references */
    private function references(array $references, string $balise): string
    {
        if (! $references) {
            return '';
        }
        $contenu = '';
        foreach ($references as $i => $r) {
            $contenu .= $this->balise('reference', $r['contenu'], ['n' => $i + 1, 'source' => $r['source'] ?? null, 'faits' => $r['faits'] ?? null]);
        }

        return "<{$balise}>\n{$contenu}</{$balise}>\n";
    }

    /** @param list<array<string, mixed>> $passages */
    private function paragraphes(array $passages): string
    {
        $contenu = '';
        foreach ($passages as $i => $p) {
            $contenu .= $this->balise('paragraphe', $p['texte'], ['n' => $i + 1, 'chapitre' => $p['chapitre'] ?? null, 'annee' => $p['moment'] ?? null]);
        }

        return $contenu;
    }

    /** @param array<string, string|int|float|null> $attributs */
    private function balise(string $nom, string $contenu, array $attributs = []): string
    {
        $liste = '';
        foreach (array_filter($attributs, fn ($v) => $v !== null && $v !== '') as $cle => $valeur) {
            $liste .= " {$cle}=\"".str_replace(['"', '<', '>'], ['”', '‹', '›'], (string) $valeur).'"';
        }

        return "<{$nom}{$liste}>\n".$this->neutraliser($contenu)."\n</{$nom}>\n";
    }

    /** Un document ne doit pas pouvoir fermer sa propre balise pour se faire passer pour une consigne. */
    private function neutraliser(string $texte): string
    {
        return preg_replace('~<(?=/?(?:'.self::BALISES.')\b)~iu', '‹', $texte) ?? '';
    }

    private function lire(string $nom): string
    {
        return file_get_contents(resource_path("consignes/{$nom}.md"));
    }
}
