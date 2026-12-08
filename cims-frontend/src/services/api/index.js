/**
 * Single entry point for all data access.
 * VITE_API_MODE=mock  → browser-persisted mock services
 * VITE_API_MODE=http  → real backend for the modules that are connected (./http/*):
 *                        sign-in, users and master data. The others still use the mock.
 */
import { auth as mockAuth, users as mockUsers } from '../mock/authUsers';
import { contracts } from '../mock/contracts';
import { pis } from '../mock/pis';
import { lcs } from '../mock/lcs';
import { shipments } from '../mock/shipments';
import { assignments } from '../mock/assignments';
import { reports } from '../mock/reports';
import { lookups as mockLookups, settings } from '../mock/lookups';
import { ensureSeeded, resetDemoData } from '../mock/seed';
import { auth as httpAuth, users as httpUsers } from '../http/authUsers';
import { lookups as httpLookups } from '../http/lookups';

const useBackend = import.meta.env.VITE_API_MODE === 'http';

const auth = useBackend ? httpAuth : mockAuth;
const users = useBackend ? httpUsers : mockUsers;
const lookups = useBackend ? httpLookups : mockLookups;

export const api = { auth, users, contracts, pis, lcs, shipments, reports, lookups, settings, assignments };
export const bootstrap = ensureSeeded;
export { resetDemoData };
export { ApiError } from '../mock/core';
