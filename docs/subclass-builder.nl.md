# Een subclass bouwen met Claude

[English](subclass-builder.md)

Met de skill **mpmb-subclass-builder** ontwerp je samen met Claude een eigen D&D 5e-subclass (regels van 2014), in een gewone chat. Aan het eind heb je twee bestanden:

- een `.js`-bestand voor [MPMB's Character Record Sheet](https://flapkan.com/mpmb/charsheets), versie 14.2.0 of nieuwer
- een pdf van je subclass in de opmaak van de officiële boeken

Claude schrijft het script, test het tegen de code van MPMB zelf en legt elke keuze in gewone taal uit.

## Wat je nodig hebt

- **Een Claude-account met skills.** Skills zitten in elk Claude-abonnement.
- **Code-uitvoering aan.** Zet in de instellingen van Claude *Code execution and file creation* aan.
- **Netwerktoegang voor code-uitvoering.** De instelling *Package managers only* is genoeg: die geeft toegang tot `github.com` en npm, waar de skill zijn hulpmiddelen ophaalt. Bij een Team- of Enterprise-abonnement beheert je beheerder deze instelling.
- **MPMB's Character Record Sheet**, versie 14.2.0 of nieuwer, met de WotC-content geladen, en Adobe Acrobat of Acrobat Reader om de sheet te openen. Die heb je nodig voor je eigen test aan het eind.

Een volledige subclass bouwen kost veel berichten, vaak verdeeld over meerdere chats. Dat telt mee voor het verbruik van je abonnement.

## De skill installeren

1. Download `mpmb-subclass-builder.zip` bij de [laatste release](https://github.com/Ripleather/mpmb-subclass-wizard/releases/latest).
2. Ga in Claude naar **Customize > Skills**.
3. Klik op **+**, dan op **Create skill**, dan op **Upload a skill**, en kies het zip-bestand.
4. Controleer of de skill aanstaat in je lijst met skills.

## Starten

Open een nieuwe chat en schrijf *"Ik wil een subclass bouwen"*. Schrijf in je eigen taal: Claude praat met je in die taal en schrijft de tekst op de sheet in het Engels.

Claude controleert eerst of code-uitvoering, netwerktoegang en de hulpmiddelen werken. Ontbreekt er iets, dan zegt Claude wat je moet aanpassen. Daarna zet Claude de generator en de testomgeving klaar. Dat duurt een paar minuten.

## Hoe het werkt

1. **Schets:** de class, de naam, het concept, de toon en de bronnaam die de sheet toont.
2. **Referentie:** je kiest een gepubliceerde subclass waarvan je de pacing volgt: wat elk level geeft en hoe zwaar het weegt.
3. **Level voor level:** je ontwerpt elk level, onderdeel voor onderdeel, naast de onderdelen van je referentie. Elk level is af, inclusief de Engelse tekst op de sheet, voordat het volgende begint.
4. **Balans:** Claude vergelijkt elk level met het middenveld van gepubliceerd materiaal uit 2014, over alle classes heen, en haalt de officiële sheettekst aan waarmee het vergelijkt. De opties van één keuze wegen ongeveer even zwaar. Elke feature wordt beoordeeld op exploratie, combat en roleplay.
5. **Bouwen en testen:** Claude zet het ontwerp om in het `.js`-bestand en draait het in een testomgeving met de echte code van MPMB, op elk level van 1 tot en met 20 en voor elke optie.
6. **Pdf:** Claude maakt de beschrijving in de opmaak van de officiële boeken.
7. **Jouw test:** je importeert het `.js`-bestand in de echte sheet. Zie [Testen in de echte sheet](#testen-in-de-echte-sheet).

Zo werkt Claude met je samen:

- Claude stelt één vraag tegelijk.
- Bij elk besluit geeft Claude de volledige afweging: wat het oplevert, wat het kost en wat de beperkingen zijn.
- Claude verwerkt niets zonder jouw uitdrukkelijke akkoord op de laatste versie van de tekst.
- Vindt Claude iets te zwak of te sterk, dan komt er een concreet alternatief bij.
- Jij beslist. Claude adviseert.

## Je ontwerpbestand

Je ontwerp staat in het `.js`-bestand zelf, als commentaar dat de sheet overslaat. Na elk akkoord stuurt Claude je het bijgewerkte bestand. Bewaar altijd de laatste versie.

Claude meldt het als een chat lang wordt, met de reden erbij. Wil je verder in een nieuwe chat, upload dan je laatste `.js`-bestand en schrijf *"Ga verder met mijn subclass"*. Claude gaat verder waar je gebleven was.

Hetzelfde bestand opent ook in de [subclass-wizard](https://github.com/Ripleather/mpmb-subclass-wizard#the-wizard).

## Testen in de echte sheet

1. Open MPMB's Character Record Sheet met de WotC-content geladen.
2. Importeer je `.js`-bestand via **Add Extra Materials**.
3. Kies je subclass in het class-veld en loop de levels van 1 tot en met 20 door.
4. Controleer of elke feature, optie en waarde verschijnt zoals ontworpen.

Een probleem gevonden? [Meld het als issue](https://github.com/Ripleather/mpmb-subclass-wizard/issues), met je `.js`-bestand erbij.
