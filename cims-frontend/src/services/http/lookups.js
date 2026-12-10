/**
 * Master data from the backend, in the shape the screens already use: lists of names
 * (buyers: objects), plus what the server's flags say:
 * containerPackaging (packaging types that need a per container qty),
 * defaultVesselStatus and defaultDischargeStatus.
 */
import { request } from './client';

/** The lists as last given to the screens: "Save Changes" is compared with this. */
let loaded = null;

const lower = (value) => String(value ?? '').trim().toLowerCase();
const BUYER_FIELDS = ['name', 'ircNo', 'tinNo', 'binNo'];
/** Not lists of their own: they are worked out from the flags. */
const FROM_FLAGS = ['containerPackaging', 'defaultVesselStatus', 'defaultDischargeStatus'];

const fetchAll = () => request('GET', '/lookups');

/** Removed (inactive) values stay in the database but are not offered. */
function toScreenShape(server) {
  const defaultOf = (items) => items.find((i) => i.isDefault)?.name ?? '';
  const lists = Object.fromEntries(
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
  return {
    ...lists,
    containerPackaging: server.packagingTypes
      .filter((i) => i.isActive && i.requiresContainerQty)
      .map((i) => i.name),
    defaultVesselStatus: defaultOf(server.vesselStatuses),
    defaultDischargeStatus: defaultOf(server.dischargeStatuses),
  };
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

/**
 * A value that a contract uses cannot be removed. Its message is kept, so that the other
 * changes are still saved.
 */
async function remove(group, id, inUse) {
  try {
    await request('DELETE', `/lookups/${group}/${id}`);
  } catch (error) {
    if (error.status !== 409) throw error;
    inUse.push(error.message);
  }
}

async function saveNames(group, before, after, serverItems, inUse) {
  const had = new Set(before.map(lower));
  const has = new Set(after.map(lower));
  for (const name of before.filter((n) => !has.has(lower(n)))) {
    const item = serverItems.find((i) => lower(i.name) === lower(name) && i.isActive);
    if (item) await remove(group, item.id, inUse);
  }
  for (const name of after.filter((n) => !had.has(lower(n)))) {
    await add(group, { name });
  }
}

async function saveBuyers(before, after, inUse) {
  const old = new Map(before.map((b) => [b.id, b]));
  const kept = new Set(after.map((b) => b.id));
  for (const buyer of before.filter((b) => !kept.has(b.id))) {
    await remove('buyers', buyer.id, inUse);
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

/** Saves "needs per container qty" for the packaging types where it was ticked or unticked. */
async function saveContainerFlags(before, data, inUse) {
  const { packagingTypes } = await fetchAll();
  const has = (list, name) => list.some((n) => lower(n) === lower(name));
  for (const name of data.packagingTypes) {
    const wanted = has(data.containerPackaging, name);
    const added = !has(before.packagingTypes, name);
    if (!added && wanted === has(before.containerPackaging, name)) continue;
    const item = packagingTypes.find((i) => i.isActive && lower(i.name) === lower(name));
    if (!item || item.requiresContainerQty === wanted) continue;
    try {
      await request('PATCH', `/lookups/packagingTypes/${item.id}`, { requiresContainerQty: wanted });
    } catch (error) {
      // Contracts use it, so it cannot change: say so like for a value in use.
      if (error.status !== 409) throw error;
      inUse.push(error.message);
    }
  }
}

/** The screens save all lists at once; only what was changed here is sent. */
async function update(data) {
  const before = loaded ?? toScreenShape(await fetchAll());
  const differs = (group) =>
    data[group] && JSON.stringify(data[group]) !== JSON.stringify(before[group]);
  const changed = Object.keys(before).filter((g) => !FROM_FLAGS.includes(g) && differs(g));
  const inUse = [];
  if (changed.length) {
    const server = await fetchAll();
    for (const group of changed) {
      if (group === 'buyers') await saveBuyers(before.buyers, data.buyers, inUse);
      else await saveNames(group, before[group], data[group], server[group], inUse);
    }
  }
  if (differs('containerPackaging') || differs('packagingTypes')) {
    await saveContainerFlags(before, data, inUse);
  }
  if (inUse.length) throw Object.assign(new Error(inUse.join('. ')), { inUse });
  return get();
}

async function rename(group, from, to) {
  const server = await fetchAll();
  const item = server[group]?.find((i) => lower(i.name) === lower(from));
  if (item) {
    await request('PATCH', `/lookups/${group}/${item.id}`, { name: String(to).trim() });
    if (loaded?.[group]) {
      const next = String(to).trim();
      const renamed = (value) => (lower(value) === lower(from) ? next : value);
      loaded[group] = loaded[group].map((value) => {
        if (group === 'buyers') return value.id === item.id ? { ...value, name: next } : value;
        return renamed(value);
      });
      if (group === 'packagingTypes') {
        loaded.containerPackaging = loaded.containerPackaging.map(renamed);
      }
    }
  }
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
  addDiscountingBank: quickAdd('discountingBanks'),
};
