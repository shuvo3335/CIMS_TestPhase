/** Contract assignments from the backend. */
import { request } from './client';
import { toContractId, toContractNo } from './contractIds';

export const assignments = {
  forUser: (userId) => request('GET', `/assignments?userId=${encodeURIComponent(userId)}`),

  async assignable({ includeCompleted = false } = {}) {
    const rows = await request('GET', `/assignments/assignable?includeCompleted=${includeCompleted}`);
    return rows.map((row) => ({ ...row, id: toContractId(row.contractNo) }));
  },

  mine: () => request('GET', '/assignments/mine'),

  /** contractId: an existing contract. contractNo: a number that has no contract yet. */
  assign: ({ userId, contractId, contractNo }) =>
    request(
      'POST',
      '/assignments',
      contractId ? { userId, linkedContractNo: toContractNo(contractId) } : { userId, contractNo },
    ),

  release: (assignmentId) => request('POST', `/assignments/${assignmentId}/release`),

  history: ({ contractNo }) =>
    request('GET', `/assignments/history?contractNo=${encodeURIComponent(contractNo)}`),
};
