<?php

namespace App;

use Exception;
use Illuminate\Http\JsonResponse;

/** Refus attendu, affichable à l'auteur. Le code est stable pour l'interface. */
class ErreurMetier extends Exception
{
    /** @param array<string, mixed> $details */
    public function __construct(
        public readonly string $codeErreur,
        string $message,
        public readonly int $statut = 422,
        public readonly array $details = [],
    ) {
        parent::__construct($message);
    }

    public function report(): bool
    {
        return true; // Déjà traitée : rien à journaliser.
    }

    public function render(): JsonResponse
    {
        return response()->json(
            ['code' => $this->codeErreur, 'message' => $this->getMessage(), ...$this->details],
            $this->statut,
        );
    }
}
