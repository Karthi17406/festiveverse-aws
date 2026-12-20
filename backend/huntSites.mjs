// Each pair covers one district. Switch sites and rotate the items each UTC day.
export const sites = [
  [
    [3, 54, "Follow the southern path toward the village square."],
    [-5, 112, "Search the snowy verges south of the square."],
  ],
  [
    [57, -131, "Look between the homes on Lantern Row."],
    [5, -213, "Explore the approach to Personal Homes."],
  ],
  [
    [-80, 136, "Look around Holly Market."],
    [130, 83, "Wander through Orchard Lane."],
  ],
  [
    [149, 0, "Listen for water on the eastern road."],
    [-146, 0, "Explore the bridge west of the square."],
  ],
  [
    [-218, 5, "Look along the path to the Wishing Tree."],
    [181, 161, "Explore the snowy grounds around Aurora Club."],
  ],
];
export const names = [
  "Golden Star",
  "Mystery Gift",
  "Snow Crystal",
  "Golden Bell",
  "Magical Candy Cane",
];
export function daily(day) {
  return names.map((name, id) => {
    const [x, z, hint] = sites[(id + day) % sites.length][day % 2];
    return { id, name, hint, x, z };
  });
}
export const reach = 2.25;
