import { shopName } from "./amounts";
import { buyName } from "./packs";

/*
 * What is in food: kcal, protein, carbohydrates and fat in 100 g, as it is bought (raw meat, dry pasta). From the
 * Swedish Food Agency's food database (Livsmedelsverkets livsmedelsdatabas, 2026), by the name after each line; those
 * without one are not in it, or not under a name that fits, and are the usual values on a packet.
 */

export type Per100 = readonly [kcal: number, protein: number, carbs: number, fat: number];
/** Grams in each measure; "" is one of them, and `port` what one person gets when the recipe doesn't say how much. Packets that shared/packs.ts knows are not repeated. */
type Grams = Partial<Record<"dl" | "" | "port" | "paket" | "burk" | "påse" | "kruka" | "knippe" | "klyfta" | "skiva", number>>;
type Row = [is: RegExp, per100: Per100, grams: Grams];
export interface Food { per100: Per100; grams: Grams }

/** So little of it, or so little in it, that it isn't counted, nor said to be missing. */
const NOTHING = /^(?:ev )?(?:salt|peppar|vatten|is)$|salt$|peppar(?:korn)?$|krydda$|^(?:chili|paprika|vitlöks|lök)pulver|flakes|kummin|^curry$|kanel|nejlika|muskot|lagerblad|buljong|fond$|vinäger|ättika|soja$|senap$|bakpulver|vanilj|ingefära|sambal|chili$|jalapeño|örter|persilja|koriander|basilika|dill$|timjan|rosmarin|oregano|dragon|gräslök|mynta|salvia|citronmeliss|^citron$|^lime$|kapris|crema di balsamico|balsamico|grillspett/;

/** Where how it is prepared makes it another food, so it is looked for as the recipe has it. */
const WRITTEN: Row[] = [
  [/laxsida/, [210, 20.2, 0.7, 14.1], { "": 900 }], // Lax odlad Norge fjordlax rå
  [/kokt ris/, [113, 2.4, 25, 0.2], { dl: 70, port: 180 }], // Ris jasmin kokt m. salt
  [/äggul/, [325, 15.9, 1.9, 28.6], { "": 17 }], // Äggula rå
  [/äggvit/, [48, 11.1, 0.8, 0], { "": 33 }], // Äggvita rå
  [/citronsaft/, [29, 0.6, 6.5, 0], { dl: 100 }], // Citronjuice färskpressad
  [/limesaft/, [40, 0.4, 9.1, 0.1], { dl: 100 }], // Limejuice färskpressad
  [/apelsinsaft/, [48, 0.7, 10.6, 0.2], { dl: 100 }], // Apelsinjuice färskpressad
  [/färsk(?:a)? lasagneplatt/, [270, 11, 52, 2.5], { "": 35 }],
  [/lammfärsbiff/, [245, 17.4, 0, 19.7], { "": 100 }], // Lamm färs rå fett 20%
  [/räkor med skal/, [32, 7, 0, 0.3], {}],
  [/kyckling\S* med skinn och ben/, [130, 12, 0, 9], { "": 150 }],
  [/hel .*kyckling/, [214, 22.6, 0, 13.8], { "": 650 }], // Kyckling grillad m. skinn
  [/pulled pork/, [180, 16, 12, 7.5], {}],
  [/middagsklart/, [190, 1.5, 5, 18], {}],
  [/vitost/, [220, 12, 4, 17], {}],
  [/lätt crème fraiche/, [138, 2.9, 5.2, 11.9], { dl: 100 }], // Crème fraiche lätt fett 13%
  [/soltorkade? tomater i olja/, [190, 5, 8.7, 12.5], { port: 15 }], // Tomat torkad m. olja
  [/crème av soltorkade/, [250, 4, 12, 20], { dl: 100 }],];

/** The first that fits, so what is special stands before what is common. */
const FOODS: Row[] = [
  [/(?:^|jasmin|basmati|avorio|arborio|risotto|svart |långkornigt |rundkornigt )ris$/, [354, 7.5, 78.2, 0.7], { port: 70 }], // Ris jasmin okokt
  [/couscous/, [361, 12.8, 72.4, 0.6], { port: 70 }], // Couscous
  [/bulgur/, [353, 12.3, 68.2, 1.3], { port: 70 }], // Bulgur
  [/quinoa/, [368, 14, 57, 6], { port: 70 }],
  [/matvete/, [340, 12, 65, 2], { port: 70 }],
  [/fullkornspasta/, [345, 11, 66.6, 1.5], { port: 90 }], // Pasta fullkorn okokt
  [/(?:pasta|spaghett?i|penne|linguine|tagliatelle|fusilli|rigatoni|farfalle|makaroner|risoni|lasagneplattor)$/, [358, 11.9, 71.5, 1.3], { dl: 85, "": 18, port: 90 }], // Pasta okokt
  [/glasnudlar/, [350, 0.2, 85.6, 0.1], { port: 62 }], // Nudlar glasnudlar okokta
  [/risnudlar/, [360, 3.4, 83.2, 0.6], { port: 62 }], // Nudlar risnudlar okokta
  [/nudlar/, [377, 14, 68.2, 4.2], { port: 62 }], // Nudlar äggnudlar okokta
  [/gnocchi/, [165, 4, 34, 0.8], { port: 150 }],
  [/sötpotatis/, [86, 1.6, 17, 0.1], { "": 300, port: 200 }],
  [/bakpotatis/, [81, 1.8, 16.8, 0.1], { "": 300 }], // Potatis höst rå
  [/potatis/, [81, 1.8, 16.8, 0.1], { "": 100, dl: 65, port: 200 }], // Potatis höst rå
  [/pizzakit/, [215, 6, 41, 2.5], { "": 600 }],
  [/tortillachips/, [461, 7.1, 63.6, 17.9], { port: 25 }], // Chips majs tortilla 
  [/tortilla(?:bröd)?$/, [310, 8, 50, 8], { "": 60, port: 100 }],
  [/tacoskal/, [481, 5.5, 59.9, 23.5], { "": 12, port: 36 }], // Tacoskal
  [/pitabröd/, [274, 8.6, 53.6, 1.6], { "": 60, port: 60 }], // Bröd vitt vete vatten fibrer ca 3,5% typ pitabröd
  [/hamburgerbröd/, [290, 8, 47, 6.7], { "": 60, port: 60 }], // Hamburgerbröd
  [/baguette/, [270, 8.5, 53.2, 1.7], { "": 150, port: 60 }], // Bröd vitt vete fibrer ca 2,5% typ baguette
  [/krutonger/, [415, 11.9, 73.5, 6.6], { dl: 20, port: 10 }], // Brödkrutonger 
  [/(?:form|rost)bröd/, [249, 8.6, 44, 3], { "": 30, skiva: 30, port: 50 }], // Bröd vitt fibrer ca 5% typ formfranska
  [/(?:ströbröd|panko)/, [402, 10.3, 65.6, 8.6], { dl: 55, port: 15 }], // Ströbröd malt hårt bröd fullkorn vete råg socker fibrer ca 5%
  [/bröd/, [261, 7.5, 47.7, 2.7], { "": 40, skiva: 40, port: 50 }], // Bröd vitt fibrer ca 5% typ limpa
  [/vetemjöl/, [352, 8.5, 72.4, 1.9], { dl: 60, port: 10 }], // Vetemjöl
  [/(?:majsstärkelse|maizena|potatismjöl)/, [362, 0, 87.5, 0.7], { dl: 55, port: 2 }], // Majsstärkelse
  [/honung/, [332, 0.3, 81.5, 0], { dl: 140, port: 7 }], // Honung
  [/(?:lingon|hallon|jordgubbs|blåbärs)?sylt$/, [148, 0.2, 35.3, 0.2], { dl: 125, port: 25 }], // Lingonsylt
  [/marmelad/, [238, 0.3, 57.7, 0.1], { dl: 125, port: 20 }], // Marmelad olika smaker
  [/gelé$/, [280, 0.2, 68.4, 0], { dl: 125, port: 10 }], // Gelé röda vinbär
  [/rårörda lingon/, [43, 0.4, 8.8, 0.4], { dl: 110, port: 25 }], // Lingonsylt sötningsm.
  [/lingon/, [56, 0.5, 10.7, 0.7], { dl: 60, port: 10 }], // Lingon
  [/(?:socker|sirap)/, [405, 0, 99.6, 0], { dl: 90, port: 2 }], // Socker
  [/matlagningsgrädde/, [162, 3, 4.2, 15], { dl: 100, port: 50 }], // Matlagningsgrädde fett 15%
  [/grädde/, [374, 2.1, 3, 40], { dl: 100, port: 40 }], // Vispgrädde fett 40%
  [/crème fraiche/, [312, 2, 1.6, 33.6], { dl: 100, port: 30 }], // Crème fraiche fett 32%
  [/gräddfil/, [128, 2.5, 4, 11.5], { dl: 100, port: 30 }], // Gräddfil fett 12%
  [/smetana/, [320, 2.5, 3, 33], { dl: 100, port: 30 }],
  [/turkisk yoghurt/, [109, 3.6, 5.2, 8.3], { dl: 100, port: 75 }], // Yoghurt naturell fett 10%
  [/yoghurt/, [56, 3.4, 4.5, 2.7], { dl: 100, port: 75 }], // Yoghurt naturell fett 3% berikad
  [/kokosmjölk/, [239, 2.3, 3.5, 24], { dl: 100, port: 50 }], // Kokosmjölk fett ca 24%
  [/kondenserad mjölk/, [358, 7.7, 62.5, 8.3], { dl: 130 }], // Kondenserad mjölk konserv. konc. m. socker fett ca 9%
  [/mjölk/, [60, 3.6, 4.6, 3], { dl: 103, port: 50 }], // Mjölk fett 3% berikad
  [/halloumi/, [292, 22.3, 1.9, 21.9], { port: 100 }], // Ost halloumi rå fett 22%
  [/(?:feta|salladsost)/, [272, 16.7, 2.1, 22.1], { port: 30 }], // Salladsost fett 22%
  [/mozzarella/, [214, 15.6, 0.8, 16.6], { "": 125, dl: 40, port: 30 }], // Ost mozzarella fett 18%
  [/burrata/, [250, 13, 2, 21], { paket: 125, "": 125, port: 60 }],
  [/(?:parmesan|pecorino|grana)/, [428, 31.1, 4.2, 32.2], { dl: 40, port: 8 }], // Ost hårdost parmesan fett 30% typ Parmiggiano Reggiano
  [/kräftost/, [240, 9, 5, 20], {}],
  [/getost/, [345, 20.6, 1.4, 29], { port: 40 }], // Vitmögelost getost chèvre fett 25%
  [/(?:ädelost|gorgonzola)/, [355, 19, 1, 30], { port: 30 }],
  [/färskost/, [276, 6.1, 2.4, 27.3], { dl: 100, port: 25 }], // Färskost cream cheese fett 27%
  [/(?:^|herrgårds|präst|lagrad |riven |väster\S*|grevé|hushålls|pizza)ost$/, [358, 26.2, 3, 27.1], { dl: 40, port: 20 }], // Ost hårdost fett 28%
  [/(?:gruyère|gouda|cheddar)/, [392, 25.2, 3.3, 31.2], { dl: 40, port: 20 }], // Ost hårdost fett 31%
  [/majonnäs/, [666, 1.3, 5, 72.4], { dl: 95, port: 15 }], // Majonnäs fett 80%
  [/jordnötssmör/, [615, 22.6, 14.3, 51], { dl: 105, port: 15 }], // Jordnötssmör
  [/sm(?:ör|ör eller margarin)$/, [766, 0.6, 0, 86.3], { dl: 95, port: 7 }], // Smör fett 80%
  [/margarin/, [646, 0, 3, 71.6], { dl: 95, port: 7 }], // Bordsmargarin fett 75% berikad typ Becel Gold
  [/sesamolja/, [884, 0, 0, 100], { dl: 92, port: 5 }], // Sesamolja
  [/olivolja/, [884, 0, 0, 100], { dl: 92, port: 7 }], // Olivolja
  [/olja$/, [884, 0, 0, 100], { dl: 92, port: 7 }], // Rapsolja
  [/blandfärs/, [226, 18.5, 0, 17], { port: 125 }],
  [/lammfärs/, [245, 17.4, 0, 19.7], { port: 125 }], // Lamm färs rå fett 20%
  [/nötfärs/, [211, 19.4, 0, 15], { port: 125 }], // Nöt färs rå fett 15%
  [/(?:högrev|grytbitar)/, [145, 20.6, 0, 6.9], { port: 150 }], // Nöt högrev rå fett bortskuret
  [/oxfilé/, [124, 21.7, 0, 4.1], { "": 150, port: 150 }], // Nöt oxfilé rå
  [/ryggbiff/, [123, 21.8, 0, 3.8], { port: 150 }], // Nöt ryggbiff rå
  [/(?:lövbiff|innanlår)/, [111, 23.8, 0, 1.6], { port: 150 }], // Nöt innanlår rå
  [/kalvschnitzel/, [107, 21, 0, 2.5], { "": 100, port: 125 }], // Kalv innanlår rå
  [/fläskfilé/, [107, 20.6, 0, 2.6], { port: 150 }], // Gris fläskfilé rå
  [/fläsk(?:kotlett|kött)/, [103, 21.6, 0, 1.7], { "": 130, port: 130 }], // Gris fläskkotlett rå fett bortskuret
  [/fläskkarré/, [171, 17.8, 0, 11.2], { port: 150 }], // Gris fläskkarré rå
  [/stekfläsk/, [353, 11.6, 0, 34.6], { port: 75 }], // Gris sidfläsk el. stekfläsk skivor rimmat rå
  [/(?:sidfläsk|pancetta)/, [394, 15.4, 0, 37.5], { port: 40 }], // Gris sidfläsk rökt
  [/bacon/, [344, 13.4, 0, 32.8], { port: 30 }], // Gris bacon rå
  [/(?:prosciutto|parmaskinka|lufttorkad skinka)/, [245, 31.9, 1.5, 12.4], { port: 25 }], // Gris skinka lufttorkad italiensk
  [/skinka/, [138, 21, 0, 6], { port: 30 }], // Gris skinka rökt fett 6%
  [/falukorv/, [254, 12.7, 7.9, 19.3], { port: 150 }], // Korv falukorv fett 19% kött 58%
  [/salsiccia/, [270, 21.8, 4.7, 18.3], { "": 100 }], // Korv salsiccia rå kött 73%
  [/chorizo/, [286, 14.3, 4.1, 23.8], { "": 90 }], // Korv chorizo stekt kött 73%
  [/korv/, [254, 12.7, 7.9, 19.3], { "": 60, port: 120 }], // Korv falukorv fett 19% kött 58%
  [/kycklinginnerfilé/, [104, 23.1, 0, 1.2], { "": 50, port: 150 }], // Kyckling bröstfilé rå u. skinn
  [/kycklinglårfilé/, [114, 19.6, 0, 3.9], { "": 90, port: 150 }], // Kyckling lår rå u. skinn
  [/kyckling(?:filé|bröst|kött)?/, [104, 23.1, 0, 1.2], { "": 150, paket: 200, port: 150 }], // Kyckling bröstfilé rå u. skinn
  [/lax/, [210, 20.2, 0.7, 14.1], { "": 125, port: 125 }], // Lax odlad Norge fjordlax rå
  [/(?:torsk|sej|kolja)/, [78, 18.2, 0, 0.5], { "": 125, port: 125 }], // Torsk rå
  [/tonfisk/, [106, 24.1, 0, 1], { port: 60 }], // Tonfisk i vatten konserv. avrunnen
  [/räkor/, [77, 17.6, 0, 0.6], { port: 25 }], // Räka kokt
  [/kräftstjärtar i lag/, [45, 10, 0, 0.5], {}],
  [/kräftstjärtar/, [71, 15.6, 0.2, 0.8], { burk: 100, port: 25 }], // Kräfta kokt
  [/sardell/, [170, 19.2, 0.3, 10.3], { "": 4 }], // Sardeller konserv.
  [/(?:löjrom|kaviar|stenbitsrom)/, [84, 10.6, 2.5, 3.4], { burk: 80, port: 15 }], // Stenbitsrom
  [/ägg$/, [136, 12.1, 0, 9.8], { "": 55, port: 55 }], // Ägg rått
  [/vitlök$/, [128, 6.8, 21.9, 0.2], { klyfta: 4, "": 40 }], // Vitlök
  [/purjolök/, [30, 1.6, 4.1, 0.2], { "": 200, port: 20 }], // Purjolök
  [/schalottenlök/, [39, 1.2, 7.3, 0.1], { "": 35, port: 10 }], // Lök gul
  [/salladslök/, [30, 1.6, 4.1, 0.2], { "": 20, påse: 125, knippe: 100, port: 10 }], // Purjolök
  [/pärllök/, [39, 1.2, 7.3, 0.1], { "": 15 }], // Lök gul
  [/syltlök/, [83, 0.9, 18.7, 0.1], { dl: 65, port: 15 }], // Syltlök inlagd
  [/rödlök/, [46, 1.2, 9, 0.1], { "": 100, port: 15 }], // Lök röd
  [/(?:gul )?lök$/, [39, 1.2, 7.3, 0.1], { "": 110, port: 15 }], // Lök gul
  [/morötter/, [36, 0.7, 6.6, 0.2], { "": 80, port: 75 }], // Morot
  [/palsternacka/, [71, 1.7, 12.6, 0.6], { "": 130, port: 75 }], // Palsternacka
  [/kålrabbi/, [29, 1.7, 4.4, 0.1], { "": 250 }], // Kålrabbi
  [/kål- och morotsmix/, [32, 1.2, 5.7, 0], { "": 250 }], // Vitkål
  [/vitkål/, [32, 1.2, 5.7, 0], { "": 1000, port: 60 }], // Vitkål
  [/brysselkål/, [44, 3.4, 4.7, 0.3], { port: 75 }], // Brysselkål
  [/broccoli/, [36, 2.9, 3.5, 0.6], { "": 350, port: 75 }], // Broccoli
  [/spenat/, [23, 3, 1.4, 0.4], { paket: 65, port: 25 }],
  [/(?:rucola|mache)/, [21, 3.6, 0, 0.4], { dl: 7, port: 15 }], // Ruccolasallat
  [/romansallad/, [16, 1.9, 0.9, 0.2], { "": 200, port: 40 }], // Romansallat
  [/tomatsallad/, [54, 0.8, 2.7, 4.2], { "": 600, port: 100 }], // Tomatsallad m. vinägrett
  [/(?:isbergs|kris?p)?sallad$/, [14, 0.8, 2.5, 0.1], { "": 400, kruka: 120, port: 40 }], // Isbergssallat
  [/bostongurka/, [78, 1, 16.6, 0.4], { dl: 110, port: 15 }], // Bostongurka
  [/gurka$/, [13, 0.8, 2.3, 0.1], { "": 350, port: 50 }], // Gurka
  [/(?:(?:krossade|passerade|hela) tomater|konserverade körsbärstomater)/, [22, 0.8, 3.7, 0.2], { dl: 100, burk: 400, paket: 390 }], // Tomat krossad konserv. m. lag
  [/soltorkade tomater/, [190, 5, 8.7, 12.5], { dl: 55, paket: 130, port: 15 }], // Tomat torkad m. olja
  [/(?:körsbärs|cocktail|romantica)tomater/, [25, 0.8, 4.4, 0.1], { "": 12, port: 50 }], // Tomat körsbärstomat röd
  [/tomater$/, [18, 0.8, 2.6, 0.1], { "": 90, port: 60 }], // Tomat
  [/tomatpuré/, [84, 4.4, 13.5, 0.2], { dl: 110, port: 5 }], // Tomatpuré konc. konserv.
  [/ajvar/, [70, 1.2, 6.9, 3.5], { dl: 100, port: 15 }], // Ajvar relish
  [/paprika$/, [22, 0.5, 4.1, 0.2], { "": 150, port: 40 }], // Paprika röd
  [/zucchini/, [14, 0, 2.5, 0.1], { "": 300, port: 75 }], // Squash
  [/aubergine/, [19, 1.1, 2.2, 0.1], { "": 300, port: 75 }], // Aubergine
  [/champinjoner/, [27, 2.4, 2.7, 0.2], { "": 15, port: 50 }], // Champinjon
  [/kantareller/, [36, 1.4, 4.8, 0.7], { port: 35 }], // Kantarell konserv. u. lag
  [/selleri/, [16, 0.7, 1.5, 0.2], { "": 45, port: 20 }],
  [/sparris/, [24, 2.5, 2.5, 0.3], { port: 75 }],
  [/sockerärtor/, [37, 3.4, 4.3, 0.2], { paket: 150, port: 40 }], // Sockerärtor
  [/(?:ärter|ärtor)/, [82, 5.5, 11, 0.6], { port: 75 }],
  [/haricots verts/, [33, 1.8, 4, 0.2], { port: 75 }],
  [/sojabönor/, [130, 10.9, 4.9, 6.4], { dl: 65, port: 30 }], // Sojabönor färska förvällda u. skal
  [/kikärt?[eo]r/, [128, 7.5, 15.7, 2.5], { burk: 230, dl: 65 }], // Kikärtor konserv. u. lag
  [/bönor/, [110, 7, 15, 0.6], { burk: 230, dl: 65, port: 50 }],
  [/minimajs/, [26, 2.3, 3, 0.3], { burk: 200 }],
  [/majs$/, [80, 2.1, 12.9, 1.5], { burk: 150, dl: 65, port: 30 }], // Majskorn konserv. u. lag
  [/linser/, [339, 24.4, 52.5, 0.8], { dl: 85 }], // Linser torkade
  [/avokado/, [197, 1.9, 1.7, 19.6], { "": 140, port: 40 }], // Avokado
  [/gröna oliver/, [128, 0.6, 1.1, 13.1], { dl: 60, port: 15 }], // Oliver gröna m. paprikafyllning avrunna
  [/oliver/, [142, 0.8, 1.8, 14.1], { dl: 60, port: 15 }], // Oliver svarta m. olja avrunna
  [/bambuskott/, [24, 2.7, 1.7, 0.2], { burk: 130, dl: 60 }], // Bambuskott konserv. u. lag
  [/grönsaker/, [36, 0.7, 6.6, 0.2], { port: 75 }], // Morot
  [/ananasring/, [86, 0.4, 20.2, 0.1], { "": 35 }], // Ananas konserv. m. sockerlag
  [/mango/, [52, 0.7, 11.2, 0], { "": 250, port: 40 }], // Mango
  [/apelsin$/, [50, 0.8, 10.4, 0.2], { "": 150, port: 40 }], // Apelsin
  [/hallon/, [34, 1.2, 4.1, 0.6], { dl: 60, port: 40 }], // Hallon
  [/bär$/, [45, 0.9, 8.5, 0.5], { dl: 60, port: 40 }],
  [/jordnötter/, [605, 22.4, 9.3, 51.3], { dl: 65, port: 10 }], // Jordnötter rostade saltade
  [/cashewnötter/, [597, 18, 19.1, 48.7], { dl: 60, port: 10 }], // Cashewnötter rostade u. salt
  [/pinjenötter/, [697, 14.8, 8.9, 66.8], { dl: 60, port: 5 }], // Pinjefrö
  [/sesamfrön/, [644, 20.9, 2.7, 59.7], { dl: 60, port: 3 }], // Sesamfrö u. skal
  [/digestivekex/, [476, 6.4, 66.1, 19.8], { "": 15 }], // Kex digestive fullkorn 23%
  [/mörk choklad/, [556, 5.6, 59.8, 32.8], { port: 10 }], // Bakchoklad mörk
  [/vit choklad/, [555, 6, 59, 32], { port: 5 }],
  [/choklad/, [535, 5.2, 58.1, 30.8], { port: 10 }], // Mjölkchoklad
  [/dulce de leche/, [315, 7, 55, 7], { dl: 130 }],
  [/daim/, [530, 3, 60, 31], { "": 56 }],
  [/sweet chilisås/, [207, 0.8, 43.4, 2.9], { dl: 120, port: 15 }], // Sweet chilisås
  [/chilisås/, [81, 1.5, 16.7, 0.5], { dl: 115, port: 15 }], // Chilisås tomat
  [/ketchup/, [91, 1, 18.5, 0.5], { dl: 115, port: 15 }], // Ketchup
  [/barbecuesås/, [170, 1, 40, 0.5], { dl: 120, port: 30 }],
  [/teriyakisås/, [110, 3.2, 22.2, 0.8], { dl: 120, port: 30 }], // Teriyakisås
  [/ostronsås/, [110, 2, 25, 0.2], { dl: 120, port: 15 }],
  [/currypasta/, [130, 3, 12, 7], { dl: 110, port: 10 }],
  [/tacokrydda/, [270, 8, 45, 5], { påse: 28, port: 7 }],
  [/jäst/, [110, 12.1, 14.1, 0.4], { port: 5 }], // Jäst färsk
  [/gelatin/, [350, 86, 0, 0.1], { "": 2 }], // Gelatinblad el. gelatinpulver
  [/(?:vin|cider)$/, [20, 0.1, 2, 0], { dl: 100 }],];

const among = (rows: Row[], name: string): Food | undefined => { const r = rows.find(([is]) => is.test(name)); return r && { per100: r[1], grams: r[2] }; };
/** An ingredient as a food: null is nothing to count, undefined one that isn't known. Of "a eller b" it is the first that is known. */
export function contentsOf(written: string): Food | null | undefined {
  const name = shopName(written);
  const special = among(WRITTEN, name);
  if (special) return special;
  for (const n of [buyName(written), ...name.split(/ eller | alt /).map(buyName)]) {
    if (NOTHING.test(n)) return null;
    const f = among(FOODS, n);
    if (f) return f;
  }
  return undefined;
}
