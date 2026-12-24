<?php

namespace App\Providers;

use App\Ia\FournisseurIa;
use App\Ia\Fournisseurs;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(FournisseurIa::class, fn () => Fournisseurs::creer(config('ia.fournisseur')));
        $this->app->bind('ia.fournisseur.mistral', fn () => Fournisseurs::creer('mistral'));
    }

    public function boot(): void
    {
        RateLimiter::for('api', fn (Request $r) => Limit::perMinute(240)->by('api|'.$r->user()->id));
        RateLimiter::for('connexion', fn (Request $r) => [
            Limit::perMinute(20)->by('ip|'.$r->ip()),
            Limit::perMinute(5)->by('compte|'.mb_strtolower($r->string('email')->toString()).'|'.$r->ip()),
        ]);

        $lien = fn ($user, string $jeton) => rtrim(config('app.url'), '/').'/app/reinitialisation?'
            .http_build_query(['token' => $jeton, 'email' => $user->getEmailForPasswordReset()]);
        ResetPassword::toMailUsing(fn ($user, string $jeton) => (new MailMessage)
            ->subject('Réinitialiser votre mot de passe BookAlvo')
            ->greeting('Bonjour,')
            ->line('Vous avez demandé un nouveau mot de passe.')
            ->action('Choisir un mot de passe', $lien($user, $jeton))
            ->line("Ce lien est valable 60 minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.")
            ->salutation('BookAlvo'));
    }
}
