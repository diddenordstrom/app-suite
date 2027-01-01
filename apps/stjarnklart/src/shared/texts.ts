import type { Lang } from "@homelab/i18n";

/** What is said about each thing to find. Here and not in the client's dictionaries, since the server names them in notifications. */
export interface ItemText { name: string; /** How to find it. */ how: string; /** What it is. */ what: string }
const TEXTS: Record<string, Record<Lang, ItemText>> = {
  Venus: {
    sv: { name: "Venus", how: "Leta efter det allra ljusaste som inte är månen. Den står aldrig långt från solen, så titta strax efter solnedgången eller före soluppgången.", what: "Så ljus att den brukar misstas för ett flygplan." },
    en: { name: "Venus", how: "Look for the very brightest thing that is not the moon. It is never far from the sun, so look just after sunset or before sunrise.", what: "So bright that it is often taken for an aeroplane." },
  },
  Jupiter: {
    sv: { name: "Jupiter", how: "Ljusare än alla stjärnor och lyser med ett lugnt, gulvitt sken. Blinkar den inte är det en planet.", what: "Väger mer än alla andra planeter tillsammans." },
    en: { name: "Jupiter", how: "Brighter than every star, with a calm, yellowish white light. If it does not twinkle, it is a planet.", what: "Weighs more than all the other planets together." },
  },
  Mars: {
    sv: { name: "Mars", how: "Leta efter en tydligt orange prick som inte blinkar.", what: "Färgen är rost, bokstavligen." },
    en: { name: "Mars", how: "Look for a clearly orange dot that does not twinkle.", what: "The colour is rust, literally." },
  },
  Saturnus: {
    sv: { name: "Saturnus", how: "En lugn, blekgul prick, ungefär lika ljus som de ljusare stjärnorna. Ringarna ser man inte utan teleskop.", what: "Den mest avlägsna planeten man kände till i forntiden." },
    en: { name: "Saturn", how: "A calm, pale yellow dot, about as bright as the brighter stars. The rings need a telescope.", what: "The farthest planet known in ancient times." },
  },
  Merkurius: {
    sv: { name: "Merkurius", how: "Den kluriga. Bara synlig en kort stund lågt i skymningen eller gryningen. Du behöver fri horisont. Leta aldrig medan solen är uppe.", what: "Många som gillat stjärnor hela livet har aldrig sett den." },
    en: { name: "Mercury", how: "The tricky one. Only seen for a short while, low in the dusk or the dawn. You need a clear horizon. Never look for it while the sun is up.", what: "Many who have loved stars all their lives have never seen it." },
  },
  UMa: {
    sv: { name: "Stora björnen", how: "Börja med Karlavagnen: fyra stjärnor som en låda och tre som ett böjt skaft. Den är björnens bakdel och svans.", what: "Syns alltid från Sverige. Allt annat hittar man härifrån." },
    en: { name: "Ursa Major", how: "Start with the Plough: four stars like a box and three like a bent handle. It is the bear’s back and tail.", what: "Always up in Sweden. Everything else is found from here." },
  },
  UMi: {
    sv: { name: "Lilla björnen", how: "Ta de två yttersta stjärnorna i Karlavagnens låda. Fortsätt linjen fem gånger så långt, så är du vid Polstjärnan i svansspetsen.", what: "Hela himlen snurrar runt svansspetsen." },
    en: { name: "Ursa Minor", how: "Take the two outer stars of the Plough’s box. Go on five times as far and you are at Polaris, the tip of the tail.", what: "The whole sky turns around the tip of its tail." },
  },
  Cas: {
    sv: { name: "Cassiopeja", how: "Gå från Karlavagnens skaft över Polstjärnan och lika långt till på andra sidan. Där står ett W.", what: "Ett W på hösten och ett M på våren." },
    en: { name: "Cassiopeia", how: "Go from the Plough’s handle past Polaris and as far again on the other side. There is a W.", what: "A W in autumn and an M in spring." },
  },
  Ori: {
    sv: { name: "Orion", how: "Leta efter tre stjärnor tätt på rad. Det är bältet. Två ljusa axlar ovanför och två ben under.", what: "Den tydligaste stjärnbilden av alla." },
    en: { name: "Orion", how: "Look for three stars close together in a row. That is the belt. Two bright shoulders above, two legs below.", what: "The clearest constellation of them all." },
  },
  Tau: {
    sv: { name: "Oxen", how: "Följ Orions bälte snett uppåt höger till en orange stjärna. Det är oxens öga.", what: "V:et runt ögat är en egen stjärnhop, Hyaderna." },
    en: { name: "Taurus", how: "Follow Orion’s belt up to the right to an orange star. It is the bull’s eye.", what: "The V around the eye is a cluster of its own, the Hyades." },
  },
  Gem: {
    sv: { name: "Tvillingarna", how: "Dra en linje från Rigel genom Betelgeuse och fortsätt. Du hamnar vid två ljusa stjärnor bredvid varandra.", what: "De två ljusa är huvudena: Castor och Pollux." },
    en: { name: "Gemini", how: "Draw a line from Rigel through Betelgeuse and go on. You come to two bright stars side by side.", what: "The two bright ones are the heads: Castor and Pollux." },
  },
  CMa: {
    sv: { name: "Stora hunden", how: "Följ Orions bälte nedåt vänster till himlens ljusaste stjärna.", what: "Orions jakthund, lågt i söder." },
    en: { name: "Canis Major", how: "Follow Orion’s belt down to the left to the brightest star in the sky.", what: "Orion’s hunting dog, low in the south." },
  },
  CMi: {
    sv: { name: "Lilla hunden", how: "Gå från Bellatrix genom Betelgeuse, åt vänster, till en ensam ljus stjärna.", what: "Bara två stjärnor. Den enklaste att lära sig." },
    en: { name: "Canis Minor", how: "Go from Bellatrix through Betelgeuse, to the left, to a lonely bright star.", what: "Only two stars. The easiest one to learn." },
  },
  Lep: {
    sv: { name: "Haren", how: "Titta rakt under Orions fötter.", what: "Haren gömmer sig för jägaren." },
    en: { name: "Lepus", how: "Look right below Orion’s feet.", what: "The hare is hiding from the hunter." },
  },
  Aur: {
    sv: { name: "Kusken", how: "Gå från Karlavagnens låda, längs överkanten och framåt, till en mycket ljus gulvit stjärna.", what: "En femkant med Capella i hörnet." },
    en: { name: "Auriga", how: "Go along the top of the Plough’s box and onwards to a very bright, yellowish white star.", what: "A pentagon with Capella in the corner." },
  },
  Per: {
    sv: { name: "Perseus", how: "Mellan Cassiopeja och Kusken. Leta efter en båge av stjärnor.", what: "Hjälten som bär på Medusas huvud." },
    en: { name: "Perseus", how: "Between Cassiopeia and Auriga. Look for an arc of stars.", what: "The hero who carries Medusa’s head." },
  },
  And: {
    sv: { name: "Andromeda", how: "Börja i övre vänstra hörnet på Pegasus stora fyrkant. Därifrån går en rad stjärnor åt vänster.", what: "Här bor galaxen med samma namn." },
    en: { name: "Andromeda", how: "Start in the upper left corner of the great square of Pegasus. A row of stars goes to the left from there.", what: "Home of the galaxy with the same name." },
  },
  Peg: {
    sv: { name: "Pegasus", how: "Leta efter en stor, nästan tom fyrkant högt i söder på hösten.", what: "En häst med vingar, upp och ner." },
    en: { name: "Pegasus", how: "Look for a large, nearly empty square high in the south in autumn.", what: "A horse with wings, upside down." },
  },
  Ari: {
    sv: { name: "Väduren", how: "Mellan Plejaderna och Pegasus fyrkant: en liten böjd rad med tre stjärnor.", what: "Liten och lätt att missa, därför rolig att hitta." },
    en: { name: "Aries", how: "Between the Pleiades and the square of Pegasus: a small bent row of three stars.", what: "Small and easy to miss, so it is fun to find." },
  },
  Leo: {
    sv: { name: "Lejonet", how: "Gå från Karlavagnens låda rakt nedåt. Leta efter ett bakvänt frågetecken.", what: "Frågetecknet är manen, med Regulus längst ner." },
    en: { name: "Leo", how: "Go straight down from the Plough’s box. Look for a question mark the wrong way round.", what: "The question mark is the mane, with Regulus at the bottom." },
  },
  Vir: {
    sv: { name: "Jungfrun", how: "Följ skaftets båge till Arcturus och fortsätt till nästa ljusa stjärna.", what: "Stor men svag. Spica är den som syns." },
    en: { name: "Virgo", how: "Follow the arc of the handle to Arcturus and go on to the next bright star.", what: "Large but faint. Spica is the one you see." },
  },
  Boo: {
    sv: { name: "Björnvaktaren", how: "Följ bågen i Karlavagnens skaft vidare till en stark orange stjärna.", what: "Ser ut som en pappersdrake." },
    en: { name: "Boötes", how: "Follow the arc of the Plough’s handle onwards to a strong orange star.", what: "Looks like a kite." },
  },
  CrB: {
    sv: { name: "Norra kronan", how: "Strax till vänster om Björnvaktaren: en halvcirkel av stjärnor.", what: "En av få stjärnbilder som liknar det den heter." },
    en: { name: "Corona Borealis", how: "Just to the left of Boötes: a half circle of stars.", what: "One of the few that look like their name." },
  },
  Her: {
    sv: { name: "Herkules", how: "Mellan Vega och Norra kronan. Leta efter en sned fyrkant.", what: "Han står på huvudet." },
    en: { name: "Hercules", how: "Between Vega and Corona Borealis. Look for a crooked square.", what: "He is standing on his head." },
  },
  Lyr: {
    sv: { name: "Lyran", how: "Hitta Vega, den ljusaste på sommarhimlen. Under den hänger en liten ruta.", what: "Liten, men med en av himlens ljusaste stjärnor." },
    en: { name: "Lyra", how: "Find Vega, the brightest star of summer. A small diamond hangs below it.", what: "Small, but with one of the brightest stars in the sky." },
  },
  Cyg: {
    sv: { name: "Svanen", how: "Titta till vänster om Vega. Ett stort kors som flyger längs Vintergatan.", what: "Kallas också Norra korset." },
    en: { name: "Cygnus", how: "Look to the left of Vega. A large cross flying along the Milky Way.", what: "Also called the Northern Cross." },
  },
  Aql: {
    sv: { name: "Örnen", how: "Den nedre spetsen i Sommartriangeln. Altair har en svagare stjärna på var sida.", what: "Den tredje i Sommartriangeln, med Vega och Deneb." },
    en: { name: "Aquila", how: "The lower tip of the Summer Triangle. Altair has a fainter star on each side.", what: "The third one in the Summer Triangle, with Vega and Deneb." },
  },
  Del: {
    sv: { name: "Delfinen", how: "Strax till vänster om Altair: en pytteliten ruta med svans.", what: "Den gulligaste stjärnbilden. Den ser faktiskt ut som en delfin." },
    en: { name: "Delphinus", how: "Just to the left of Altair: a tiny diamond with a tail.", what: "The cutest constellation. It really looks like a dolphin." },
  },
  Dra: {
    sv: { name: "Draken", how: "Den ringlar mellan Stora och Lilla björnen. Huvudet är en liten fyrkant nära Vega.", what: "Drakens stjärna Thuban var polstjärna när pyramiderna byggdes." },
    en: { name: "Draco", how: "It winds between the two bears. The head is a small square near Vega.", what: "Its star Thuban was the pole star when the pyramids were built." },
  },
  Cep: {
    sv: { name: "Cepheus", how: "Mellan Cassiopeja och Draken. Ett hus med spetsigt tak, som ett barn ritar det.", what: "Kung och pappa till Andromeda." },
    en: { name: "Cepheus", how: "Between Cassiopeia and Draco. A house with a pointed roof, as a child draws it.", what: "A king, and the father of Andromeda." },
  },
  Crv: {
    sv: { name: "Korpen", how: "Lågt i söder på våren, till höger om Spica. Fyra stjärnor i en sned ruta.", what: "Liten men oväntat tydlig." },
    en: { name: "Corvus", how: "Low in the south in spring, to the right of Spica. Four stars in a crooked square.", what: "Small but surprisingly clear." },
  },
  Polaris: {
    sv: { name: "Polstjärnan", how: "Ta de två yttersta stjärnorna i Karlavagnens låda och gå fem gånger så långt.", what: "Står still medan allt annat snurrar. Där är norr." },
    en: { name: "Polaris", how: "Take the two outer stars of the Plough’s box and go five times as far.", what: "Stands still while all else turns. That way is north." },
  },
  Sirius: {
    sv: { name: "Sirius", how: "Följ Orions bälte nedåt vänster. Den glittrar i alla färger när den står lågt.", what: "Himlens ljusaste stjärna, 8,6 ljusår bort." },
    en: { name: "Sirius", how: "Follow Orion’s belt down to the left. It glitters in every colour when it is low.", what: "The brightest star in the sky, 8.6 light years away." },
  },
  Betelgeuse: {
    sv: { name: "Betelgeuse", how: "Orions övre vänstra axel. Jämför färgen med Rigel snett under.", what: "En röd jätte som en dag exploderar." },
    en: { name: "Betelgeuse", how: "Orion’s upper left shoulder. Compare its colour with Rigel, diagonally below.", what: "A red giant that will explode one day." },
  },
  Rigel: {
    sv: { name: "Rigel", how: "Orions nedre högra fot. Blåvit och kall i färgen.", what: "Lyser mer än 100 000 gånger starkare än solen." },
    en: { name: "Rigel", how: "Orion’s lower right foot. Bluish white and cold in colour.", what: "Shines over 100,000 times brighter than the sun." },
  },
  Aldebaran: {
    sv: { name: "Aldebaran", how: "Följ Orions bälte uppåt höger till en orange stjärna.", what: "Oxens röda öga." },
    en: { name: "Aldebaran", how: "Follow Orion’s belt up to the right to an orange star.", what: "The red eye of the bull." },
  },
  Capella: {
    sv: { name: "Capella", how: "Nästan rakt upp på vintern. Gulvit och mycket ljus.", what: "Ser ut som en, men är fyra stjärnor." },
    en: { name: "Capella", how: "Nearly straight up in winter. Yellowish white and very bright.", what: "Looks like one, but is four stars." },
  },
  Procyon: {
    sv: { name: "Procyon", how: "Vänster om Betelgeuse, ensam och ljus.", what: "Bildar Vintertriangeln med Sirius och Betelgeuse." },
    en: { name: "Procyon", how: "To the left of Betelgeuse, alone and bright.", what: "Makes the Winter Triangle with Sirius and Betelgeuse." },
  },
  Pollux: {
    sv: { name: "Pollux", how: "Den gulare och ljusare av de två tvillingarna.", what: "Har en egen planet, större än Jupiter." },
    en: { name: "Pollux", how: "The yellower and brighter of the two twins.", what: "Has a planet of its own, larger than Jupiter." },
  },
  Regulus: {
    sv: { name: "Regulus", how: "Pricken under Lejonets bakvända frågetecken.", what: "Lejonets hjärta." },
    en: { name: "Regulus", how: "The dot below Leo’s backwards question mark.", what: "The heart of the lion." },
  },
  Arcturus: {
    sv: { name: "Arcturus", how: "Följ bågen i Karlavagnens skaft: \"följ bågen till Arcturus\".", what: "En orange jätte. Ett säkert vårtecken." },
    en: { name: "Arcturus", how: "Follow the arc of the Plough’s handle: “arc to Arcturus”.", what: "An orange giant. A sure sign of spring." },
  },
  Spica: {
    sv: { name: "Spica", how: "Fortsätt bågen förbi Arcturus.", what: "Två heta stjärnor som rusar runt varandra på fyra dygn." },
    en: { name: "Spica", how: "Go on along the arc past Arcturus.", what: "Two hot stars racing around each other in four days." },
  },
  Vega: {
    sv: { name: "Vega", how: "Den ljusaste i Sommartriangeln, nästan rakt upp på sommaren.", what: "25 ljusår bort. Blir polstjärna om 12 000 år." },
    en: { name: "Vega", how: "The brightest in the Summer Triangle, nearly straight up in summer.", what: "25 light years away. The pole star in 12,000 years." },
  },
  Deneb: {
    sv: { name: "Deneb", how: "Svanens stjärt, till vänster om Vega.", what: "Så långt bort att ljuset är mer än 1 000 år gammalt." },
    en: { name: "Deneb", how: "The tail of the swan, to the left of Vega.", what: "So far away that its light is over 1,000 years old." },
  },
  Altair: {
    sv: { name: "Altair", how: "Sommartriangelns nedre hörn.", what: "Snurrar så fort att den är tillplattad." },
    en: { name: "Altair", how: "The lower corner of the Summer Triangle.", what: "Spins so fast that it is flattened." },
  },
  Algol: {
    sv: { name: "Algol", how: "Mellan Plejaderna och Andromedas yttersta stjärna. Titta två kvällar och jämför ljuset.", what: "Demonstjärnan. Mörknar var tredje natt." },
    en: { name: "Algol", how: "Between the Pleiades and the last star of Andromeda. Look on two evenings and compare the light.", what: "The demon star. It dims every third night." },
  },
  M31: {
    sv: { name: "Andromedagalaxen", how: "Från Mirach, gå uppåt förbi två svagare stjärnor. Leta efter en suddig fläck. Titta lite bredvid den, så syns den bättre.", what: "2,5 miljoner ljusår. Det mest avlägsna du kan se med egna ögon." },
    en: { name: "Andromeda Galaxy", how: "From Mirach, go up past two fainter stars. Look for a blurry patch. Look a little beside it and you see it better.", what: "2.5 million light years. The farthest you can see with your own eyes." },
  },
  MW: {
    sv: { name: "Vintergatan", how: "Åk ut ur stan en månlös natt i augusti eller september. Vänta 20 minuter i mörkret.", what: "Vår egen galax, sedd inifrån." },
    en: { name: "Milky Way", how: "Leave town on a moonless night in August or September. Wait 20 minutes in the dark.", what: "Our own galaxy, seen from the inside." },
  },
  M45: {
    sv: { name: "Plejaderna", how: "Följ Orions bälte förbi Aldebaran till en tät liten klunga. Räkna hur många du ser. Sex är bra.", what: "Syskon som föddes ur samma moln." },
    en: { name: "Pleiades", how: "Follow Orion’s belt past Aldebaran to a small, tight cluster. Count how many you see. Six is good.", what: "Siblings born from the same cloud." },
  },
  Hya: {
    sv: { name: "Hyaderna", how: "V:et av stjärnor bredvid Aldebaran.", what: "Den närmaste stjärnhopen, 150 ljusår bort." },
    en: { name: "Hyades", how: "The V of stars beside Aldebaran.", what: "The nearest star cluster, 150 light years away." },
  },
  M42: {
    sv: { name: "Orionnebulosan", how: "Under bältet hänger Orions svärd. Mittenpricken är suddig.", what: "Här föds nya stjärnor just nu." },
    en: { name: "Orion Nebula", how: "Orion’s sword hangs below the belt. The dot in the middle is blurry.", what: "New stars are being born here right now." },
  },
  Dbl: {
    sv: { name: "Dubbelhopen", how: "Mitt mellan Cassiopejas W och Perseus. En liten ljus dimma.", what: "Två stjärnhopar bredvid varandra, 7 500 ljusår bort." },
    en: { name: "Double Cluster", how: "Halfway between the W of Cassiopeia and Perseus. A small bright mist.", what: "Two clusters side by side, 7,500 light years away." },
  },
  M44: {
    sv: { name: "Krubban", how: "Mitt mellan Pollux och Regulus. En svag dimfläck i Kräftan.", what: "Romarna använde den som väderspådom: syns den inte är det regn på väg." },
    en: { name: "Beehive Cluster", how: "Halfway between Pollux and Regulus. A faint patch of mist in Cancer.", what: "The Romans used it as a forecast: if you can’t see it, rain is coming." },
  },
  ISS: {
    sv: { name: "Rymdstationen", how: "En stark prick som glider från väster till öster på några minuter, utan att blinka.", what: "Där uppe bor alltid några människor." },
    en: { name: "Space Station", how: "A strong dot gliding from west to east in a few minutes, without blinking.", what: "There are always a few people living up there." },
  },
  met: {
    sv: { name: "Ett stjärnfall", how: "Lägg dig ner, titta åt det mörkaste hållet och vänta. Bäst är Kvadrantiderna 3–4 januari, Perseiderna 12–13 augusti och Geminiderna 13–14 december.", what: "Ofta inte större än ett sandkorn." },
    en: { name: "A shooting star", how: "Lie down, look where it is darkest and wait. Best are the Quadrantids on 3–4 January, the Perseids on 12–13 August and the Geminids on 13–14 December.", what: "Often no larger than a grain of sand." },
  },
  aur: {
    sv: { name: "Norrsken", how: "Titta mot norr när det rapporteras solstorm. Kameran i mobilen ser det ofta före ögat.", what: "Solens vind som får luften att lysa." },
    en: { name: "Northern lights", how: "Look north when a solar storm is reported. The phone’s camera often sees them before the eye does.", what: "The wind of the sun, making the air glow." },
  },
  nlc: {
    sv: { name: "Nattlysande moln", how: "Juni till augusti, lågt i norr runt midnatt. Silverblå vågor på en ljus himmel.", what: "Moln på 80 kilometers höjd, på rymdens tröskel." },
    en: { name: "Noctilucent clouds", how: "June to August, low in the north around midnight. Silvery blue waves on a light sky.", what: "Clouds 80 kilometres up, on the doorstep of space." },
  },
  ear: {
    sv: { name: "Jordsken på månen", how: "Titta på en smal månskära. Ser du resten av månen svagt? Det är ljus från jorden.", what: "Solljus som studsat på oss, på månen och tillbaka." },
    en: { name: "Earthshine on the moon", how: "Look at a thin crescent moon. Can you see the rest of it faintly? That is light from the earth.", what: "Sunlight that bounced off us, off the moon and back." },
  },
  sol: {
    sv: { name: "En solförmörkelse", how: "Titta aldrig på solen utan riktiga solglasögon för förmörkelser (märkta ISO 12312-2). Vanliga solglasögon räcker inte, och mobilkameran behöver också ett filter. Utan glasögon: gör ett litet hål i en kartong och titta på solfläcken den kastar på marken. Den får samma tugga som solen.", what: "Månen är 400 gånger mindre än solen och 400 gånger närmare. Därför passar den precis framför." },
    en: { name: "A solar eclipse", how: "Never look at the sun without real eclipse glasses (marked ISO 12312-2). Ordinary sunglasses won’t do, and a phone’s camera needs a filter too. Without glasses: make a small hole in a piece of card and look at the spot of sun it throws on the ground. It gets the same bite as the sun.", what: "The moon is 400 times smaller than the sun and 400 times nearer. That is why it fits right in front." },
  },
  ecl: {
    sv: { name: "En månförmörkelse", how: "Händer några gånger på tio år där du bor. Månen blir kopparröd, och du behöver bara titta upp.", what: "Alla solnedgångar på jorden, projicerade på månen." },
    en: { name: "A lunar eclipse", how: "Happens a few times in ten years where you live. The moon turns copper red, and all you need to do is look up.", what: "Every sunset on earth, projected on the moon." },
  },
};
export const textOf = (id: string, lang: Lang): ItemText => TEXTS[id]![lang];

/** The constellations there is nothing to tick off in, but that have stars with names. `Hya` is the water snake here and the Hyades among the items. */
const OTHERS: Record<string, { sv: string; en: string }> = {
  Ant: { sv: "Luftpumpen", en: "Antlia" },
  Aqr: { sv: "Vattumannen", en: "Aquarius" },
  CVn: { sv: "Jakthundarna", en: "Canes Venatici" },
  Cam: { sv: "Giraffen", en: "Camelopardalis" },
  Cap: { sv: "Stenbocken", en: "Capricornus" },
  Cen: { sv: "Kentauren", en: "Centaurus" },
  Cet: { sv: "Valfisken", en: "Cetus" },
  Cnc: { sv: "Kräftan", en: "Cancer" },
  Col: { sv: "Duvan", en: "Columba" },
  Com: { sv: "Berenikes hår", en: "Coma Berenices" },
  Crt: { sv: "Bägaren", en: "Crater" },
  Equ: { sv: "Lilla hästen", en: "Equuleus" },
  Eri: { sv: "Eridanus", en: "Eridanus" },
  For: { sv: "Ugnen", en: "Fornax" },
  Hya: { sv: "Vattenormen", en: "Hydra" },
  LMi: { sv: "Lilla lejonet", en: "Leo Minor" },
  Lac: { sv: "Ödlan", en: "Lacerta" },
  Lib: { sv: "Vågen", en: "Libra" },
  Lyn: { sv: "Lodjuret", en: "Lynx" },
  Mic: { sv: "Mikroskopet", en: "Microscopium" },
  Mon: { sv: "Enhörningen", en: "Monoceros" },
  Oph: { sv: "Ormbäraren", en: "Ophiuchus" },
  PsA: { sv: "Södra fisken", en: "Piscis Austrinus" },
  Psc: { sv: "Fiskarna", en: "Pisces" },
  Pup: { sv: "Akterskeppet", en: "Puppis" },
  Pyx: { sv: "Kompassen", en: "Pyxis" },
  Scl: { sv: "Bildhuggaren", en: "Sculptor" },
  Sco: { sv: "Skorpionen", en: "Scorpius" },
  Sct: { sv: "Skölden", en: "Scutum" },
  Ser: { sv: "Ormen", en: "Serpens" },
  Sex: { sv: "Sextanten", en: "Sextans" },
  Sge: { sv: "Pilen", en: "Sagitta" },
  Sgr: { sv: "Skytten", en: "Sagittarius" },
  Tri: { sv: "Triangeln", en: "Triangulum" },
  Vul: { sv: "Räven", en: "Vulpecula" },
};
export const constellation = (con: string, lang: "sv" | "en") => OTHERS[con]?.[lang] ?? textOf(con, lang).name;
