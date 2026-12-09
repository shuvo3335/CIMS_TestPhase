/**
 * A contract is identified by its number, which can have "/" in it. The screens put the
 * id straight into addresses, so the id is the number in a form that is safe there:
 * CIMS/2026/001 -> CIMS~2F2026~2F001
 */
export const toContractId = (contractNo) =>
  encodeURIComponent(contractNo).replace(/~/g, '%7E').replace(/%/g, '~');

export const toContractNo = (id) => decodeURIComponent(String(id).replace(/~/g, '%'));
