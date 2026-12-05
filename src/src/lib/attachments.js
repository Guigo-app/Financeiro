// Anexos dos eventos. Formatos aceitos (compatíveis com o que já está salvo):
//  - string "data:image/jpeg;base64,..."      (imagens antigas e novas)
//  - string "data:application/pdf;base64,..."  (arquivos antigos, sem nome)
//  - string "https://..."                      (links)
//  - objeto { name, type, data }               (documentos novos, com nome)

const EXT = {
  'application/pdf': 'pdf', 'image/heic': 'heic', 'image/heif': 'heif', 'text/plain': 'txt', 'text/csv': 'csv',
  'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/zip': 'zip',
};
// imagens que o navegador consegue mostrar (HEIC do iPhone, por exemplo, não)
const VIEWABLE = /^image\/(png|jpe?g|gif|webp|svg\+xml|bmp|avif)$/i;

export function attachInfo(a, i = 0) {
  const obj = a && typeof a === 'object' ? a : null;
  const src = obj ? obj.data || obj.src || obj.url || '' : String(a || '');
  let mime = obj?.type || (src.match(/^data:([^;,]+)/) || [])[1] || '';
  if (!mime && /^https?:/i.test(src)) {
    const ext = (src.split('?')[0].match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase();
    if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) mime = `image/${ext === 'jpg' ? 'jpeg' : ext}`;
    else if (ext === 'pdf') mime = 'application/pdf';
  }
  const ext = EXT[mime] || (mime.split('/')[1] || '').split('+')[0] || 'arquivo';
  const isImage = VIEWABLE.test(mime);
  const name = obj?.name || (isImage ? `Imagem ${i + 1}` : `Arquivo ${i + 1}.${ext}`);
  const size = src.startsWith('data:') ? Math.round((src.length - src.indexOf(',') - 1) * 0.75) : 0;
  return { src, mime, name, ext: ext.toUpperCase(), isImage, isPdf: mime === 'application/pdf', size, isLink: /^https?:/i.test(src) };
}

export const fmtSize = (b) => (!b ? '' : b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

function toBlobUrl(info) {
  if (!info.src.startsWith('data:')) return info.src;
  const [head, body] = info.src.split(',');
  const isB64 = /;base64/i.test(head);
  const bin = isB64 ? atob(body) : decodeURIComponent(body);
  const bytes = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
  return URL.createObjectURL(new Blob([bytes], { type: info.mime || 'application/octet-stream' }));
}

// Abre numa nova aba (o navegador bloqueia abrir "data:" direto, então convertemos para Blob)
export function openAttachment(info) {
  const url = toBlobUrl(info);
  const w = window.open(url, '_blank', 'noopener');
  if (!w) downloadAttachment(info);
}
export function downloadAttachment(info) {
  const a = document.createElement('a');
  a.href = toBlobUrl(info);
  a.download = /\.[a-z0-9]+$/i.test(info.name) ? info.name : `${info.name}.${info.ext.toLowerCase()}`;
  document.body.appendChild(a); a.click(); a.remove();
}
export const blobUrlFor = toBlobUrl;

export const readAsDataURL = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = reject;
  r.readAsDataURL(file);
});
