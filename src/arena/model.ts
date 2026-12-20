export const games = {
  racers: {
    name: "Frost Racers",
    description: "Steer through the glowing gates. Each gate adds 25 metres.",
  },
  tower: {
    name: "Tower Stack",
    description: "Drop the moving ice. Keep every edge aligned.",
  },
  darts: {
    name: "Dart Challenge",
    description: "Time five shots as the arrow moves up and down.",
  },
};
export type Game = keyof typeof games;
// Keep old session results readable while limiting new games to these choices.
export const availableGames: Game[] = ["tower", "darts"];
export type Block = { x: number; z: number; w: number; d: number };
export type Run = {
  started?: number;
  pauseMs?: number;
  reason?: string;
  original?: number;
  bonus?: number;
  distance?: number;
  xp?: number;
  id: string;
  seed: number;
  lane?: number;
  score: number;
  steps: number;
  status: "Playing" | "Completed";
  at: number;
  paused?: number;
  blocks: Block[];
  cut?: Block;
  perfect?: boolean;
  hits: [number, number][];
};
export type Tournament = {
  id: string;
  game: Game;
  challenge: string;
  amount: number;
  round: number;
  eligible?: string[];
  prior: Record<
    string,
    { score: number; round: number; original?: number; bonus?: number }
  >;
  prompts: Record<string, string>;
  responses: Record<string, string>;
  choices: Record<string, string>;
  until: number;
  start?: number;
  done?: boolean;
  winners?: string[];
  votes: Record<string, boolean>;
  runs: Record<string, Run>;
};
export type Frost = Record<
  Game,
  Record<string, { best: number; run?: Run }>
> & { event?: Tournament };

export type Stream = {
  game: Game | "sprint";
  player: string;
  session: string;
  started: number;
  official: boolean;
  end?: number;
  viewers: number;
  score: number;
};
