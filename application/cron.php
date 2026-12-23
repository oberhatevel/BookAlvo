<?php

// Script à indiquer dans les tâches planifiées OVH (toutes les heures).
use Illuminate\Contracts\Console\Kernel;

if (PHP_SAPI !== 'cli' && isset($_SERVER['REQUEST_METHOD'])) {
    http_response_code(404);
    exit;
}
require __DIR__.'/vendor/autoload.php';
$app = require __DIR__.'/bootstrap/app.php';
$noyau = $app->make(Kernel::class);
// Sans SSH, c'est aussi le seul moyen de mettre la base à jour après une publication.
foreach (['migrate' => ['--force' => true], 'bookalvo:nettoyer' => []] as $commande => $options) {
    $code = $noyau->call($commande, $options);
    echo $noyau->output();
    if ($code !== 0) {
        exit($code);
    }
}
