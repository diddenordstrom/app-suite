/**
 * Everyday subjects and the words that give them away, so that a first note about the car can be offered #bilen
 * before the user has made the tag. Only ever suggested, never set. A word ending in * matches its beginning.
 */
export const SUBJECTS: Readonly<Record<string, readonly string[]>> = {
  "#bilen": ["bil", "bilen", "bilens", "däck*", "sommardäck*", "vinterdäck*", "besikt*", "verkstad*", "oljebyte*", "servicebok*", "parkering*", "biltvätt*", "tanka*", "laddstolpe*", "takbox*"],
  "#huset": ["huset", "husets", "taket", "hängränn*", "fasad*", "golvet", "köket", "badrum*", "diskmaskin*", "tvättmaskin*", "dammsug*", "element*", "värmepump*", "tapet*", "måla", "snickra*", "borr*", "skruv*", "brandvarnar*", "avlopp*", "kran", "kranen", "ventilation*"],
  "#trädgården": ["trädgård*", "gräsmatt*", "gräsklipp*", "häck", "häcken", "plantera*", "odla*", "ogräs*", "kompost*", "växthus*", "rabatt*", "beskär*", "frön", "kratta*"],
  "#ekonomi": ["räkning*", "faktur*", "bolån*", "ränta*", "räntan", "försäkring*", "deklar*", "spara*", "sparkonto*", "budget*", "elavtal*", "abonnemang*", "pension*", "aktie*", "fond*"],
  "#klappar": ["present*", "julklapp*", "klapp", "klappen", "önskar sig", "önskelist*", "vill ha en"],
  "#hälsa": ["läkare*", "tandläkar*", "vårdcentral*", "vaccin*", "medicin*", "sjukgymnast*", "glasögon*", "optiker*"],
  "#träning": ["träna*", "träning*", "gymmet", "löpning*", "löppass*", "sprang", "intervall*", "långpass*", "cykla*", "simma*", "maraton*", "loppet"],
  "#mat": ["middag*", "recept*", "laga mat", "lagade mat", "bakade", "baka", "surdeg*", "matlåd*", "restaurang*", "grilla*", "kryddor*"],
  "#resor": ["resa", "resan", "resor", "semester*", "flyg*", "hotell*", "packlist*", "boka tåg*", "tågbiljett*", "campa*", "fjäll*", "utlandet", "roadtrip*"],
  "#jobb": ["jobbet", "chefen", "kolleg*", "möte med", "lönesamtal*", "kontoret", "projektet", "kund", "kunden", "deadline*"],
  "#läsa": ["boken", "bokserie*", "läste", "läsa", "författar*", "ljudbok*", "podd*", "bibliotek*"],
  "#titta": ["film", "filmen", "serien", "tv-serie*", "dokumentär*", "säsong*", "bio", "biobiljett*"],
  "#idé": ["idé", "idéer", "tänk om", "borde bygga", "skulle kunna bygga", "feature*", "funktion som", "brainstorm*"],
  "#dadlore": ["dad lore", "pappaskämt*", "pappalogik", "lagade själv", "fixade själv", "på min tid"],
};
