/**
 * Master data from the backend, in the shape the screens already use: lists of names
 * (buyers: objects). Same function names as services/mock/lookups.js.
 */
import { request } from './client';
import { renameLookup as renameInDemoRecords } from '../mock/lookups';

/** The lists as last given to the screens: "Save Changes" is compared with this. */
let loaded = null;

const lower = (value) => String(value ?? '').trim().toLowerCase();
const BUYER_FIELDS = ['name', 'ircNo', 'tinNo', 'binNo'];

const fetchAll = () => request('GET', '/lookups');

/** Removed (inactive) values stay in the database but are not offered. */
function toScreenShape(server) {
  return Object.fromEntries(
    Object.entries(server).map(([group, items]) => {
      const active = items.filter((i) => i.isActive);
      if (group === 'buyers') {
        const buyers = active.map(({ id, name, ircNo, tinNo, binNo }) => ({
          id,
          name,
          ircNo: ircNo ?? '',
          tinNo: tinNo ?? '',
          binNo: binNo ?? '',
        }));
        return [group, buyers];
      }
      return [group, active.map((i) => i.name)];
    }),
  );
}

async function get() {
  loaded = toScreenShape(await fetchAll());
  return structuredClone(loaded);
}

/** Adding a value that someone else just added is not an error. */
async function add(group, body) {
  try {
    await request('POST', `/lookups/${group}`, body);
  } catch (error) {
    if (error.status !== 409) throw error;
  }
}

const remove = (group, id) => request('DELETE', `/lookups/${group}/${id}`);

async function saveNames(group, before, after, serverItems) {
  const had = new Set(before.map(lower));
  const has = new Set(after.map(lower));
  for (const name of before.filter((n) => !has.has(lower(n)))) {
    const item = serverItems.find((i) => lower(i.name) === lower(name) && i.isActive);
    if (item) await remove(group, item.id);
  }
  for (const name of after.filter((n) => !had.has(lower(n)))) {
    await add(group, { name });
  }
}

async function saveBuyers(before, after) {
  const old = new Map(before.map((b) => [b.id, b]));
  const kept = new Set(after.map((b) => b.id));
  for (const buyer of before.filter((b) => !kept.has(b.id))) {
    await remove('buyers', buyer.id);
  }
  for (const buyer of after) {
    const body = Object.fromEntries(BUYER_FIELDS.map((f) => [f, buyer[f] ?? '']));
    const previous = old.get(buyer.id);
    if (!previous) await add('buyers', body);
    else if (BUYER_FIELDS.some((f) => previous[f] !== body[f])) {
      await request('PATCH', `/lookups/buyers/${buyer.id}`, body);
    }
  }
}

/** The screens save all lists at once; only what was changed here is sent. */
async function update(data) {
  const before = loaded ?? toScreenShape(await fetchAll());
  const changed = Object.keys(before).filter(
    (group) => data[group] && JSON.stringify(data[group]) !== JSON.stringify(before[group]),
  );
  if (changed.length) {
    const server = await fetchAll();
    for (const group of changed) {
      if (group === 'buyers') await saveBuyers(before.buyers, data.buyers);
      else await saveNames(group, before[group], data[group], server[group]);
    }
  }
  return get();
}

async function rename(group, from, to) {
  const server = await fetchAll();
  const item = server[group]?.find((i) => lower(i.name) === lower(from));
  if (item) {
    await request('PATCH', `/lookups/${group}/${item.id}`, { name: String(to).trim() });
    if (loaded?.[group]) {
      const next = String(to).trim();
      loaded[group] = loaded[group].map((value) => {
        if (group === 'buyers') return value.id === item.id ? { ...value, name: next } : value;
        return lower(value) === lower(from) ? next : value;
      });
    }
  }
  // Contracts, PIs, LCs and shipments are still demo data that holds names, not ids.
  return renameInDemoRecords(group, from, to);
}

const quickAdd = (group) => async (name) => {
  await request('POST', `/lookups/${group}/quick`, { name });
  return get();
};

export const lookups = {
  get,
  update,
  rename,
  addPort: quickAdd('ports'),
  addSeller: quickAdd('sellers'),
  addInsuranceCompany: quickAdd('insuranceCompanies'),
};
