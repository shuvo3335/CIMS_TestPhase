/** Single entry point for all data access. Everything comes from the backend (../http/). */
import { auth, users } from '../http/authUsers';
import { lookups } from '../http/lookups';
import { contracts } from '../http/contracts';
import { assignments } from '../http/assignments';
import { pis } from '../http/pis';
import { lcs } from '../http/lcs';
import { shipments } from '../http/shipments';
import { reports } from '../http/reports';

export const api = { auth, users, lookups, contracts, assignments, pis, lcs, shipments, reports };
