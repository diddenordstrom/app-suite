/** Shapes the API returns for a gang and its players (the client's view of server/app.ts). */
export interface Player {
  id: string;
  name: string;
  archived: boolean;
}

export interface Gang {
  code: string;
  name: string;
  players: Player[];
}
