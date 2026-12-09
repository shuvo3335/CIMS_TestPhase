/** Uploaded files. They are saved on the server; records keep only the metadata. */
import { uploadFile, fetchFile } from './http/files';

/** @returns {Promise<{id:string,name:string,size:number,type:string,uploadedAt:string}>} */
export const saveFile = (file) => uploadFile(file);

export async function openFile(meta) {
  const url = URL.createObjectURL(await fetchFile(meta.id));
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadFile(meta) {
  const url = URL.createObjectURL(await fetchFile(meta.id));
  const a = document.createElement('a');
  a.href = url;
  a.download = meta.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
