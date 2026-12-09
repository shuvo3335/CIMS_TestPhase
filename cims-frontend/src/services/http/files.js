/** Uploaded files on the backend. services/fileStore.js decides when these are used. */
import { request, requestBlob } from './client';

/** The screens expect text ids; the backend uses numbers. */
export const toScreenFile = (file) => ({ ...file, id: String(file.id) });

export async function uploadFile(file) {
  const form = new FormData();
  form.append('file', file);
  return toScreenFile(await request('POST', '/files', form));
}

export const fetchFile = (id) => requestBlob(`/files/${id}`);
