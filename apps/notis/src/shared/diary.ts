import { daysBetween } from "./when";

/** Shared, so that the notification asks what the page then shows. Mostly about oneself, never two days in a row about the same thing. */
export const QUESTIONS = [
  { sv: "Vad vill du minnas av i dag?", en: "What do you want to remember of today?" },
  { sv: "Vad gav dig energi i dag, och vad tog?", en: "What gave you energy today, and what took it?" },
  { sv: "När kände du dig mest som dig själv?", en: "When did you feel most like yourself?" },
  { sv: "Vem träffade du, och vad pratade ni om?", en: "Who did you meet, and what did you talk about?" },
  { sv: "Vad reagerade du starkare på än du väntat dig?", en: "What did you react to more strongly than you expected?" },
  { sv: "Vad gjorde dig glad?", en: "What made you happy?" },
  { sv: "Vad skjuter du upp, och vad är det du vill slippa?", en: "What are you putting off, and what is it you want to avoid?" },
  { sv: "Vilken liten stund vill du ha kvar om tio år?", en: "Which small moment do you want to still have in ten years?" },
  { sv: "Vad skulle du göra annorlunda om dagen gick i repris?", en: "What would you do differently if you had today again?" },
  { sv: "Vad har du på hjärtat just nu?", en: "What is on your mind right now?" },
  { sv: "Vem har du tänkt på utan att höra av dig?", en: "Who have you thought of without getting in touch?" },
  { sv: "Vad har du ändrat dig om på sistone?", en: "What have you changed your mind about lately?" },
  { sv: "Vad ser du fram emot?", en: "What are you looking forward to?" },
  { sv: "Vad behöver du mer av just nu?", en: "What do you need more of right now?" },
  { sv: "Vilket minne dök upp i dag, och vad väckte det?", en: "Which memory came back today, and what woke it?" },
  { sv: "Vad är du nöjd med att du gjorde?", en: "What are you glad you did?" },
  { sv: "Har du lovat någon något?", en: "Did you promise anyone anything?" },
  { sv: "Vad oroar dig, och vad av det kan du påverka?", en: "What worries you, and which part of it can you do something about?" },
  { sv: "Vad sa någon som stannade kvar?", en: "What did someone say that stayed with you?" },
] as const;

/** Which question a day has: the next one each day, then from the start again. */
export const questionOf = (day: string): number => ((daysBetween("2026-01-01", day) % QUESTIONS.length) + QUESTIONS.length) % QUESTIONS.length;
/** Another one, in steps that pass them all before one comes back and don't use up tomorrow's first. */
export const anotherQuestion = (at: number): number => (at + 7) % QUESTIONS.length;
