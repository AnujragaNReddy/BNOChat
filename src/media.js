// Attachments are stored inside the message itself, so they have to stay small.
export const MAX_FILE_BYTES = 500 * 1024;

export const toDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('That file could not be read.'));
  reader.readAsDataURL(blob);
});

const loadImage = (url) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('That image could not be opened.'));
  img.src = url;
});

// Shrinks a picture to a JPEG data URL of at most maxChars characters.
export async function shrinkImage(file, { size = 1200, square = false, maxChars = 300000 } = {}) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const side = Math.min(img.width, img.height);
    const [sw, sh] = square ? [side, side] : [img.width, img.height];
    for (let edge = size; edge >= 32; edge = Math.round(edge * 0.75)) {
      const scale = Math.min(1, edge / Math.max(sw, sh));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(sw * scale));
      canvas.height = Math.max(1, Math.round(sh * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', 0.78);
      if (data.length <= maxChars) return data;
    }
    throw new Error('That image is too large.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function toAttachment(file) {
  if (file.type.startsWith('image/')) {
    return { name: file.name, type: 'image/jpeg', data: await shrinkImage(file) };
  }
  if (file.size > MAX_FILE_BYTES) throw new Error('Files can be up to 500 KB.');
  return { name: file.name, type: file.type || 'application/octet-stream', data: await toDataUrl(file) };
}
