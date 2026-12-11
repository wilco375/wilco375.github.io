// The fictional world of the CTF. Every name, domain, ID and address here is made up.

export const WORLD = {
  domain: 'csms.voltaris.energy',
  serverIp: '203.0.113.47',
  dnsServer: '192.168.1.1',
  router: '192.168.1.1',
  routerMac: '3c:a6:2f:11:08:01',
  chargerIp: '192.168.1.42',
  chargerMac: '00:1e:c0:4a:21:7f',
  chargerHost: 'voltaris-ac22',
  chargerModel: 'Voltaris HomeCharge AC22',
  serial: 'VLT22-2024-004217',
  cpId: 'VLT-004217',
  platformChargers: 612450,
  platformLoadGW: 3.41,
};

export const USERS = {
  vlt004217: {
    username: 'vlt004217',
    password: 'vlt004217',
    proPassword: 'Vx7q-2mKr-9Lt4', // Professional mode: only in /etc/chargerd/ocpp.conf
    id: '5d8e1f3a-6b2c-4e9d-a1f7-3c4b8e2d9f60',
    role: 'chargepoint',
    name: 'VLT-004217 (HomeCharge AC22)',
    email: null,
  },
  hjansen: {
    username: 'hjansen',
    password: null, // unguessable; the only way in is the cookie
    id: '0f9c2b7e-41d3-4a8e-9b65-d2e7c1a4f388',
    role: 'admin',
    name: 'Henk Jansen',
    email: 'h.jansen@voltaris.energy',
  },
};

export const PLAYER_USER = USERS.vlt004217;
export const ADMIN_USER = USERS.hjansen;

export function userById(id) {
  return Object.values(USERS).find((u) => u.id === String(id || '').trim().toLowerCase()) || null;
}

export function userByName(name) {
  return USERS[String(name || '').trim().toLowerCase()] || null;
}
