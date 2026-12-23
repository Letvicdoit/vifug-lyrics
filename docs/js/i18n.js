/*
 * The website in the visitor's language.
 *
 * Picks the language from, in order: the visitor's own choice (the language
 * menu in the top bar, kept in this browser), the browser's languages, and the
 * visitor's country. The country comes from /api/country (the country the
 * hosting service sees the visit from) or, failing that, the time zone. When
 * the browser asks for a language the site does not have, the country's
 * language is used at once; when the browser asks for English but the country
 * speaks another of the site's languages, a bar asks whether to switch.
 *
 * Text is matched by its English wording, so the pages stay plain English HTML
 * for search engines and for anything not translated yet. Every page is
 * translated whole: the words come from /i18n/<lang>.json, made by machine
 * translation (OPUS-MT, see tools/i18n-translate.py) from the keys
 * tools/site-i18n-extract.cjs reads off the pages, and the hand-written table
 * below wins over them. A sentence that runs through inline elements is one
 * key, its elements numbered: "Click <0>Save</0> to keep it."
 */
(function () {
  var LANGS = [
    ["en", "English"], ["fr", "Français"], ["es", "Español"], ["pt", "Português"], ["de", "Deutsch"], ["sw", "Kiswahili"],
  ];
  var CODES = LANGS.map(function (l) { return l[0]; });
  // Countries by time zone, for when the browser's languages are none of the above.
  var ZONE_LANG = {
    "Africa/Kinshasa": "fr", "Africa/Lubumbashi": "fr", "Africa/Abidjan": "fr", "Africa/Douala": "fr", "Africa/Dakar": "fr",
    "Africa/Bamako": "fr", "Africa/Ouagadougou": "fr", "Africa/Libreville": "fr", "Africa/Brazzaville": "fr", "Africa/Niamey": "fr",
    "Africa/Porto-Novo": "fr", "Africa/Lome": "fr", "Africa/Bujumbura": "fr", "America/Port-au-Prince": "fr", "Europe/Paris": "fr",
    "Europe/Brussels": "fr", "Europe/Madrid": "es", "America/Mexico_City": "es", "America/Bogota": "es", "America/Lima": "es",
    "America/Santiago": "es", "America/Caracas": "es", "America/Argentina/Buenos_Aires": "es", "America/Guatemala": "es",
    "America/Guayaquil": "es", "America/La_Paz": "es", "America/Santo_Domingo": "es", "Africa/Malabo": "es",
    "America/Sao_Paulo": "pt", "America/Manaus": "pt", "America/Fortaleza": "pt", "America/Recife": "pt", "America/Bahia": "pt",
    "Europe/Lisbon": "pt", "Africa/Luanda": "pt", "Africa/Maputo": "pt", "Europe/Berlin": "de", "Europe/Vienna": "de",
    "Europe/Zurich": "de", "Africa/Dar_es_Salaam": "sw", "Africa/Nairobi": "sw", "Africa/Casablanca": "fr", "Africa/Algiers": "fr",
    "Africa/Tunis": "fr", "Africa/Conakry": "fr", "Africa/Ndjamena": "fr", "Africa/Bangui": "fr", "Indian/Antananarivo": "fr",
    "Europe/Luxembourg": "fr", "America/Havana": "es", "America/Tegucigalpa": "es", "America/Asuncion": "es",
    "America/El_Salvador": "es", "America/Managua": "es", "America/Costa_Rica": "es", "America/Panama": "es",
    "America/Montevideo": "es", "America/Puerto_Rico": "es", "Atlantic/Cape_Verde": "pt", "Africa/Bissau": "pt",
  };
  // Countries (two-letter codes) whose people mostly read one of the site's languages.
  var COUNTRY_LANG = {};
  [["fr", "FR BE LU MC CD CG CI CM SN ML BF NE TG BJ GA GN MG TD CF BI DJ KM HT MA DZ TN"],
   ["es", "ES MX CO AR PE VE CL EC GT CU BO DO HN PY SV NI CR PA UY PR GQ"],
   ["pt", "BR PT AO MZ CV GW ST TL"], ["de", "DE AT CH LI"], ["sw", "TZ KE"]].forEach(function (g) {
    g[1].split(" ").forEach(function (c) { COUNTRY_LANG[c] = g[0]; });
  });
  // The bar that offers the country's language, in that language.
  var ASK = {
    fr: ["Ce site existe aussi en français.", "Passer au français", "Garder l’anglais", "This site is also in French."],
    es: ["Este sitio también está en español.", "Cambiar a español", "Seguir en inglés", "This site is also in Spanish."],
    pt: ["Este site também está em português.", "Mudar para português", "Continuar em inglês", "This site is also in Portuguese."],
    de: ["Diese Seite gibt es auch auf Deutsch.", "Auf Deutsch wechseln", "Englisch behalten", "This site is also in German."],
    sw: ["Tovuti hii inapatikana pia kwa Kiswahili.", "Badilisha kuwa Kiswahili", "Endelea kwa Kiingereza", "This site is also in Swahili."],
  };

  // English → [Français, Español, Português, Deutsch, Kiswahili]
  var T = {
    "Tour": ["Visite", "Recorrido", "Tour", "Rundgang", "Ziara"],
    "Features": ["Fonctions", "Funciones", "Recursos", "Funktionen", "Vipengele"],
    "AI follow": ["Suivi IA", "Seguimiento IA", "Acompanhamento IA", "KI-Folgen", "Kufuata kwa AI"],
    "Tablet": ["Tablette", "Tableta", "Tablet", "Tablet", "Tableti"],
    "Over Wi-Fi": ["Par Wi-Fi", "Por Wi-Fi", "Pelo Wi-Fi", "Über WLAN", "Kupitia Wi-Fi"],
    "Streaming": ["Diffusion", "Transmisión", "Transmissão", "Streaming", "Matangazo"],
    "Add-ons": ["Modules", "Complementos", "Complementos", "Erweiterungen", "Viongezi"],
    "Guide": ["Guide", "Guía", "Guia", "Anleitung", "Mwongozo"],
    "FAQ": ["FAQ", "Preguntas", "Perguntas", "FAQ", "Maswali"],
    "Support": ["Soutenir", "Apoyar", "Apoiar", "Unterstützen", "Saidia"],
    "Download free": ["Télécharger gratuitement", "Descargar gratis", "Baixar grátis", "Kostenlos laden", "Pakua bure"],
    "Who it's for": ["Pour qui", "Para quién", "Para quem", "Für wen", "Ni kwa nani"],
    "What's new": ["Nouveautés", "Novedades", "Novidades", "Neuigkeiten", "Mapya"],
    "Blog": ["Blog", "Blog", "Blog", "Blog", "Blogu"],
    "Download": ["Télécharger", "Descargar", "Baixar", "Download", "Pakua"],
    "Contact": ["Contact", "Contacto", "Contato", "Kontakt", "Wasiliana"],
    "Home": ["Accueil", "Inicio", "Início", "Startseite", "Nyumbani"],
    "Free · offline-first · no subscription": ["Gratuit · hors ligne d’abord · sans abonnement", "Gratis · sin conexión primero · sin suscripción", "Grátis · offline em primeiro lugar · sem assinatura", "Kostenlos · offline zuerst · kein Abo", "Bure · hufanya kazi bila mtandao · bila usajili"],
    "Every screen.<br>Every stream.<br><span class=\"live-word\">Live.</span>": [
      "Chaque écran.<br>Chaque diffusion.<br><span class=\"live-word\">En direct.</span>",
      "Cada pantalla.<br>Cada transmisión.<br><span class=\"live-word\">En vivo.</span>",
      "Cada tela.<br>Cada transmissão.<br><span class=\"live-word\">Ao vivo.</span>",
      "Jeder Bildschirm.<br>Jeder Stream.<br><span class=\"live-word\">Live.</span>",
      "Kila skrini.<br>Kila matangazo.<br><span class=\"live-word\">Moja kwa moja.</span>",
    ],
    "Vifug is free live presentation software for churches, media houses and presenters - and for events, schools, studios and broadcasters. Put lyrics, scripture, slides, video and cameras on your screens, and go live to YouTube and Facebook from the same window, with a <b>Preview&nbsp;→&nbsp;Live</b> workflow so nothing goes out until you send it. <b>No internet, no subscription, no watermark.</b>": [
      "Vifug est un logiciel de présentation en direct gratuit pour les églises, les maisons de médias et les présentateurs - et pour les événements, les écoles, les studios et les diffuseurs. Affichez chants, Écritures, diapos, vidéos et caméras sur vos écrans, et diffusez en direct sur YouTube et Facebook depuis la même fenêtre, avec un flux <b>Aperçu&nbsp;→&nbsp;Direct</b> : rien ne sort avant que vous l’envoyiez. <b>Sans internet, sans abonnement, sans filigrane.</b>",
      "Vifug es un software gratuito de presentación en vivo para iglesias, casas de medios y presentadores - y para eventos, escuelas, estudios y emisoras. Ponga letras, Escrituras, diapositivas, video y cámaras en sus pantallas, y transmita en vivo a YouTube y Facebook desde la misma ventana, con un flujo <b>Vista previa&nbsp;→&nbsp;En vivo</b> para que nada salga hasta que usted lo envíe. <b>Sin internet, sin suscripción, sin marca de agua.</b>",
      "Vifug é um software gratuito de apresentação ao vivo para igrejas, produtoras de mídia e apresentadores - e para eventos, escolas, estúdios e emissoras. Coloque letras, Escrituras, slides, vídeo e câmeras nas suas telas, e transmita ao vivo no YouTube e no Facebook da mesma janela, com um fluxo <b>Prévia&nbsp;→&nbsp;Ao vivo</b> para que nada saia até você enviar. <b>Sem internet, sem assinatura, sem marca d’água.</b>",
      "Vifug ist kostenlose Live-Präsentationssoftware für Gemeinden, Medienhäuser und Moderatoren - und für Veranstaltungen, Schulen, Studios und Sender. Bringen Sie Liedtexte, Bibelverse, Folien, Videos und Kameras auf Ihre Bildschirme und streamen Sie live zu YouTube und Facebook aus demselben Fenster, mit einem <b>Vorschau&nbsp;→&nbsp;Live</b>-Ablauf, damit nichts hinausgeht, bevor Sie es senden. <b>Kein Internet, kein Abo, kein Wasserzeichen.</b>",
      "Vifug ni programu ya bure ya kuonyesha moja kwa moja kwa makanisa, vyombo vya habari na watangazaji - na kwa matukio, shule, studio na vituo vya utangazaji. Weka nyimbo, maandiko, slaidi, video na kamera kwenye skrini zako, na tangaza moja kwa moja YouTube na Facebook kutoka dirisha hilo hilo, kwa mtiririko wa <b>Hakiki&nbsp;→&nbsp;Moja kwa moja</b> ili hakuna kinachotoka hadi ukitume. <b>Bila mtandao, bila usajili, bila alama ya maji.</b>",
    ],
    "Download Vifug - free": ["Télécharger Vifug - gratuit", "Descargar Vifug - gratis", "Baixar o Vifug - grátis", "Vifug laden - kostenlos", "Pakua Vifug - bure"],
    "See it in action": ["Voir en action", "Véalo en acción", "Veja em ação", "In Aktion sehen", "Ione ikifanya kazi"],
    "free forever": ["gratuit pour toujours", "gratis para siempre", "grátis para sempre", "für immer kostenlos", "bure milele"],
    "or install from the terminal": ["ou installer depuis le terminal", "o instalar desde la terminal", "ou instalar pelo terminal", "oder im Terminal installieren", "au sakinisha kupitia terminal"],
    "Your whole service in one window": ["Tout votre culte dans une seule fenêtre", "Todo su culto en una sola ventana", "Todo o seu culto numa só janela", "Ihr ganzer Gottesdienst in einem Fenster", "Ibada yako yote katika dirisha moja"],
    "Click a slide to cue it, press Enter to send it to the room. Lay the screen out whichever way suits you - the classic three columns, or a broadcast desk with the two screens across the top.": [
      "Cliquez sur une diapo pour la préparer, appuyez sur Entrée pour l’envoyer dans la salle. Disposez l’écran comme il vous convient - les trois colonnes classiques, ou une régie avec les deux écrans en haut.",
      "Haga clic en una diapositiva para prepararla y pulse Intro para enviarla a la sala. Organice la pantalla como prefiera - las tres columnas clásicas, o una mesa de transmisión con las dos pantallas arriba.",
      "Clique num slide para prepará-lo e pressione Enter para enviá-lo à sala. Organize a tela como preferir - as três colunas clássicas, ou uma mesa de transmissão com as duas telas no topo.",
      "Klicken Sie auf eine Folie, um sie vorzubereiten, und drücken Sie Enter, um sie in den Saal zu senden. Ordnen Sie den Bildschirm, wie es passt - die klassischen drei Spalten oder ein Regiepult mit beiden Bildschirmen oben.",
      "Bofya slaidi kuiandaa, bonyeza Enter kuituma ukumbini. Panga skrini upendavyo - safu tatu za kawaida, au meza ya utangazaji yenye skrini mbili juu.",
    ],
    "Android &amp; iPad": ["Android et iPad", "Android y iPad", "Android e iPad", "Android und iPad", "Android na iPad"],
    "Run the whole service from a tablet": ["Dirigez tout le culte depuis une tablette", "Dirija todo el culto desde una tableta", "Conduza todo o culto de um tablet", "Den ganzen Gottesdienst vom Tablet aus steuern", "Endesha ibada yote kutoka tableti"],
    "The same Vifug, on a tablet you can hold. Songs, Bible, media and the live controls are all there, and nothing needs a computer or an internet connection.": [
      "Le même Vifug, sur une tablette que vous tenez en main. Chants, Bible, médias et commandes du direct sont tous là, sans ordinateur ni connexion internet.",
      "El mismo Vifug, en una tableta que puede sostener. Canciones, Biblia, medios y controles en vivo están ahí, sin computadora ni conexión a internet.",
      "O mesmo Vifug, num tablet que você segura na mão. Músicas, Bíblia, mídia e os controles ao vivo estão lá, sem computador nem internet.",
      "Dasselbe Vifug auf einem Tablet in der Hand. Lieder, Bibel, Medien und die Live-Steuerung sind alle da, ohne Computer und ohne Internet.",
      "Vifug ile ile, kwenye tableti unayoweza kushika. Nyimbo, Biblia, midia na vidhibiti vya moja kwa moja vyote vipo, bila kompyuta wala mtandao.",
    ],
    "Everything on one touch screen": ["Tout sur un seul écran tactile", "Todo en una sola pantalla táctil", "Tudo numa só tela de toque", "Alles auf einem Touchscreen", "Kila kitu kwenye skrini moja ya kugusa"],
    "Over your network": ["Sur votre réseau", "En su red", "Na sua rede", "Über Ihr Netzwerk", "Kupitia mtandao wako"],
    "Send the live screen over Wi-Fi": ["Envoyez l’écran en direct par Wi-Fi", "Envíe la pantalla en vivo por Wi-Fi", "Envie a tela ao vivo pelo Wi-Fi", "Den Live-Bildschirm per WLAN senden", "Tuma skrini ya moja kwa moja kupitia Wi-Fi"],
    "No cables to the front. The tablet shares the live screen on your own Wi-Fi or hotspot, and every screen that opens it shows the service.": [
      "Pas de câbles jusqu’à l’avant. La tablette partage l’écran en direct sur votre Wi-Fi ou point d’accès, et chaque écran qui l’ouvre montre le culte.",
      "Sin cables hasta el frente. La tableta comparte la pantalla en vivo en su Wi-Fi o punto de acceso, y cada pantalla que la abre muestra el culto.",
      "Sem cabos até a frente. O tablet compartilha a tela ao vivo no seu Wi-Fi ou hotspot, e toda tela que a abre mostra o culto.",
      "Keine Kabel nach vorn. Das Tablet teilt den Live-Bildschirm in Ihrem WLAN oder Hotspot, und jeder Bildschirm, der ihn öffnet, zeigt den Gottesdienst.",
      "Hakuna nyaya hadi mbele. Tableti inashiriki skrini ya moja kwa moja kwenye Wi-Fi au hotspot yako, na kila skrini inayoifungua inaonyesha ibada.",
    ],
    "Every screen shows what suits it": ["Chaque écran montre ce qui lui convient", "Cada pantalla muestra lo que le conviene", "Cada tela mostra o que lhe convém", "Jeder Bildschirm zeigt, was zu ihm passt", "Kila skrini inaonyesha kinachoifaa"],
    "Built for any media team": ["Conçu pour toute équipe média", "Hecho para cualquier equipo de medios", "Feito para qualquer equipe de mídia", "Für jedes Medienteam gemacht", "Imetengenezwa kwa kila timu ya midia"],
    "Tell Vifug what it is for on first run - <b>Church</b>, <b>Media &amp; entertainment</b> or <b>Presentations only</b> - and it shows only what that kind of team needs. Switch any time - nothing is deleted.": [
      "Dites à Vifug à quoi il sert au premier lancement - <b>Église</b>, <b>Médias et divertissement</b> ou <b>Présentations seulement</b> - et il ne montre que ce dont ce type d’équipe a besoin. Changez quand vous voulez - rien n’est supprimé.",
      "Diga a Vifug para qué es al abrirlo por primera vez - <b>Iglesia</b>, <b>Medios y entretenimiento</b> o <b>Solo presentaciones</b> - y muestra solo lo que ese equipo necesita. Cambie cuando quiera - no se borra nada.",
      "Diga ao Vifug para que ele serve na primeira vez - <b>Igreja</b>, <b>Mídia e entretenimento</b> ou <b>Só apresentações</b> - e ele mostra só o que essa equipe precisa. Mude quando quiser - nada é apagado.",
      "Sagen Sie Vifug beim ersten Start, wofür es ist - <b>Gemeinde</b>, <b>Medien und Unterhaltung</b> oder <b>Nur Präsentationen</b> - und es zeigt nur, was dieses Team braucht. Jederzeit umschaltbar - nichts wird gelöscht.",
      "Iambie Vifug ni ya nini unapoifungua mara ya kwanza - <b>Kanisa</b>, <b>Midia na burudani</b> au <b>Mawasilisho tu</b> - nayo inaonyesha tu kile timu hiyo inahitaji. Badilisha wakati wowote - hakuna kinachofutwa.",
    ],
    "Churches &amp; ministries": ["Églises et ministères", "Iglesias y ministerios", "Igrejas e ministérios", "Gemeinden und Werke", "Makanisa na huduma"],
    "Events &amp; concerts": ["Événements et concerts", "Eventos y conciertos", "Eventos e shows", "Events und Konzerte", "Matukio na tamasha"],
    "Conferences &amp; schools": ["Conférences et écoles", "Conferencias y escuelas", "Conferências e escolas", "Konferenzen und Schulen", "Mikutano na shule"],
    "Studios &amp; online shows": ["Studios et émissions en ligne", "Estudios y programas en línea", "Estúdios e programas online", "Studios und Online-Shows", "Studio na vipindi vya mtandaoni"],
    "TV &amp; radio stations": ["Chaînes de télé et radios", "Canales de TV y radio", "Emissoras de TV e rádio", "TV- und Radiosender", "Vituo vya TV na redio"],
    "Venues &amp; signage": ["Salles et affichage", "Recintos y señalización", "Locais e sinalização", "Veranstaltungsorte und Beschilderung", "Kumbi na mabango"],
    "Make it look like your church": ["À l’image de votre église", "Que se vea como su iglesia", "Com a cara da sua igreja", "So, wie Ihre Gemeinde aussieht", "Ifanane na kanisa lako"],
    "Design the look once and it follows every song, verse and slide - on the projector and on the stream.": [
      "Créez le style une fois et il suit chaque chant, verset et diapo - au projecteur et dans la diffusion.",
      "Diseñe el aspecto una vez y acompaña cada canción, versículo y diapositiva - en el proyector y en la transmisión.",
      "Crie o visual uma vez e ele acompanha cada música, versículo e slide - no projetor e na transmissão.",
      "Gestalten Sie das Aussehen einmal, und es gilt für jedes Lied, jeden Vers und jede Folie - am Projektor und im Stream.",
      "Buni mwonekano mara moja nao unafuata kila wimbo, mstari na slaidi - kwenye projekta na kwenye matangazo.",
    ],
    "A theme designer you drag, not configure": ["Un concepteur de thèmes qu’on fait glisser, sans réglages", "Un diseñador de temas que se arrastra, no se configura", "Um designer de temas que você arrasta, sem configurar", "Ein Theme-Designer zum Ziehen, nicht zum Einstellen", "Mbunifu wa mandhari unayevuta, si kusanidi"],
    "Scripture beside the preacher": ["L’Écriture à côté du prédicateur", "La Escritura junto al predicador", "A Escritura ao lado do pregador", "Der Bibelvers neben dem Prediger", "Maandiko kando ya mhubiri"],
    "Keep an eye on the output": ["Gardez un œil sur la sortie", "Vigile la salida", "Fique de olho na saída", "Die Ausgabe im Blick", "Angalia kinachoonyeshwa"],
    "Everything a media team needs": ["Tout ce dont une équipe média a besoin", "Todo lo que necesita un equipo de medios", "Tudo o que uma equipe de mídia precisa", "Alles, was ein Medienteam braucht", "Kila kitu timu ya midia inahitaji"],
    "Store words, not slides": ["Des mots, pas des diapos", "Guarde palabras, no diapositivas", "Guarde palavras, não slides", "Worte speichern, keine Folien", "Hifadhi maneno, si slaidi"],
    "Vifug renders slides on the fly, so changing lines-per-slide, theme or language never means rebuilding a deck.": [
      "Vifug crée les diapos à la volée : changer le nombre de lignes, le thème ou la langue n’oblige jamais à tout refaire.",
      "Vifug genera las diapositivas al momento, así que cambiar líneas por diapositiva, tema o idioma nunca obliga a rehacer nada.",
      "O Vifug gera os slides na hora, então mudar linhas por slide, tema ou idioma nunca exige refazer nada.",
      "Vifug erzeugt Folien im Moment, daher heißt ein Wechsel von Zeilen pro Folie, Thema oder Sprache nie, alles neu zu bauen.",
      "Vifug hutengeneza slaidi papo hapo, kwa hivyo kubadilisha mistari kwa slaidi, mandhari au lugha hakumaanishi kujenga upya.",
    ],
    "Go live from the app": ["Direct depuis l’application", "En vivo desde la aplicación", "Ao vivo pelo aplicativo", "Live aus der App", "Tangaza kutoka programu"],
    "Preview → Live stage": ["Étape Aperçu → Direct", "Vista previa → En vivo", "Prévia → Ao vivo", "Vorschau → Live", "Hakiki → Moja kwa moja"],
    "Two operator layouts": ["Deux dispositions d’opérateur", "Dos diseños de operador", "Dois layouts de operador", "Zwei Bedienlayouts", "Mipangilio miwili ya mwendeshaji"],
    "Offline Bible engine": ["Bible hors ligne", "Biblia sin conexión", "Bíblia offline", "Offline-Bibel", "Biblia bila mtandao"],
    "Slides &amp; PowerPoint import": ["Diapos et import PowerPoint", "Diapositivas e importación de PowerPoint", "Slides e importação de PowerPoint", "Folien und PowerPoint-Import", "Slaidi na kuleta PowerPoint"],
    "Service plans": ["Programmes de culte", "Programas del culto", "Programas do culto", "Gottesdienstabläufe", "Mipango ya ibada"],
    "Native NDI &amp; OBS": ["NDI et OBS intégrés", "NDI y OBS nativos", "NDI e OBS nativos", "NDI und OBS integriert", "NDI na OBS ndani"],
    "Announcement ticker": ["Bandeau d’annonces", "Cinta de anuncios", "Faixa de avisos", "Laufschrift für Ansagen", "Ukanda wa matangazo"],
    "Multi-language lyrics": ["Chants en plusieurs langues", "Letras en varios idiomas", "Letras em vários idiomas", "Liedtexte in mehreren Sprachen", "Nyimbo kwa lugha nyingi"],
    "AI auto-follow": ["Suivi auto par IA", "Seguimiento automático con IA", "Acompanhamento automático com IA", "KI-Auto-Folgen", "Kufuata kiotomatiki kwa AI"],
    "Remote &amp; stage display": ["Télécommande et écran de scène", "Control remoto y pantalla de escenario", "Controle remoto e tela de palco", "Fernbedienung und Bühnenanzeige", "Rimoti na skrini ya jukwaa"],
    "Live video &amp; capture cards": ["Vidéo en direct et cartes d’acquisition", "Video en vivo y capturadoras", "Vídeo ao vivo e placas de captura", "Live-Video und Capture-Karten", "Video ya moja kwa moja na kadi za kunasa"],
    "Media &amp; live capture": ["Médias et capture en direct", "Medios y captura en vivo", "Mídia e captura ao vivo", "Medien und Live-Capture", "Midia na kunasa moja kwa moja"],
    "Sound that reaches the room": ["Un son qui remplit la salle", "Sonido que llega a la sala", "Som que chega à sala", "Ton, der den Saal erreicht", "Sauti inayofika ukumbini"],
    "Screens that differ": ["Des écrans différents", "Pantallas distintas", "Telas diferentes", "Unterschiedliche Bildschirme", "Skrini tofauti"],
    "Service timer": ["Minuteur du culte", "Temporizador del culto", "Cronômetro do culto", "Gottesdienst-Timer", "Kipima muda cha ibada"],
    "Media library": ["Médiathèque", "Biblioteca de medios", "Biblioteca de mídia", "Medienbibliothek", "Maktaba ya midia"],
    "Phone camera &amp; screen cast": ["Caméra du téléphone et partage d’écran", "Cámara del teléfono y transmisión de pantalla", "Câmera do celular e espelhamento de tela", "Handykamera und Bildschirmübertragung", "Kamera ya simu na kutuma skrini"],
    "Visual theme designer": ["Concepteur visuel de thèmes", "Diseñador visual de temas", "Designer visual de temas", "Visueller Theme-Designer", "Mbunifu wa mandhari kwa kuona"],
    "Visuals on the beat": ["Visuels en rythme", "Visuales al ritmo", "Visuais no ritmo", "Visuals im Takt", "Picha kwa mdundo"],
    "Lower thirds &amp; broadcast layouts": ["Bandeaux et mises en page de diffusion", "Tercios inferiores y diseños de transmisión", "Terços inferiores e layouts de transmissão", "Bauchbinden und Sendelayouts", "Mikanda ya chini na mipangilio ya utangazaji"],
    "Your own Bible versions": ["Vos propres versions de la Bible", "Sus propias versiones de la Biblia", "Suas próprias versões da Bíblia", "Eigene Bibelübersetzungen", "Matoleo yako mwenyewe ya Biblia"],
    "Smart lyric import &amp; song search": ["Import intelligent et recherche de chants", "Importación inteligente y búsqueda de canciones", "Importação inteligente e busca de músicas", "Intelligenter Import und Liedsuche", "Kuleta nyimbo kwa akili na kutafuta"],
    "Church, media or presentations": ["Église, médias ou présentations", "Iglesia, medios o presentaciones", "Igreja, mídia ou apresentações", "Gemeinde, Medien oder Präsentationen", "Kanisa, midia au mawasilisho"],
    "Send to any screen": ["Vers n’importe quel écran", "A cualquier pantalla", "Para qualquer tela", "Auf jeden Bildschirm", "Tuma kwa skrini yoyote"],
    "Your logo on the live screen": ["Votre logo à l’écran", "Su logo en pantalla", "Seu logo na tela", "Ihr Logo auf dem Bildschirm", "Nembo yako kwenye skrini"],
    "A guided first run": ["Un premier lancement guidé", "Un primer inicio guiado", "Um primeiro uso guiado", "Ein geführter erster Start", "Mwanzo wenye mwongozo"],
    "Bring your library with you": ["Apportez votre bibliothèque", "Traiga su biblioteca", "Traga sua biblioteca", "Bringen Sie Ihre Bibliothek mit", "Leta maktaba yako"],
    "Run it from the keyboard": ["Tout au clavier", "Todo desde el teclado", "Tudo pelo teclado", "Alles per Tastatur", "Endesha kwa kibodi"],
    "Record the service": ["Enregistrez le culte", "Grabe el culto", "Grave o culto", "Gottesdienst aufnehmen", "Rekodi ibada"],
    "Speech recognition on your computer": ["Reconnaissance vocale sur votre ordinateur", "Reconocimiento de voz en su computadora", "Reconhecimento de voz no seu computador", "Spracherkennung auf Ihrem Computer", "Utambuzi wa sauti kwenye kompyuta yako"],
    "Live history": ["Historique du direct", "Historial en vivo", "Histórico ao vivo", "Live-Verlauf", "Historia ya moja kwa moja"],
    "Tells you about updates, quietly": ["Vous prévient des mises à jour, discrètement", "Le avisa de las actualizaciones, sin molestar", "Avisa das atualizações, discretamente", "Meldet Updates, unaufdringlich", "Inakujulisha masasisho, kimya kimya"],
    "Show all features": ["Voir toutes les fonctions", "Ver todas las funciones", "Ver todos os recursos", "Alle Funktionen zeigen", "Onyesha vipengele vyote"],
    "The core idea": ["L’idée de base", "La idea central", "A ideia central", "Die Grundidee", "Wazo kuu"],
    "See it before the room does": ["Voyez-le avant la salle", "Véalo antes que la sala", "Veja antes da sala", "Sehen Sie es vor dem Saal", "Kione kabla ukumbi haujakiona"],
    "Two stages, one output. Line up what’s next in private, then commit it to every screen the moment it’s right.": [
      "Deux étapes, une sortie. Préparez la suite en privé, puis envoyez-la à tous les écrans au bon moment.",
      "Dos etapas, una salida. Prepare lo siguiente en privado y envíelo a todas las pantallas en el momento justo.",
      "Duas etapas, uma saída. Prepare o próximo em particular e envie para todas as telas na hora certa.",
      "Zwei Stufen, eine Ausgabe. Bereiten Sie das Nächste privat vor und schicken Sie es im richtigen Moment auf alle Bildschirme.",
      "Hatua mbili, onyesho moja. Andaa kinachofuata faraghani, kisha kitume kwa kila skrini wakati unaofaa.",
    ],
    "Let Vifug follow the service": ["Laissez Vifug suivre le culte", "Deje que Vifug siga el culto", "Deixe o Vifug acompanhar o culto", "Lassen Sie Vifug dem Gottesdienst folgen", "Acha Vifug ifuate ibada"],
    "Vifug listens to the room and keeps the screen with the service: song slides advance as they are sung, and scripture comes up as the preacher reads or quotes it. You stay in charge of what goes live.": [
      "Vifug écoute la salle et garde l’écran au rythme du culte : les diapos avancent pendant qu’on chante, et l’Écriture apparaît quand le prédicateur la lit ou la cite. Vous gardez la main sur ce qui passe en direct.",
      "Vifug escucha la sala y mantiene la pantalla al ritmo del culto: las diapositivas avanzan mientras se canta, y la Escritura aparece cuando el predicador la lee o la cita. Usted decide lo que sale en vivo.",
      "O Vifug ouve a sala e mantém a tela no ritmo do culto: os slides avançam enquanto se canta, e a Escritura aparece quando o pregador lê ou cita. Você continua no controle do que vai ao ar.",
      "Vifug hört in den Saal und hält den Bildschirm beim Gottesdienst: Liedfolien laufen mit dem Gesang weiter, und Bibelverse erscheinen, wenn der Prediger sie liest oder zitiert. Sie behalten die Kontrolle darüber, was live geht.",
      "Vifug husikiliza ukumbi na kuweka skrini pamoja na ibada: slaidi za nyimbo husonga zinapoimbwa, na maandiko hutokea mhubiri anaposoma au kunukuu. Wewe ndiye unaamua kinachoonyeshwa.",
    ],
    "Lyrics follow the singing": ["Les paroles suivent le chant", "La letra sigue al canto", "A letra acompanha o canto", "Der Text folgt dem Gesang", "Maneno yanafuata uimbaji"],
    "Three ways to find a verse": ["Trois façons de trouver un verset", "Tres formas de encontrar un versículo", "Três jeitos de achar um versículo", "Drei Wege, einen Vers zu finden", "Njia tatu za kupata mstari"],
    "Online or on your own computer": ["En ligne ou sur votre ordinateur", "En línea o en su computadora", "Online ou no seu computador", "Online oder auf Ihrem Computer", "Mtandaoni au kwenye kompyuta yako"],
    "The stage screen follows too": ["L’écran de scène suit aussi", "La pantalla del escenario también sigue", "A tela do palco também acompanha", "Auch die Bühnenanzeige folgt", "Skrini ya jukwaa nayo inafuata"],
    "How to set it up": ["Comment le configurer", "Cómo configurarlo", "Como configurar", "So richten Sie es ein", "Jinsi ya kuiweka"],
    "Get a Deepgram key": ["Obtenir une clé Deepgram", "Obtener una clave de Deepgram", "Obter uma chave Deepgram", "Deepgram-Schlüssel holen", "Pata ufunguo wa Deepgram"],
    "Up and running in minutes": ["Prêt en quelques minutes", "Listo en minutos", "Pronto em minutos", "In Minuten startklar", "Tayari kwa dakika chache"],
    "Three steps to Sunday": ["Trois étapes jusqu’au dimanche", "Tres pasos hasta el domingo", "Três passos até domingo", "Drei Schritte bis Sonntag", "Hatua tatu hadi Jumapili"],
    "Install &amp; import": ["Installer et importer", "Instalar e importar", "Instalar e importar", "Installieren und importieren", "Sakinisha na leta"],
    "Cue your service": ["Préparez votre culte", "Prepare su culto", "Prepare o seu culto", "Gottesdienst vorbereiten", "Andaa ibada yako"],
    "Output everywhere": ["Sortie partout", "Salida en todas partes", "Saída em todo lugar", "Ausgabe überall", "Onyesha kila mahali"],
    "Streaming &amp; NDI": ["Diffusion et NDI", "Transmisión y NDI", "Transmissão e NDI", "Streaming und NDI", "Matangazo na NDI"],
    "One output, every screen": ["Une sortie, tous les écrans", "Una salida, todas las pantallas", "Uma saída, todas as telas", "Eine Ausgabe, jeder Bildschirm", "Onyesho moja, kila skrini"],
    "Questions": ["Questions", "Preguntas", "Perguntas", "Fragen", "Maswali"],
    "Good to know": ["Bon à savoir", "Conviene saber", "Bom saber", "Gut zu wissen", "Ni vizuri kujua"],
    "Get in touch": ["Contactez-nous", "Contáctenos", "Fale conosco", "Kontakt aufnehmen", "Wasiliana nasi"],
    "Tell us what your church needs": ["Dites-nous ce dont votre église a besoin", "Cuéntenos lo que necesita su iglesia", "Conte o que sua igreja precisa", "Sagen Sie uns, was Ihre Gemeinde braucht", "Tuambie kanisa lako linahitaji nini"],
    "Bug reports, feature ideas, or a question about running Vifug in your building. Most of what the app can do started as a message from a media team.": [
      "Bogues, idées de fonctions ou une question sur Vifug dans votre bâtiment. La plupart de ce que fait l’application est né d’un message d’une équipe média.",
      "Errores, ideas o una pregunta sobre cómo usar Vifug en su edificio. Casi todo lo que hace la aplicación empezó como un mensaje de un equipo de medios.",
      "Erros, ideias de recursos ou uma dúvida sobre usar o Vifug no seu prédio. Quase tudo o que o app faz começou como uma mensagem de uma equipe de mídia.",
      "Fehlermeldungen, Ideen oder eine Frage zu Vifug bei Ihnen vor Ort. Das meiste, was die App kann, begann als Nachricht eines Medienteams.",
      "Ripoti za hitilafu, mawazo ya vipengele, au swali kuhusu kutumia Vifug kwenu. Mengi ambayo programu inafanya yalianza kama ujumbe kutoka timu ya midia.",
    ],
    "Send message": ["Envoyer le message", "Enviar mensaje", "Enviar mensagem", "Nachricht senden", "Tuma ujumbe"],
    "Get started": ["Commencer", "Empezar", "Começar", "Loslegen", "Anza"],
    "Your next service, one download away": ["Votre prochain culte, à un téléchargement près", "Su próximo culto, a una descarga", "Seu próximo culto, a um download", "Ihr nächster Gottesdienst, nur einen Download entfernt", "Ibada yako ijayo, upakuaji mmoja tu"],
    "Free forever, for churches, media houses and presenters. Windows, macOS and Linux - with the whole library already inside - and a <a href=\"/download#tablets\">tablet app</a> for Android and iPad.": [
      "Gratuit pour toujours, pour les églises, maisons de médias et présentateurs. Windows, macOS et Linux - avec toute la bibliothèque incluse - et une <a href=\"/download#tablets\">application tablette</a> pour Android et iPad.",
      "Gratis para siempre, para iglesias, casas de medios y presentadores. Windows, macOS y Linux - con toda la biblioteca incluida - y una <a href=\"/download#tablets\">aplicación para tableta</a> para Android y iPad.",
      "Grátis para sempre, para igrejas, produtoras e apresentadores. Windows, macOS e Linux - com toda a biblioteca incluída - e um <a href=\"/download#tablets\">app para tablet</a> para Android e iPad.",
      "Für immer kostenlos, für Gemeinden, Medienhäuser und Moderatoren. Windows, macOS und Linux - mit der ganzen Bibliothek an Bord - und eine <a href=\"/download#tablets\">Tablet-App</a> für Android und iPad.",
      "Bure milele, kwa makanisa, vyombo vya habari na watangazaji. Windows, macOS na Linux - pamoja na maktaba yote ndani - na <a href=\"/download#tablets\">programu ya tableti</a> kwa Android na iPad.",
    ],
    "Download Vifug": ["Télécharger Vifug", "Descargar Vifug", "Baixar o Vifug", "Vifug laden", "Pakua Vifug"],
    "Read the guide": ["Lire le guide", "Leer la guía", "Ler o guia", "Anleitung lesen", "Soma mwongozo"],
    "Get the add-ons": ["Obtenir les modules", "Obtener los complementos", "Baixar os complementos", "Erweiterungen holen", "Pata viongezi"],
    "Or install from the terminal. macOS and Linux:": ["Ou installez depuis le terminal. macOS et Linux :", "O instale desde la terminal. macOS y Linux:", "Ou instale pelo terminal. macOS e Linux:", "Oder im Terminal installieren. macOS und Linux:", "Au sakinisha kupitia terminal. macOS na Linux:"],
    "Vifug · Free live presentation software · Made by Victor Abah · All rights reserved": [
      "Vifug · Logiciel de présentation en direct gratuit · Créé par Victor Abah · Tous droits réservés",
      "Vifug · Software gratuito de presentación en vivo · Hecho por Victor Abah · Todos los derechos reservados",
      "Vifug · Software gratuito de apresentação ao vivo · Feito por Victor Abah · Todos os direitos reservados",
      "Vifug · Kostenlose Live-Präsentationssoftware · Von Victor Abah · Alle Rechte vorbehalten",
      "Vifug · Programu ya bure ya kuonyesha moja kwa moja · Imetengenezwa na Victor Abah · Haki zote zimehifadhiwa",
    ],
    "Support us": ["Nous soutenir", "Apóyenos", "Apoie-nos", "Unterstützen Sie uns", "Tusaidie"],
    "← Back to home": ["← Retour à l’accueil", "← Volver al inicio", "← Voltar ao início", "← Zur Startseite", "← Rudi nyumbani"],
    "Free forever · no account · no watermark": ["Gratuit pour toujours · sans compte · sans filigrane", "Gratis para siempre · sin cuenta · sin marca de agua", "Grátis para sempre · sem conta · sem marca d’água", "Für immer kostenlos · kein Konto · kein Wasserzeichen", "Bure milele · bila akaunti · bila alama ya maji"],
    "Select your operating system": ["Choisissez votre système", "Elija su sistema operativo", "Escolha seu sistema operacional", "Wählen Sie Ihr Betriebssystem", "Chagua mfumo wako wa uendeshaji"],
    "Release notes ↗": ["Notes de version ↗", "Notas de la versión ↗", "Notas da versão ↗", "Versionshinweise ↗", "Maelezo ya toleo ↗"],
    "Download the installer": ["Télécharger l’installateur", "Descargar el instalador", "Baixar o instalador", "Installer laden", "Pakua kisakinishi"],
    "Download the DMG": ["Télécharger le DMG", "Descargar el DMG", "Baixar o DMG", "DMG laden", "Pakua DMG"],
    "Download the AppImage": ["Télécharger l’AppImage", "Descargar el AppImage", "Baixar o AppImage", "AppImage laden", "Pakua AppImage"],
    "Vifug on a tablet or phone": ["Vifug sur tablette ou téléphone", "Vifug en tableta o teléfono", "Vifug no tablet ou celular", "Vifug auf Tablet oder Handy", "Vifug kwenye tableti au simu"],
    "Android tablet or phone": ["Tablette ou téléphone Android", "Tableta o teléfono Android", "Tablet ou celular Android", "Android-Tablet oder -Handy", "Tableti au simu ya Android"],
    "Download the APK": ["Télécharger l’APK", "Descargar el APK", "Baixar o APK", "APK laden", "Pakua APK"],
    "iPad or iPhone": ["iPad ou iPhone", "iPad o iPhone", "iPad ou iPhone", "iPad oder iPhone", "iPad au iPhone"],
    "Download the iPad file": ["Télécharger le fichier iPad", "Descargar el archivo para iPad", "Baixar o arquivo do iPad", "iPad-Datei laden", "Pakua faili ya iPad"],
    "Vifug TV for Android TV": ["Vifug TV pour Android TV", "Vifug TV para Android TV", "Vifug TV para Android TV", "Vifug TV für Android TV", "Vifug TV kwa Android TV"],
    "Download Vifug TV": ["Télécharger Vifug TV", "Descargar Vifug TV", "Baixar o Vifug TV", "Vifug TV laden", "Pakua Vifug TV"],
    "Put it on the TV": ["Installez-le sur la télé", "Instálelo en la TV", "Coloque na TV", "Auf den Fernseher bringen", "Iweke kwenye TV"],
    "After it downloads": ["Après le téléchargement", "Después de descargar", "Depois de baixar", "Nach dem Download", "Baada ya kupakua"],
    "Check what you downloaded": ["Vérifiez ce que vous avez téléchargé", "Compruebe lo que descargó", "Confira o que baixou", "Download prüfen", "Hakiki ulichopakua"],
    "Or run it in a browser - nothing to install": ["Ou utilisez-le dans un navigateur - rien à installer", "O úselo en un navegador - nada que instalar", "Ou use no navegador - nada para instalar", "Oder im Browser nutzen - nichts zu installieren", "Au itumie kwenye kivinjari - hakuna cha kusakinisha"],
    "Open the web app ↗": ["Ouvrir l’application web ↗", "Abrir la aplicación web ↗", "Abrir o app web ↗", "Web-App öffnen ↗", "Fungua programu ya wavuti ↗"],
    "VLyrics, VTheme and Vlume": ["VLyrics, VTheme et Vlume", "VLyrics, VTheme y Vlume", "VLyrics, VTheme e Vlume", "VLyrics, VTheme und Vlume", "VLyrics, VTheme na Vlume"],
    "Three parts of Vifug that also work as apps of their own. Each opens from its own icon, but it is still Vifug underneath: the same songs, themes, media and screens.": [
      "Trois parties de Vifug qui fonctionnent aussi comme des applications à part. Chacune s’ouvre depuis sa propre icône, mais c’est toujours Vifug : les mêmes chants, thèmes, médias et écrans.",
      "Tres partes de Vifug que también funcionan como aplicaciones propias. Cada una se abre desde su icono, pero sigue siendo Vifug: las mismas canciones, temas, medios y pantallas.",
      "Três partes do Vifug que também funcionam como apps próprios. Cada uma abre pelo seu ícone, mas continua sendo o Vifug: as mesmas músicas, temas, mídias e telas.",
      "Drei Teile von Vifug, die auch als eigene Apps laufen. Jede öffnet sich über ihr eigenes Symbol, ist aber darunter Vifug: dieselben Lieder, Themen, Medien und Bildschirme.",
      "Sehemu tatu za Vifug zinazofanya kazi pia kama programu zenyewe. Kila moja inafunguka kwa ikoni yake, lakini bado ni Vifug: nyimbo, mandhari, midia na skrini zile zile.",
    ],
    "iPad and iPhone": ["iPad et iPhone", "iPad y iPhone", "iPad e iPhone", "iPad und iPhone", "iPad na iPhone"],
    "See them working": ["Voyez-les en action", "Véalos en acción", "Veja funcionando", "So arbeiten sie", "Ziione zikifanya kazi"],
    "How the add-ons work with Vifug": ["Comment les modules fonctionnent avec Vifug", "Cómo funcionan los complementos con Vifug", "Como os complementos funcionam com o Vifug", "Wie die Erweiterungen mit Vifug arbeiten", "Jinsi viongezi vinavyofanya kazi na Vifug"],
    "Read the add-ons guide, with videos": ["Lire le guide des modules, avec vidéos", "Leer la guía de complementos, con videos", "Ler o guia dos complementos, com vídeos", "Anleitung zu den Erweiterungen, mit Videos", "Soma mwongozo wa viongezi, na video"],
    "Support Vifug": ["Soutenir Vifug", "Apoyar a Vifug", "Apoiar o Vifug", "Vifug unterstützen", "Saidia Vifug"],
    "Help keep Vifug going": ["Aidez Vifug à continuer", "Ayude a que Vifug siga adelante", "Ajude o Vifug a continuar", "Helfen Sie, Vifug am Laufen zu halten", "Saidia Vifug iendelee"],
    "Vifug is built and looked after by one person, for churches and media teams of every size. If it has saved your team time, there are several ways to help. Pick any that suit you, tell us a little about yourself, and we will get back to you.": [
      "Vifug est créé et entretenu par une seule personne, pour les églises et équipes média de toute taille. S’il a fait gagner du temps à votre équipe, il y a plusieurs façons d’aider. Choisissez celle qui vous convient, présentez-vous un peu, et nous vous répondrons.",
      "Vifug lo hace y mantiene una sola persona, para iglesias y equipos de medios de cualquier tamaño. Si le ha ahorrado tiempo a su equipo, hay varias formas de ayudar. Elija la que le convenga, cuéntenos un poco de usted y le responderemos.",
      "O Vifug é feito e mantido por uma só pessoa, para igrejas e equipes de mídia de todo tamanho. Se ele poupou tempo à sua equipe, há várias formas de ajudar. Escolha a que preferir, conte um pouco sobre você e responderemos.",
      "Vifug wird von einer einzigen Person gebaut und gepflegt, für Gemeinden und Medienteams jeder Größe. Wenn es Ihrem Team Zeit gespart hat, gibt es mehrere Wege zu helfen. Wählen Sie, was passt, erzählen Sie uns kurz von sich, und wir melden uns.",
      "Vifug imejengwa na inatunzwa na mtu mmoja, kwa makanisa na timu za midia za kila ukubwa. Kama imeokoa muda wa timu yako, kuna njia kadhaa za kusaidia. Chagua inayokufaa, tuambie kidogo kukuhusu, nasi tutakujibu.",
    ],
    "Give now": ["Donner maintenant", "Donar ahora", "Doar agora", "Jetzt spenden", "Toa sasa"],
    "Give ₦5,000": ["Donner 5 000 ₦", "Donar ₦5.000", "Doar ₦5.000", "₦5.000 spenden", "Toa ₦5,000"],
    "Give once": ["Donner une fois", "Donar una vez", "Doar uma vez", "Einmal spenden", "Toa mara moja"],
    "Give monthly": ["Donner chaque mois", "Donar cada mes", "Doar todo mês", "Monatlich spenden", "Toa kila mwezi"],
    "Sponsor as a church or business": ["Parrainer en tant qu’église ou entreprise", "Patrocinar como iglesia o empresa", "Patrocinar como igreja ou empresa", "Als Gemeinde oder Firma fördern", "Dhamini kama kanisa au biashara"],
    "Give your time or skills": ["Donnez de votre temps ou vos compétences", "Done su tiempo o habilidades", "Doe seu tempo ou habilidades", "Zeit oder Fähigkeiten schenken", "Toa muda au ujuzi wako"],
    "Spread the word": ["Faites-le connaître", "Corra la voz", "Divulgue", "Weitersagen", "Eneza habari"],
    "Something else": ["Autre chose", "Otra cosa", "Outra coisa", "Etwas anderes", "Kitu kingine"],
    "Tell us how you would like to help": ["Dites-nous comment vous aimeriez aider", "Cuéntenos cómo le gustaría ayudar", "Conte como gostaria de ajudar", "Sagen Sie uns, wie Sie helfen möchten", "Tuambie ungependa kusaidia vipi"],
    "Prefer to give right now? Buy us a coffee": ["Vous préférez donner tout de suite ? Offrez-nous un café", "¿Prefiere donar ahora? Invítenos un café", "Prefere doar agora? Pague-nos um café", "Lieber gleich spenden? Spendieren Sie uns einen Kaffee", "Ungependa kutoa sasa hivi? Tununulie kahawa"],
    "Share Vifug with a church": ["Partagez Vifug avec une église", "Comparta Vifug con una iglesia", "Compartilhe o Vifug com uma igreja", "Vifug mit einer Gemeinde teilen", "Shiriki Vifug na kanisa"],
    "We'd love to hear from you": ["Nous serions ravis d’avoir de vos nouvelles", "Nos encantaría saber de usted", "Adoraríamos ouvir você", "Wir freuen uns auf Ihre Nachricht", "Tungependa kusikia kutoka kwako"],
    "Contact us": ["Nous contacter", "Contáctenos", "Fale conosco", "Kontakt", "Wasiliana nasi"],
    "Report a bug": ["Signaler un bogue", "Informar de un error", "Relatar um erro", "Fehler melden", "Ripoti hitilafu"],
    "Request a feature": ["Demander une fonction", "Pedir una función", "Pedir um recurso", "Funktion wünschen", "Omba kipengele"],
    "General enquiries": ["Questions générales", "Consultas generales", "Dúvidas gerais", "Allgemeine Anfragen", "Maswali ya jumla"],
    "Feedback &amp; suggestions": ["Avis et suggestions", "Opiniones y sugerencias", "Opiniões e sugestões", "Feedback und Vorschläge", "Maoni na mapendekezo"],
    "Support the project": ["Soutenir le projet", "Apoyar el proyecto", "Apoiar o projeto", "Das Projekt unterstützen", "Saidia mradi"],
  };

  var KEY = "vifug-lang";
  var INLINE = { B: 1, STRONG: 1, EM: 1, I: 1, U: 1, KBD: 1, CODE: 1, A: 1, SPAN: 1, SMALL: 1, MARK: 1, ABBR: 1, BR: 1, SUP: 1, SUB: 1, Q: 1, CITE: 1, TIME: 1 };
  var ATOMIC = { BR: 1, KBD: 1, CODE: 1 };
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, SVG: 1, svg: 1, CANVAS: 1, VIDEO: 1, AUDIO: 1, IFRAME: 1, NOSCRIPT: 1, TEMPLATE: 1, PRE: 1, SELECT: 1 };
  var ATTRS = ["alt", "title", "aria-label", "placeholder"];
  var norm = function (s) { return s.replace(/\s+/g, " ").trim(); };
  var dict = {};     // English -> translation, for the language in force
  var pats = [];     // [regex, key] for keys with {0} places
  var lang = "en";
  var texts = new WeakMap(); // Text -> {orig, shown}
  var attrs = new WeakMap(); // Element -> {attr: {orig, shown}}

  function english(n) { var s = texts.get(n); return s && n.data === s.shown ? s.orig : n.data; }
  function show(n, v, orig) { if (n.data !== v) n.data = v; texts.set(n, { orig: orig, shown: v }); }
  function skipEl(e) {
    return SKIP[e.tagName] || SKIP[e.tagName.toUpperCase()] || e.getAttribute("translate") === "no" || e.hasAttribute("data-no-i18n") || e.id === "lang-pick" || (e.classList && e.classList.contains("brand"));
  }

  // An element whose children are text and simple inline elements, as one sentence.
  function phrase(el) {
    var key = "", slots = [[]], inner = [];
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) { key += english(c); slots[slots.length - 1].push(c); }
      else if (c.nodeType === 1) {
        var tag = c.tagName.toUpperCase();
        if (!INLINE[tag] || c.getAttribute("translate") === "no" || c.hasAttribute("id")) return null;
        var n = inner.length;
        if (ATOMIC[tag]) key += "<" + n + "/>";
        else {
          var t = "";
          for (var g = c.firstChild; g; g = g.nextSibling) { if (g.nodeType !== 3) return null; t += english(g); }
          key += "<" + n + ">" + t + "</" + n + ">";
        }
        inner.push(c); slots.push([]);
      } else if (c.nodeType !== 8) return null;
    }
    return { key: norm(key), slots: slots, inner: inner };
  }

  function lookup(text) {
    if (Object.prototype.hasOwnProperty.call(dict, text)) return dict[text];
    for (var i = 0; i < pats.length; i++) {
      var m = pats[i][0].exec(text);
      if (m) return dict[pats[i][1]].replace(/\{(\d+)\}/g, function (x, k) { return m[+k + 1] != null ? m[+k + 1] : x; });
    }
    return null;
  }

  function writePhrase(p, out) {
    var parts = out.split(/(<\d+\/>|<\d+>[\s\S]*?<\/\d+>)/), gaps = [""], insides = [], next = 0;
    for (var i = 0; i < parts.length; i++) {
      var m = /^<(\d+)(?:\/>|>([\s\S]*?)<\/\d+>)$/.exec(parts[i]);
      if (m) { if (+m[1] !== next) return false; insides.push(m[2] || ""); gaps.push(""); next++; }
      else gaps[gaps.length - 1] += parts[i];
    }
    if (next !== p.inner.length) return false;
    for (i = 0; i < gaps.length; i++) {
      if (!p.slots[i].length && gaps[i].trim()) {
        var to = p.slots[i - 1] && p.slots[i - 1].length ? i - 1 : p.slots[i + 1] && p.slots[i + 1].length ? i + 1 : -1;
        if (to < 0) return false;
        gaps[to] = to < i ? gaps[to] + " " + gaps[i] : gaps[i] + " " + gaps[to];
        gaps[i] = "";
      }
    }
    p.slots.forEach(function (nodes, i) {
      nodes.forEach(function (n, j) {
        var orig = english(n), g = gaps[i].trim();
        var lead = j === 0 ? /^\s*/.exec(orig)[0] : "", trail = j === nodes.length - 1 ? /\s*$/.exec(orig)[0] : "";
        show(n, j === 0 ? (g ? lead + g + trail : orig.trim() ? trail : orig) : "", orig);
      });
    });
    p.inner.forEach(function (e, i) {
      if (ATOMIC[e.tagName.toUpperCase()]) return;
      var t = e.firstChild;
      if (!t || t.nodeType !== 3) return;
      show(t, insides[i], english(t));
    });
    return true;
  }

  function textNode(n) {
    var orig = english(n), key = norm(orig);
    var out = key && /[A-Za-z]/.test(key) && lang !== "en" ? lookup(key) : null;
    if (out == null) { if (texts.has(n)) show(n, orig, orig); return; }
    show(n, /^\s*/.exec(orig)[0] + out + /\s*$/.exec(orig)[0], orig);
  }

  function attrsOf(e) {
    for (var i = 0; i < ATTRS.length; i++) {
      var a = ATTRS[i], cur = e.getAttribute(a);
      if (cur == null) continue;
      var m = attrs.get(e) || {}, s = m[a];
      var orig = s && cur === s.shown ? s.orig : cur;
      var out = lang !== "en" && /[A-Za-z]/.test(orig) ? lookup(norm(orig)) : null;
      var v = out == null ? orig : out;
      if (cur !== v) e.setAttribute(a, v);
      m[a] = { orig: orig, shown: v }; attrs.set(e, m);
    }
  }

  // collect: gather keys instead of translating (tools/site-i18n-extract.cjs).
  function unit(el, collect, fromParent) {
    if (skipEl(el)) {
      if (/^(INPUT|TEXTAREA)$/.test(el.tagName) && el.getAttribute("translate") !== "no") {
        if (collect) { var ph = el.getAttribute("placeholder"); if (ph) collect[norm(ph)] = 1; } else attrsOf(el);
      }
      return;
    }
    if (collect) ATTRS.forEach(function (a) { var v = el.getAttribute(a); if (v && /[A-Za-z]{2}/.test(v)) collect[norm(v)] = 1; });
    else attrsOf(el);
    var up = el.parentElement;
    if (!fromParent && !collect && INLINE[el.tagName.toUpperCase()] && up && !skipEl(up)) {
      var pp = phrase(up);
      if (pp && pp.inner.length) return unit(up, collect);
    }
    var p = phrase(el);
    if (p && (p.inner.length || p.slots[0].length > 1) && p.slots.some(function (ns) { return ns.some(function (n) { return /[A-Za-z]/.test(english(n)); }); })) {
      if (collect) { collect[p.key] = 1; return; }
      var out = lang !== "en" ? lookup(p.key) : null;
      if (out != null && writePhrase(p, out)) return;
    }
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) {
        if (collect) { var k = norm(c.data); if (/[A-Za-z]{2}/.test(k)) collect[k] = 1; }
        else textNode(c);
      } else if (c.nodeType === 1) unit(c, collect, true);
    }
  }

  function restore() {
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (var n = w.currentNode; n; n = w.nextNode()) {
      if (n.nodeType === 3) { var s = texts.get(n); if (s && n.data === s.shown) n.data = s.orig; texts.delete(n); }
      else {
        var m = attrs.get(n);
        if (!m) continue;
        for (var a in m) if (n.getAttribute(a) === m[a].shown) n.setAttribute(a, m[a].orig);
        attrs.delete(n);
      }
    }
  }

  // The hand-written table above is in HTML; turn its keys and values into sentence form.
  function curated(at) {
    var out = {}, box = document.createElement("div");
    for (var k in T) {
      var v = T[k][at];
      if (!v) continue;
      box.innerHTML = k; var pk = phrase(box);
      box.innerHTML = v; var pv = phrase(box);
      if (pk && pv) out[pk.key] = pv.key;
    }
    return out;
  }

  var observer = null, loading = {};
  function load(l) {
    if (l === "en") return Promise.resolve({});
    if (!loading[l]) loading[l] = fetch("/i18n/" + l + ".json").then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });
    return loading[l];
  }

  function apply(l) {
    var gen = (apply.gen = (apply.gen || 0) + 1);
    return load(l).then(function (mt) {
      if (gen !== apply.gen) return;
      if (observer) observer.disconnect();
      restore();
      lang = l;
      document.documentElement.lang = l;
      var pick = document.getElementById("lang-pick");
      if (pick) pick.value = l;
      dict = {}; pats = [];
      if (l !== "en") {
        var at = CODES.indexOf(l) - 1, cur = curated(at), k;
        for (k in mt) dict[k] = mt[k];
        for (k in cur) dict[k] = cur[k];
        for (k in dict) if (/\{\d+\}/.test(k)) {
          pats.push([new RegExp("^" + k.split(/(\{\d+\})/).map(function (p) { return /^\{\d+\}$/.test(p) ? "(.+?)" : p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("") + "$"), k]);
        }
        unit(document.body);
        var title = dict[norm(document.title)];
        if (title) { apply.title = apply.title || document.title; document.title = title; }
        observer = new MutationObserver(function (recs) {
          recs.forEach(function (r) {
            var t = r.type === "characterData" ? r.target.parentElement : r.target;
            if (t && t.nodeType === 1 && !t.closest("[translate=no],[data-no-i18n]")) unit(t);
          });
          observer.takeRecords();
        });
        observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
      } else if (apply.title) document.title = apply.title;
      document.documentElement.style.visibility = "";
    });
  }

  // The visitor's own choice, else the browser's first language the site has
  // (null when the browser asks only for languages the site does not have).
  function chosen() {
    try { var saved = localStorage.getItem(KEY); if (saved && CODES.indexOf(saved) >= 0) return { lang: saved, saved: true }; } catch (e) {}
    var langs = (navigator.languages || [navigator.language || ""]);
    for (var i = 0; i < langs.length; i++) {
      var base = String(langs[i]).split(/[-_]/)[0].toLowerCase();
      if (CODES.indexOf(base) >= 0) return { lang: base };
    }
    return null;
  }

  function zoneLang() {
    try { return ZONE_LANG[Intl.DateTimeFormat().resolvedOptions().timeZone] || null; } catch (e) { return null; }
  }

  // The country's language: from /api/country, else the time zone. Waits at most 1.5 s.
  function countryLang() {
    var zone = zoneLang();
    if (!window.fetch || location.protocol === "file:") return Promise.resolve(zone);
    var timer, late = new Promise(function (ok) { timer = setTimeout(function () { ok(zone); }, 1500); });
    var asked = fetch("/api/country", { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (j) { clearTimeout(timer); return (j && COUNTRY_LANG[j.country]) || (j && j.country ? null : zone); })
      .catch(function () { clearTimeout(timer); return zone; });
    return Promise.race([asked, late]);
  }

  function remember(l) { try { localStorage.setItem(KEY, l); } catch (e) {} }

  function offer(l) {
    var t = ASK[l];
    if (!t || document.getElementById("lang-ask")) return;
    var bar = document.createElement("div");
    bar.id = "lang-ask";
    bar.setAttribute("translate", "no");
    bar.setAttribute("role", "dialog");
    bar.setAttribute("aria-label", t[3]);
    bar.setAttribute("lang", l);
    bar.innerHTML = '<div class="la-text"><b></b><span lang="en"></span></div><div class="la-btns"><button type="button" class="la-yes"></button><button type="button" class="la-no"></button></div>';
    bar.querySelector("b").textContent = t[0];
    bar.querySelector("span").textContent = t[3];
    bar.querySelector(".la-yes").textContent = t[1];
    bar.querySelector(".la-no").textContent = t[2];
    var close = function () { bar.classList.add("la-out"); setTimeout(function () { bar.remove(); }, 200); };
    bar.querySelector(".la-yes").addEventListener("click", function () { remember(l); apply(l); close(); });
    bar.querySelector(".la-no").addEventListener("click", function () { remember("en"); close(); });
    var css = document.createElement("style");
    css.textContent = "#lang-ask{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:9999;display:flex;align-items:center;gap:18px;" +
      "max-width:calc(100vw - 24px);box-sizing:border-box;padding:14px 16px 14px 20px;background:#151b2a;color:#eef1f6;border:1px solid #232c42;" +
      "border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.45);font:inherit;font-size:15px;animation:la-in .25s ease-out}" +
      "#lang-ask .la-text{display:flex;flex-direction:column;gap:2px}#lang-ask .la-text span{font-size:13px;color:#9aa3b8}" +
      "#lang-ask .la-btns{display:flex;gap:8px;flex-shrink:0}#lang-ask button{font:inherit;font-size:14px;font-weight:600;min-height:44px;padding:0 16px;border-radius:10px;cursor:pointer}" +
      "#lang-ask .la-yes{background:#00e5cc;color:#061412;border:0}#lang-ask .la-yes:hover{background:#3ff0dc}" +
      "#lang-ask .la-no{background:transparent;color:#f2f4f7;border:1px solid rgba(255,255,255,.28)}#lang-ask .la-no:hover{border-color:rgba(255,255,255,.55)}" +
      "#lang-ask button:focus-visible{outline:2px solid #00e5cc;outline-offset:2px}#lang-ask.la-out{opacity:0;transition:opacity .2s ease-in}" +
      "@keyframes la-in{from{opacity:0;transform:translate(-50%,12px)}to{opacity:1;transform:translate(-50%,0)}}" +
      "@media (max-width:640px){#lang-ask{flex-direction:column;align-items:stretch;gap:12px;bottom:12px;width:calc(100vw - 24px)}#lang-ask .la-btns{flex-direction:column}}" +
      "@media (prefers-reduced-motion:reduce){#lang-ask{animation:none}}";
    document.head.appendChild(css);
    document.body.appendChild(bar);
  }

  function addPicker() {
    var end = document.querySelector(".nav-end");
    var nav = document.querySelector("nav.nav") || document.querySelector("header .nav");
    if ((!end && !nav) || document.getElementById("lang-pick")) return;
    var sel = document.createElement("select");
    sel.id = "lang-pick";
    sel.setAttribute("aria-label", "Language");
    sel.setAttribute("translate", "no");
    sel.className = "lang-pick";
    for (var i = 0; i < LANGS.length; i++) {
      var o = document.createElement("option");
      o.value = LANGS[i][0];
      o.textContent = LANGS[i][1];
      sel.appendChild(o);
    }
    sel.addEventListener("change", function () {
      try { localStorage.setItem(KEY, sel.value); } catch (e) {}
      var ask = document.getElementById("lang-ask");
      if (ask) ask.remove();
      apply(sel.value);
    });
    var mobile = document.querySelector(".mobile-menu");
    if (end) {
      // On a phone the top bar has no room: the menu goes into the ☰ menu instead.
      var narrow = window.matchMedia("(max-width: 600px)");
      var place = function () {
        if (mobile && narrow.matches) { sel.classList.add("in-menu"); mobile.insertBefore(sel, mobile.firstChild); }
        else { sel.classList.remove("in-menu"); end.insertBefore(sel, end.firstChild); }
      };
      place();
      if (narrow.addEventListener) narrow.addEventListener("change", place);
    } else {
      // The guide's and help pages' bar: beside "Back to home".
      var back = nav.querySelector(".back");
      if (back) { sel.style.marginLeft = "auto"; nav.insertBefore(sel, back); }
      else { sel.style.marginLeft = "12px"; nav.appendChild(sel); }
    }
    var css = document.createElement("style");
    // Its own colours, light words on dark, so the closed menu and its open list both read on the dark pages.
    css.textContent = ".lang-pick{color-scheme:dark;-webkit-appearance:none;appearance:none;min-width:140px;height:40px;" +
      "background:#161a22 url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23f2f4f7' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\") no-repeat right 12px center;" +
      "color:#f2f4f7;border:1px solid rgba(255,255,255,.28);border-radius:10px;padding:0 36px 0 14px;font:inherit;font-size:14px;font-weight:500;cursor:pointer;margin-right:10px;flex-shrink:0}" +
      "@media (max-width:1340px){.lang-pick{min-width:0;font-size:13px;padding:0 28px 0 10px;background-position:right 9px center;margin-right:6px}}" +
      ".lang-pick.in-menu{display:block;width:100%;height:44px;margin:0 0 6px;font-size:15px;padding:0 36px 0 14px;background-position:right 14px center}" +
      "@media (max-width:430px){.lang-pick{height:36px;font-size:13px;padding:0 26px 0 9px;background-position:right 8px center;margin-right:4px}}" +
      ".lang-pick:hover{border-color:rgba(255,255,255,.5)}.lang-pick:focus-visible{outline:2px solid #a3e635;outline-offset:2px}" +
      ".lang-pick option{background-color:#161a22;color:#f2f4f7}" +
      // Translated words run longer than the English: let the footer links wrap.
      ".foot-links{flex-wrap:wrap;row-gap:8px}" +
      // Translated menu words are longer: fold the menu into ☰ a little sooner.
      "@media (min-width:1021px) and (max-width:1240px){html:not([lang=en]) .nav-links{display:none}html:not([lang=en]) .menu-btn{display:grid}html:not([lang=en]) .mobile-menu{display:grid}}" +
      "@media (max-width:1440px){html:not([lang=en]) .nav-links{gap:clamp(12px,1.2vw,22px);margin:0 12px}}" +
      "@media (max-width:640px){html:not([lang=en]) .btn{white-space:normal;text-align:center;height:auto;min-height:44px;padding-top:10px;padding-bottom:10px;line-height:1.3}}";
    document.head.appendChild(css);
  }

  window.VifugI18n = {
    apply: apply,
    keys: function () { var c = {}; unit(document.body, c); var t = norm(document.title); if (t) c[t] = 1; return Object.keys(c); },
  };

  function start() {
    addPicker();
    if (/[?&]i18n=collect\b/.test(location.search)) return;
    var c = chosen();
    if (c && (c.saved || c.lang !== "en")) return go(c.lang);
    if (!c) {
      // The browser asks for none of the site's languages: use the country's.
      document.documentElement.style.visibility = "hidden";
      setTimeout(function () { document.documentElement.style.visibility = ""; }, 1500);
      return countryLang().then(function (l) { apply(l || "en"); });
    }
    // The browser asks for English: offer the country's language, if it has another.
    apply("en");
    countryLang().then(function (l) { if (l && l !== "en" && lang === "en") offer(l); });
  }
  function go(l) {
    if (l !== "en") {
      // Keep the English out of sight for the moment the words take to arrive.
      document.documentElement.style.visibility = "hidden";
      setTimeout(function () { document.documentElement.style.visibility = ""; }, 1500);
    }
    apply(l);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
