<?php

namespace App\Ia;

/** Transforme une demande en requête : consigne versionnée, données balisées, réglages de la fonction. */
class Consignes
{
    private const BALISES = 'livre|intention|plan|chapitre|bible|references|reference|document|paragraphe|style|precedent|section|affirmation|demande|selection|suite';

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
            'sections' => ['', $livre.$this->plan($c).$references.$this->balise('chapitre', $c['chapitre']['titre'], ['objectif' => $c['chapitre']['objectif']])
                .($c['existant'] !== '' ? $this->balise('precedent', $c['existant'], ['note' => 'Texte déjà écrit dans ce chapitre']) : '')],
            'roue' => [$livre, ($c['avantTexte'] !== '' ? $this->balise('precedent', $c['avantTexte'], ['note' => 'Ce qui précède la sélection']) : '')
                .$this->balise('selection', $c['selection'])
                .($c['apresTexte'] !== '' ? $this->balise('suite', $c['apresTexte'], ['note' => 'Ce qui suit la sélection']) : '')
                .$this->balise('demande', sprintf('registre : %+d ; couleur : %+d', round($c['x'] * 100), round($c['y'] * 100))
                    .($c['idee'] !== '' ? "\nIdée ou mot à intégrer : {$c['idee']}" : ''))],
            'resume' => [$livre, $this->balise('chapitre', $c['chapitre']['titre']).$this->paragraphes($c['passages'])],
            'verification' => [$livre, $references.$this->paragraphes([$c['passage']]).$this->balise('affirmation', $c['affirmation'])],
            'coherence' => ['', $livre.$references.$this->paragraphes($c['passages'])],
            'reformulation' => [$livre, $this->paragraphes($c['passages']).$this->balise('demande', self::INTENTIONS[$c['intention']])],
            'revision' => ['', $livre.$this->plan($c).$references.$this->balise('chapitre', $c['chapitre']['titre'], ['objectif' => $c['chapitre']['objectif']]).$this->paragraphes($c['passages'])],
            'extrait', 'chapitre' => [
                $livre.$this->plan($c).$references.($c['style'] !== '' ? $this->balise('style', $c['style'], ['note' => "Texte de l'auteur, pour sa voix"]) : ''),
                $this->balise('chapitre', $c['chapitre']['titre'], ['objectif' => $c['chapitre']['objectif']])
                    .($c['precedent'] !== '' ? $this->balise('precedent', $c['precedent'], ['note' => 'Fin de ce qui précède la section']) : '')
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
