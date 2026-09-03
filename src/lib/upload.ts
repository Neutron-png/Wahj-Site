import { post } from './api';

export const MAX_UPLOAD_SIZE = 25 * 1024 * 1024;

/** Reads a File and returns the payload shape the upload endpoint expects. */
export async function fileToUploadPayload(file: File): Promise<{
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
}> {
  if (file.size > MAX_UPLOAD_SIZE) throw new Error('File exceeds the 25 MB limit.');
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return {
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    dataBase64: btoa(binary),
  };
}

/** Uploads a file as a project media/document item. */
export function uploadProjectFile(file: File, projectId: string) {
  return fileToUploadPayload(file).then((payload) =>
    post('/api/documents/upload', {
      ...payload,
      folderId: null,
      audience: 'project',
      projectId,
    }),
  );
}
