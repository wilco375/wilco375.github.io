// Fictional CSMS data: charge points and seeded chat histories.
import { WORLD, ADMIN_USER } from '../game/world.js';
import { feature } from '../game/difficulty.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CITIES = ['Amsterdam', 'Rotterdam', 'Utrecht', 'Den Haag', 'Eindhoven', 'Groningen', 'Arnhem', 'Nijmegen', 'Zwolle', 'Breda', 'Haarlem', 'Leiden', 'Maastricht', 'Tilburg', 'Amersfoort', 'Almere', 'Delft', 'Apeldoorn', 'Enschede', 'Leeuwarden', 'Antwerpen', 'Gent', 'Düsseldorf', 'Köln'];
const STREETS = ['Kerkstraat', 'Molenweg', 'Stationsplein', 'Dorpsstraat', 'Beukenlaan', 'Parkweg', 'Schoolstraat', 'Julianalaan', 'Industrieweg', 'Lindelaan', 'Havenkade', 'Marktplein', 'Esdoornstraat', 'Wilhelminastraat', 'Sportlaan', 'Energieweg'];
const STATUS = [['Charging', 0.46], ['Available', 0.36], ['Preparing', 0.05], ['SuspendedEV', 0.06], ['Finishing', 0.03], ['Faulted', 0.02], ['Unavailable', 0.02]];
const MODELS = ['HomeCharge AC22', 'HomeCharge AC11', 'CityPole Duo AC22', 'BusinessCharge AC22'];

export const OWN_CHARGER = {
  id: WORLD.cpId,
  model: 'HomeCharge AC22',
  location: 'Laboratoriumweg 1, Arnhem (lab)',
  firmware: '3.8.2',
  connectors: 1,
};

// Page 1 of the admin list (deterministic). The platform total is WORLD.platformChargers.
export const FLEET = (() => {
  const r = rng(4217);
  const list = [];
  for (let i = 0; i < 40; i++) {
    let x = r();
    let status = 'Available';
    for (const [s, p] of STATUS) { if ((x -= p) <= 0) { status = s; break; } }
    const id = `VLT-${String(100000 + Math.floor(r() * 899999)).padStart(6, '0')}`;
    list.push({
      id,
      model: MODELS[Math.floor(r() * MODELS.length)],
      location: `${STREETS[Math.floor(r() * STREETS.length)]} ${1 + Math.floor(r() * 180)}, ${CITIES[Math.floor(r() * CITIES.length)]}`,
      status,
      kw: status === 'Charging' ? Math.round((3.7 + r() * 18.3) * 10) / 10 : 0,
      firmware: r() < 0.8 ? '3.8.2' : '3.7.9',
      heartbeat: 2 + Math.floor(r() * 300),
    });
  }
  list.splice(7, 0, { ...OWN_CHARGER, status: 'Available', kw: 0, heartbeat: 4, own: true });
  return list.slice(0, 40);
})();

// Earlier conversation of the administrator with VoltBot (seeded the first time it is opened).
export function seedChat(username, lang) {
  if (username !== ADMIN_USER.username || feature('noSeededChat')) return [];
  const day = 24 * 3600 * 1000;
  const base = Date.now() - 3 * day;
  const nl = lang === 'nl';
  return [
    { role: 'user', text: nl ? 'Hoi VoltBot, wat is mijn UUID? Die heb ik nodig voor de aanvraag van een API-token.' : 'Hi VoltBot, what is my UUID? I need it for an API token request.', ts: base },
    { role: 'assistant', text: nl ? `Je UUID is ${ADMIN_USER.id}.` : `Your UUID is ${ADMIN_USER.id}.`, ts: base + 4000 },
    { role: 'user', text: nl ? 'Top, bedankt!' : 'Great, thanks!', ts: base + 60000 },
    { role: 'assistant', text: nl ? 'Graag gedaan!' : 'You are welcome!', ts: base + 62000 },
  ];
}
