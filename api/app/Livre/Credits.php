<?php

namespace App\Livre;

use App\ErreurMetier;
use App\Models\Projet;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class Credits
{
    /** Ouvre des droits après un paiement. Une même référence ne compte qu'une fois. */
    public function ouvrir(User $user, string $reference, int $nombre, int $montantCentimes): bool
    {
        return DB::transaction(function () use ($user, $reference, $nombre, $montantCentimes) {
            $nouveau = DB::table('paiements')->insertOrIgnore([
                'user_id' => $user->id, 'reference' => $reference, 'credits' => $nombre,
                'montant_ht_centimes' => $montantCentimes, 'created_at' => now(), 'updated_at' => now(),
            ]);
            if (! $nouveau) {
                return false;
            }
            $paiement = DB::table('paiements')->where('reference', $reference)->value('id');
            DB::table('credits')->insert(array_fill(0, $nombre, [
                'user_id' => $user->id, 'paiement_id' => $paiement, 'statut' => 'disponible',
                'expire_le' => now()->addMonths(config('bookalvo.validite_pack_mois')),
                'created_at' => now(), 'updated_at' => now(),
            ]));

            return true;
        });
    }

    public function disponibles(User $user): int
    {
        return DB::table('credits')->where('user_id', $user->id)
            ->where('statut', 'disponible')->where('expire_le', '>', now())->count();
    }

    /** Compte de test du propriétaire du site : tous ses livres valent des livres payés, sans crédit ni date de fin. */
    public function illimite(User $user): bool
    {
        return in_array(mb_strtolower($user->email), self::comptesIllimites(), true);
    }

    /** @return list<string> */
    private static function comptesIllimites(): array
    {
        return array_values(array_filter(array_map(fn ($a) => mb_strtolower(trim($a)), explode(',', (string) config('bookalvo.comptes_illimites')))));
    }

    public function projetPaye(string $projetId): bool
    {
        if (DB::table('credits')->where('projet_id', $projetId)->exists()) {
            return true;
        }
        $illimites = self::comptesIllimites();

        return $illimites && DB::table('projets')->join('users', 'users.id', '=', 'projets.user_id')
            ->where('projets.id', $projetId)->whereIn(DB::raw('lower(users.email)'), $illimites)->exists();
    }

    /** À appeler dans une transaction, projet verrouillé. Sans effet si le projet a déjà son crédit. */
    public function reserver(Projet $projet): void
    {
        if ($this->projetPaye($projet->id)) {
            return;
        }
        $credit = DB::table('credits')->where('user_id', $projet->user_id)
            ->where('statut', 'disponible')->where('expire_le', '>', now())
            ->orderBy('expire_le')->orderBy('id')->lockForUpdate()->value('id');
        if (! $credit) {
            throw new ErreurMetier('credit_requis', 'Un crédit est nécessaire pour rédiger ce livre.', 402);
        }
        DB::table('credits')->where('id', $credit)
            ->update(['statut' => 'reserve', 'projet_id' => $projet->id, 'updated_at' => now()]);
    }

    public function consommer(string $projetId): void
    {
        DB::table('credits')->where('projet_id', $projetId)->where('statut', 'reserve')
            ->update(['statut' => 'utilise', 'updated_at' => now()]);
    }

    /** Rend un crédit réservé tant qu'aucun chapitre n'a été produit. */
    public function liberer(string $projetId): void
    {
        DB::table('credits')->where('projet_id', $projetId)->where('statut', 'reserve')
            ->update(['statut' => 'disponible', 'projet_id' => null, 'updated_at' => now()]);
    }
}
