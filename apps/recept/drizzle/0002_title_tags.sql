-- Once, for what was there before: a tag that stands in the title is set (tagsInTitle in src/shared/tags.ts).
UPDATE `recipes` SET `tags` = json_insert(`tags`, '$[#]', 'soppa') WHERE lower(`title`) LIKE '%soppa%' AND NOT EXISTS (SELECT 1 FROM json_each(`recipes`.`tags`) WHERE `value` = 'soppa');
--> statement-breakpoint
UPDATE `recipes` SET `tags` = json_insert(`tags`, '$[#]', 'pasta') WHERE lower(`title`) LIKE '%pasta%' AND NOT EXISTS (SELECT 1 FROM json_each(`recipes`.`tags`) WHERE `value` = 'pasta');
--> statement-breakpoint
UPDATE `recipes` SET `tags` = json_insert(`tags`, '$[#]', 'vego') WHERE lower(`title`) LIKE '%vego%' AND NOT EXISTS (SELECT 1 FROM json_each(`recipes`.`tags`) WHERE `value` = 'vego');
--> statement-breakpoint
UPDATE `recipes` SET `tags` = json_insert(`tags`, '$[#]', 'fisk') WHERE lower(`title`) LIKE '%fisk%' AND NOT EXISTS (SELECT 1 FROM json_each(`recipes`.`tags`) WHERE `value` = 'fisk');
--> statement-breakpoint
UPDATE `recipes` SET `tags` = json_insert(`tags`, '$[#]', 'kyckling') WHERE lower(`title`) LIKE '%kyckling%' AND NOT EXISTS (SELECT 1 FROM json_each(`recipes`.`tags`) WHERE `value` = 'kyckling');
--> statement-breakpoint
UPDATE `recipes` SET `tags` = json_insert(`tags`, '$[#]', 'helg') WHERE lower(`title`) LIKE '%helg%' AND NOT EXISTS (SELECT 1 FROM json_each(`recipes`.`tags`) WHERE `value` = 'helg');
--> statement-breakpoint
UPDATE `recipes` SET `tags` = json_insert(`tags`, '$[#]', 'storkok') WHERE lower(`title`) LIKE '%storkok%' AND NOT EXISTS (SELECT 1 FROM json_each(`recipes`.`tags`) WHERE `value` = 'storkok');
--> statement-breakpoint
UPDATE `recipes` SET `tags` = json_insert(`tags`, '$[#]', 'enkel') WHERE lower(`title`) LIKE '%enkel%' AND NOT EXISTS (SELECT 1 FROM json_each(`recipes`.`tags`) WHERE `value` = 'enkel');
