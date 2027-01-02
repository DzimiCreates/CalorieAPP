# CalorieAPP — lična Android aplikacija

Praćenje unetih kalorija, kalorija potrošenih na sobnom biciklu, jutarnje težine i treninga sa tegovima,
sa nedeljnim/mesečnim pregledom, tabelama, statistikom i automatskim zaključcima.
Svi podaci ostaju **samo na telefonu** (bez naloga). Internet koristi samo opcioni razgovor sa Claude-om.

![Ekrani aplikacije: Unos, Pregled, Zaključci](docs/izgled-aplikacije.png)

![Razgovor sa Claude-om za unos obroka](docs/izgled-claude-cet.png)

*Slike su napravljene sa izmišljenim probnim podacima.*

## Instalacija na telefon

1. Na telefonu, u Chrome-u, otvori link za preuzimanje:
   **https://github.com/DzimiCreates/CalorieAPP/raw/main/apk/CalorieAPP.apk**
   (ako Chrome upozori da fajl može biti štetan, izaberi „Ipak preuzmi”).
2. Otvori fajl na telefonu. Android će tražiti dozvolu „Instaliraj nepoznate aplikacije” za aplikaciju iz koje
   otvaraš fajl (Files, Chrome, Gmail…) — dozvoli je.
3. Ako se pojavi Play Protect upozorenje („aplikacija nije skenirana”), izaberi **Ipak instaliraj**
   (aplikacija nije sa Play prodavnice jer je samo tvoja).
4. Pri prvom pokretanju dozvoli **obaveštenja** — potrebna su za podsetnike.
5. Preporuka (Xiaomi, Samsung, Huawei…): Podešavanja → Aplikacije → CalorieAPP → Baterija → **Bez ograničenja**,
   da sistem ne bi odlagao podsetnike.

Potrebno: Android 7.0 ili noviji.

## Kako se koristi

**Unos** (početni ekran)
- Prikazuje samo ono što za tekući dan još nije uneto: jutarnju težinu, uneto (kalorije + opciono proteini) i bicikl.
  Svaki unos posle čuvanja nestaje do sutra u 06:00, a kad su uneta sva tri, ostaje samo „Sve je uneto za danas”.
- Dan za unos počinje u 06:00 — kalorije upisane posle ponoći (do 06:00) idu za prethodni dan.
- Vreme merenja težine se popunjava automatski (trenutno vreme); dodirom na polje može da se promeni
  kad se težina upisuje naknadno.
- „Izmeni unos ili raniji dani” otvara punu formu: izmena današnjih vrednosti, brzo sabiranje obroka,
  lista obroka dodatih preko Claude-a, napomena, dani kojima nešto fali i tabelarni unos za ceo mesec.
- Strelice ili dodir na datum = unos za bilo koji raniji dan.
- Dugme **Tabela** gore desno otvara tabelarni unos za ceo mesec (isto dugme ga zatvara). U tabeli i u punoj
  formi sve se čuva automatski (posle kratke pauze u kucanju, pri prelasku na drugo polje, promeni meseca ili
  odlasku sa ekrana); neispravna vrednost se označi crveno i ne čuva se. Kartice na početnom ekranu imaju dugme
  „Sačuvaj” jer kartica posle čuvanja nestaje.

**Trening** — plan za svih 7 dana u nedelji, prilagođen opremi teretane Kočović (Miljakovac):
- *Dan*: spisak vežbi za taj dan. Za svaku vežbu Da/Ne, a kod „Da” kilaža, ponavljanja po seriji i ocena
  (lako / taman / teško). Vežba može da se zameni za taj dan, a ceo dan može da postane drugi trening ili odmor.
- Cilj za sledeći put se računa sam: kad sve serije dostignu cilj, dodaje se ponavljanje; na vrhu raspona raste
  kilaža, a ponavljanja kreću od donje granice; ako mnogo fali, kilaža se malo spusti. Predlog može ručno da se promeni.
- *Kardio 100 kcal*: kvačica za zagrevanje pre tegova. Ne oduzima se od unosa, jer se kroz promenu težine već
  vidi u procenjenoj potrošnji.
- Vežbe u paru rade se naizmenično (serija prve, serija druge, pa pauza). Uz svaki trening piše procena trajanja;
  početni plan je 30–45 minuta tegova.
- *Potrošnja*: uz svaki trening piše koliko je kalorija potrošeno (🔥 ≈ X kcal), a uz svaku urađenu vežbu njen deo.
  Računa se iz kilaže, ponavljanja i serija (put tereta i deo telesne težine kod čučnja, zgibova, mrtvog…, uz
  efikasnost mišića ~15%), vremena serija i pauza i +10% za potrošnju posle treninga, za tvoju težinu sa ekrana
  Unos. To je aktivna potrošnja iznad mirovanja, gruba procena (±30%). Kao i kardio, ne oduzima se od unosa.
  Pre treninga piše procena za ceo trening; nedeljni i mesečni zbir je na kartici *Napredak*.
- *Napredak*: kilaža ili ponavljanja kroz poslednje treninge za svaku vežbu i sledeći cilj.
- *Plan*: izmena vežbi, serija, raspona ponavljanja, koraka kilaže i dana; dodavanje vežbi kojih nema na spisku.
- *Gotovi planovi* (Plan → Gotovi planovi): **Full body 3×** (pon/sre/pet, oko 9–12 radnih serija po mišiću
  nedeljno), **Full body 4×** (pon/sre/pet + subota, oko 12–16 serija; subota je ceo trening na mašinama, bez šipke,
  jer dolazi dan posle mrtvog dizanja), **Full body 3× kratko** (iste vežbe, 2 teške serije po vežbi, ~35–40 min)
  i stari plan po mišićnim grupama (nije full body). Svi full body planovi imaju i trening **E: dodatni dan**
  (bez dana, lakši: mašine, 2 serije, 2 ponavljanja u rezervi) za dan kad odeš van rasporeda: izabere se u
  „Trening za ovaj dan”. Kad se gotov plan promeni, aplikacija ponudi novu verziju („Primeni” / „Zadrži stari”).
  Dani urađeni po ranijem planu ostaju pod starim imenom, sa vežbama koje su stvarno urađene.
  Zasnovano na videu „Why Almost Everyone Is Wasting Their Time In The Gym” (Built With Science): u eksperimentu na
  200 ljudi 3 treninga nedeljno sa ~10 serija po mišiću dala su skoro isti rast kao 6 treninga sa ~20, a najbolje je
  prošao full body 3× sa supersetovima. Važnije od broja serija je da je svaka teška. Treninzi A–D traju ~42–50 min;
  teška vežba je prva, potisak i povlačenje su u supersetu, pomoćne vežbe su u paru.
- *Kilaža po seriji*: osnova je jedna kilaža za sve radne serije (tako se napredak najjasnije vidi), a prekidač
  „Različita kilaža po seriji” otvara kilažu za svaku seriju (npr. lakša prva serija ili smanjenje na kraju).
  Cilj, predlog za sledeći put i provera napora gledaju samo serije sa glavnom kilažom; kalorije i procena snage
  računaju svaku seriju sa njenom kilažom.
- *Kako se radi i koja je mašina*: uz svaku vežbu piše i engleski naziv (kako se zove u teretani i na YouTube-u),
  a „ⓘ Kako se radi” otvara opis sprave koju tražiš, uputstvo u 3–4 koraka, mišiće i dugmad **Video** (YouTube) i
  **Slike** (Google slike mašine). „📷 Pitaj Claude-a” otvara čet sa pripremljenim pitanjem: slikaj spravu u teretani i
  Claude kaže šta je (srpski i engleski naziv) i koja vežba iz tvog plana se radi na njoj.
- *Provera napora* (test iz videa): uz svaku urađenu vežbu aplikacija proverava da li ponavljanja padaju iz serije u
  seriju (npr. 12 → 11 → 9 = dobar napor). Ako su ista ili rastu, a iznad cilja su, sledeći put ide veća kilaža.
  U Zaključcima se vidi koliko često su serije bile premalo teške i da li za 12 nedelja rastu glavne vežbe.
- Današnji trening se vidi i na ekranu Unos.

**Claude** — razgovor za unos obroka: napiši šta si jeo i koliko (ili pošalji sliku tanjira), Claude
proceni kalorije po stavkama (+ proteini, UH, masti), a jednim dodirom se obrok dodaje u dnevni unos.
Proteini obroka se automatski dodaju u dnevne proteine. Može da se ispravi („hleb je bio 3 parčeta” → „Zameni”), i može da se pita nešto („koliko još mogu danas?” —
Claude zna koliko je već uneto, bicikl i tvoju procenjenu potrošnju). Obroci se vide i na ekranu Unos,
gde mogu da se obrišu (kalorije se tada oduzimaju).

**Pregled** — Nedelja / Mesec / Sve: prosečan unos, bicikl, neto, promena težine (po trendu), grafikoni
težine (merenja + glatka linija trenda), kalorija i dnevnog bilansa, tabela po danima; u „Sve” tabele po
nedeljama i po mesecima sa procenom potrošnje za svaki period.

**Zaključci** — automatski iz tvojih podataka:
- trenutni trend (kg nedeljno) i projekcija ka ciljnoj težini,
- šta pomaže da težina pada: poredi nedelje sa manje kalorija, više proteina, bicikla i treninga,
- trening i snaga: koliko treniraš, kod kojih vežbi snaga raste i šta to znači uz promenu težine,
- procena tvoje dnevne potrošnje bez bicikla (koliko možeš da jedeš da težina stoji),
- periodi gojenja i mršavljenja: od kad do kad, koliko kg, prosečan unos u tom periodu,
- veza nedeljnog unosa i promene težine (pri kom unosu ti težina stoji),
- koliko „skoči” vaga sutradan posle velikog unosa,
- uticaj vremena merenja na rezultat,
- dani u nedelji (vikend vs radni dani, dan kad si najteži),
- bicikl: koliko voziš i da li posle vožnje jedeš više,
- doslednost unosa,
- proteini: prosek g/dan i g/kg, procenat kalorija iz proteina, koliko često dostižeš cilj (podrazumevano
  1,6 g/kg, menja se u Podešavanjima → Ciljevi), da li u danima sa više proteina jedeš manje ostale hrane
  (sitost) i koliko proteina unosiš u periodima mršavljenja naspram gojenja.

Neto = uneto − bicikl. Promena težine se računa po trendu (lokalna regresija), a ne po pojedinačnim merenjima,
jer dnevna merenja variraju ±0,5–1 kg zbog vode i hrane. Jutarnja težina se vezuje za unos prethodnog dana.

## Claude (API ključ)

Za razgovor je potreban Anthropic API ključ (plaća se posebno od claude.ai pretplate, po potrošnji):

1. https://console.anthropic.com → prijava/registracija.
2. Billing → dopuni kredit (npr. 5 $); preporuka: postavi mesečni limit potrošnje.
3. API Keys → Create Key → kopiraj ključ (`sk-ant-...`).
4. U aplikaciji: Podešavanja → Claude → nalepi ključ → Sačuvaj (ključ se odmah proverava).

Model se bira u Podešavanjima: Claude Sonnet 5.5 (podrazumevano, ~0,5–1,5 cent po poruci),
Opus 5.5 (najprecizniji, ~1–3 centa) ili Haiku 5.5 (najjeftiniji, ispod 0,1 centa).
Claude Pro pretplata ne pokriva API — on se plaća posebno, iz kredita na console.anthropic.com. Ključ ostaje samo na telefonu i nije deo rezervne kopije;
opis obroka (i slika) šalje se direktno sa telefona na Anthropic API.

## Podsetnici

- **22:00** — ako za danas nisu unete kalorije ili bicikl.
- **10:00** — ako za danas nije uneta težina.
- Vremena se menjaju u Podešavanjima. Podsetnici se zakazuju unapred za 45 dana i automatski se otkazuju
  čim uneseš podatke za taj dan; svakim otvaranjem aplikacije lista se obnavlja.
- Preživljavaju restart telefona. „Probno obaveštenje” u Podešavanjima proverava da li rade.

## Uvoz starih podataka

Podešavanja → **Uvoz starih podataka**: nalepi tabelu kopiranu iz Excel-a / Google Sheets ili izaberi CSV fajl.

```
datum;kalorije;proteini;bicikl;tezina;vreme
01.10.2026;2350;145;420;84,6;07:30
02.10.2026;2100;160;380;84,2;07:45
03.10.2026;2480;;0;;
```

- Kolone se prepoznaju po zaglavlju (datum, kalorije, proteini, bicikl, težina, vreme, napomena). Ispod
  pregleda prvih redova iznad svake kolone je padajući meni gde se ručno bira šta je ta kolona (ili „preskoči”).
- Bez zaglavlja redosled je: datum, kalorije, proteini, bicikl, težina, vreme.
- Separator: tab (kopirano iz tabele), `;` ili `,` (sa `,` koristi decimalnu tačku za težinu: `84.6`).
- Datum: `01.10.2026`, `1.10.2026.`, `2026-10-01`…
- Prazna polja se preskaču; postojeći dani se dopunjuju, ne brišu.

## Rezervna kopija

Podešavanja → **Rezervna kopija**:
- **Napravi kopiju sada** — ručno, jednim dodirom.
- **Automatski** svakih 1 / 3 / 7 / 14 dana (podrazumevano 7): kopija se pravi pri otvaranju aplikacije kad
  prođe zadati broj dana od poslednje.
- **Na telefonu**: fajl `Documents/CalorieAPP/calorieapp-backup-DATUM.json`; ostaje i ako se aplikacija
  obriše, čuva se poslednjih 12 kopija.
- **GitHub** (opciono): samo **privatni** repozitorijum (javni se odbija). Napravi privatni repozitorijum
  (npr. `CalorieAPP-backup`) i fine-grained token (Repository access: samo taj repozitorijum; Permissions →
  Contents: Read and write), pa ih unesi u aplikaciji. Svaka kopija je novi commit fajlova
  `backup/calorieapp.json` i `backup/calorieapp.csv`, pa git istorija čuva sve ranije verzije.
  „Vrati iz GitHub-a” vraća poslednju kopiju (npr. posle reinstalacije). Token ostaje samo na telefonu.
- „Pošalji kopiju (JSON)” / „Tabela (CSV)” otvaraju deljenje (Drive, mejl…). Kopija iz fajla se vraća preko
  „Uvoz” (izaberi .json fajl).

**Pre deinstalacije aplikacije obavezno napravi kopiju** — deinstalacija briše podatke iz aplikacije.

## Nova verzija aplikacije

APK je potpisan ključem iz `signing/`. Folder nije u ovom (javnom) repozitorijumu jer je tajna; čuva se u privatnom
repozitorijumu vlasnika **DzimiCreates/CalorieAPP-private** (folder `signing/`) — pre builda ga kopiraj u koren projekta.
Samo APK potpisan istim ključem može da se
instalira preko postojeće aplikacije bez gubitka podataka. Ako ključ ne postoji, build pravi APK potpisan
drugim ključem: tada napravi rezervnu kopiju, deinstaliraj staru verziju, instaliraj novu i vrati kopiju. Za svaku novu verziju povećaj `versionCode` u
`android/app/build.gradle`.

## Build (za programere)

Zahteva Node 22+, JDK 21, Android SDK (platform 36, build-tools 35).

```bash
npm install
npm run dev          # pregled u browseru (bez podsetnika)
npm run apk          # vite build + cap sync + gradle assembleRelease
# APK: android/app/build/outputs/apk/release/app-release.apk
```

Struktura:
- `src/main.js` — aplikacija, navigacija, podsetnici pri pokretanju/povratku
- `src/store.js` — lokalno skladište (Capacitor Preferences)
- `src/exercises.js` — vodič za vežbe (engleski naziv, sprava, uputstvo, mišići, linkovi za video i slike)
- `src/training.js` — katalog vežbi, plan, napredovanje i zaključci o treningu; `src/views/training.js` — ekran
- `src/analysis.js` — trend, procena potrošnje, periodi, tabele, zaključci
- `src/reminders.js` — lokalna obaveštenja
- `src/io.js` — uvoz/izvoz CSV i JSON
- `src/ai.js` — Claude (Anthropic SDK): prompt, JSON šema odgovora, čuvanje razgovora
- `src/views/chat.js` — ekran za razgovor i dodavanje obroka
- `src/views/*` — ekrani (Unos, Trening, Tabelarni unos, Pregled, Zaključci, Podešavanja)
- `android/` — Capacitor Android projekat (ikonice, dozvole, potpisivanje)
