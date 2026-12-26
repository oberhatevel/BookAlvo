// Les neuf types de l'ennéagramme, pour les fiches de personnages d'un roman.
// Pour chacun : ce vers quoi il dérive sous stress, et ce qu'il révèle quand il va bien.

/** @type {Record<number, { nom: string, portrait: string, stress: string, bienEtre: string }>} */
export const ENNEAGRAMME = {
  1: { nom: "Le perfectionniste", portrait: "Exigeant, intègre, veut bien faire et corriger ce qui cloche.",
    stress: "Se sent incompris, devient mélancolique et amer, se replie sur lui-même (vers le type 4).",
    bienEtre: "Se détend, s'autorise la spontanéité et la joie (vers le type 7)." },
  2: { nom: "L'altruiste", portrait: "Chaleureux, tourné vers les autres, a besoin d'être aimé et utile.",
    stress: "Devient autoritaire et exigeant, reproche ce qu'il a donné (vers le type 8).",
    bienEtre: "Écoute ses propres besoins, gagne en profondeur et en sincérité (vers le type 4)." },
  3: { nom: "Le battant", portrait: "Efficace, ambitieux, soucieux de réussir et de son image.",
    stress: "Se désengage, s'éteint, s'étourdit dans des occupations sans enjeu (vers le type 9).",
    bienEtre: "Devient loyal et coopératif, s'engage pour le groupe plutôt que pour lui (vers le type 6)." },
  4: { nom: "Le romantique", portrait: "Sensible, créatif, en quête d'authenticité, se sent différent.",
    stress: "S'accroche aux autres, devient envahissant, réclame l'attention (vers le type 2).",
    bienEtre: "Devient discipliné et objectif, passe enfin à l'acte (vers le type 1)." },
  5: { nom: "L'observateur", portrait: "Analytique, indépendant, économe de son temps et de lui-même.",
    stress: "Se disperse, s'agite, fuit dans les idées et les distractions (vers le type 7).",
    bienEtre: "S'affirme, décide et agit avec assurance (vers le type 8)." },
  6: { nom: "Le loyaliste", portrait: "Fidèle, prudent, attentif aux dangers, cherche à qui se fier.",
    stress: "S'agite, devient compétitif, soigne les apparences pour se rassurer (vers le type 3).",
    bienEtre: "S'apaise, fait confiance, devient serein et ouvert (vers le type 9)." },
  7: { nom: "L'épicurien", portrait: "Enthousiaste, curieux, multiplie les projets, fuit l'ennui et la peine.",
    stress: "Devient critique, rigide et donneur de leçons (vers le type 1).",
    bienEtre: "Se pose, approfondit, savoure le calme et la solitude (vers le type 5)." },
  8: { nom: "Le meneur", portrait: "Fort, direct, protecteur, veut garder le contrôle et ne pas dépendre.",
    stress: "Se retire, se méfie, rumine et prépare ses coups en secret (vers le type 5).",
    bienEtre: "Montre sa tendresse, devient généreux et attentionné (vers le type 2)." },
  9: { nom: "Le médiateur", portrait: "Paisible, conciliant, évite les conflits et s'oublie volontiers.",
    stress: "Devient anxieux, soupçonneux et indécis (vers le type 6).",
    bienEtre: "Se mobilise, s'affirme, va au bout de ses projets (vers le type 3)." },
};
